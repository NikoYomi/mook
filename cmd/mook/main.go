// Command mook is the Mook server: a single-process, single-container web SSH
// terminal and server management tool.
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"mook/internal/api"
	"mook/internal/auth"
	"mook/internal/config"
	"mook/internal/crypto"
	"mook/internal/store"
	"mook/internal/version"
)

func main() {
	cfg := config.Load()

	if err := os.MkdirAll(cfg.DataDir, 0o755); err != nil {
		log.Fatalf("创建数据目录失败: %v", err)
	}
	secret, err := crypto.EnsureSecret(filepath.Join(cfg.DataDir, "secret.key"), cfg.Secret)
	if err != nil {
		log.Fatalf("初始化密钥失败: %v", err)
	}
	st, err := store.Open(cfg.DataDir)
	if err != nil {
		log.Fatalf("初始化数据库失败: %v", err)
	}
	defer st.Close()

	// Purge expired sessions at startup.
	_ = st.DeleteExpiredSessions(context.Background())

	// Auto-create the admin account on first start (MOOK_PASSWORD if set,
	// otherwise auth.DefaultPassword) and keep its username in sync with
	// MOOK_USERNAME. Existing passwords and sessions are preserved.
	if err := bootstrapAdmin(cfg, st); err != nil {
		log.Fatalf("%v", err)
	}

	srv := api.New(cfg, st, secret)
	router := srv.Handler()

	// External prefix handling: the Unix socket (fnOS gateway) accepts only the
	// prefixed path; TCP accepts both prefixed and unprefixed paths.
	var tcpHandler, socketHandler http.Handler = router, router
	if cfg.BasePath != "" {
		socketHandler = stripBasePath(cfg.BasePath, router)
		tcpHandler = acceptWithOrWithoutPrefix(cfg.BasePath, router)
	}

	log.Printf("Mook v%s 已启动: http://localhost:%s", version.Version, cfg.Port)
	log.Printf("数据目录: %s", cfg.DataDir)
	if cfg.BasePath != "" {
		log.Printf("外部访问前缀: %s", cfg.BasePath)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	srv.StartBackgroundTasks(ctx)

	errCh := make(chan error, 2)
	tcpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           tcpHandler,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	go func() {
		if err := tcpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	var socketServer *http.Server
	if cfg.SocketPath != "" {
		if err := os.MkdirAll(filepath.Dir(cfg.SocketPath), 0o755); err != nil {
			log.Fatalf("创建 Socket 目录失败: %v", err)
		}
		_ = os.Remove(cfg.SocketPath)
		ln, err := net.Listen("unix", cfg.SocketPath)
		if err != nil {
			log.Fatalf("监听 Unix Socket 失败: %v", err)
		}
		if err := os.Chmod(cfg.SocketPath, 0o660); err != nil {
			log.Printf("设置 Socket 权限失败: %v", err)
		}
		log.Printf("Unix Socket 已监听: %s", cfg.SocketPath)
		socketServer = &http.Server{Handler: socketHandler, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 120 * time.Second}
		go func() {
			if err := socketServer.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
				errCh <- err
			}
		}()
	}

	select {
	case <-ctx.Done():
		log.Println("正在关闭服务…")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = tcpServer.Shutdown(shutdownCtx)
		if socketServer != nil {
			_ = socketServer.Shutdown(shutdownCtx)
		}
		if cfg.SocketPath != "" {
			_ = os.Remove(cfg.SocketPath)
		}
	case err := <-errCh:
		log.Fatalf("服务异常退出: %v", err)
	}
}

// bootstrapAdmin ensures the single admin user exists with the username from
// MOOK_USERNAME. On first start it creates the account with MOOK_PASSWORD when
// set, else the default initial password. With existing data it only syncs the
// username (password hash, id and sessions stay untouched); if another user
// already owns the configured username the sync is skipped with a warning so
// no data is lost.
func bootstrapAdmin(cfg *config.Config, st *store.Store) error {
	ctx := context.Background()
	n, err := st.CountUsers(ctx)
	if err != nil {
		return fmt.Errorf("读取管理员账号失败: %w", err)
	}
	if n == 0 {
		password := cfg.Password
		if password == "" {
			password = auth.DefaultPassword
		}
		if len(password) < auth.MinPasswordLen {
			return fmt.Errorf("MOOK_PASSWORD 至少 %d 位（当前 %d 位）", auth.MinPasswordLen, len(password))
		}
		hash, err := auth.HashPassword(password)
		if err != nil {
			return fmt.Errorf("创建初始管理员失败: %w", err)
		}
		created, err := st.CreateFirstUser(ctx, cfg.Username, hash)
		if err != nil {
			return fmt.Errorf("创建初始管理员失败: %w", err)
		}
		if created {
			if cfg.Password != "" {
				log.Printf("已通过 MOOK_PASSWORD 创建初始管理员账号 %s", cfg.Username)
			} else {
				log.Printf("已创建初始管理员账号 %s（使用默认初始密码，请登录后尽快修改）", cfg.Username)
			}
		}
		return nil
	}
	updated, err := st.SyncFirstUsername(ctx, cfg.Username)
	if errors.Is(err, store.ErrUsernameConflict) {
		log.Printf("[auth] 无法将管理员用户名同步为 %q：已存在同名用户，保留数据库现状", cfg.Username)
		return nil
	}
	if err != nil {
		return fmt.Errorf("同步管理员用户名失败: %w", err)
	}
	if updated {
		log.Printf("[auth] 管理员用户名已同步为 MOOK_USERNAME=%s", cfg.Username)
	}
	return nil
}

// stripBasePath strips the external prefix; anything else is 404 (gateway side).
func stripBasePath(prefix string, h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == prefix || r.URL.Path == prefix+"/":
			serveWithPath(w, r, "/", api.WithBasePrefixMark(r), h)
		case strings.HasPrefix(r.URL.Path, prefix+"/"):
			serveWithPath(w, r, strings.TrimPrefix(r.URL.Path, prefix), api.WithBasePrefixMark(r), h)
		default:
			http.NotFound(w, r)
		}
	})
}

// acceptWithOrWithoutPrefix is used on TCP: accepts both prefixed and
// unprefixed paths (external agents connect to the service root).
func acceptWithOrWithoutPrefix(prefix string, h http.Handler) http.Handler {
	stripped := stripBasePath(prefix, h)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, prefix) {
			stripped.ServeHTTP(w, r)
			return
		}
		h.ServeHTTP(w, r)
	})
}

func serveWithPath(w http.ResponseWriter, r *http.Request, path string, marked *http.Request, h http.Handler) {
	r2 := r.Clone(marked.Context())
	r2.URL.Path = path
	r2.URL.RawPath = ""
	h.ServeHTTP(w, r2)
}
