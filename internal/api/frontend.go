package api

import (
	"context"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path"
	"strings"

	"mook/internal/config"
	"mook/internal/version"
	"mook/web"
)

// frontendHandler serves the embedded SPA (or an on-disk MOOK_DIST override),
// injecting <base href> for sub-path deployments and falling back to index.html.
type frontendHandler struct {
	dist     fs.FS
	basePath string
	disk     bool
	diskDir  string
}

func newFrontendHandler(cfg *config.Config) *frontendHandler {
	f := &frontendHandler{basePath: cfg.BasePath}
	// Explicit MOOK_DIST override (development): serve from disk if it exists.
	if os.Getenv("MOOK_DIST") != "" {
		if st, err := os.Stat(cfg.FrontendDir); err == nil && st.IsDir() {
			f.dist = os.DirFS(cfg.FrontendDir)
			f.disk = true
			f.diskDir = cfg.FrontendDir
			return f
		}
	}
	if sub, ok := web.Dist(); ok {
		f.dist = sub
		return f
	}
	// Fallback: try ./dist on disk (legacy behaviour when run from source).
	if st, err := os.Stat(cfg.FrontendDir); err == nil && st.IsDir() {
		f.dist = os.DirFS(cfg.FrontendDir)
		f.disk = true
		f.diskDir = cfg.FrontendDir
	}
	return f
}

func (f *frontendHandler) hasIndex() bool {
	if f.dist == nil {
		return false
	}
	_, err := fs.Stat(f.dist, "index.html")
	return err == nil
}

func (f *frontendHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Unknown API paths return JSON 404 rather than the SPA HTML.
	if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
		writeErr(w, http.StatusNotFound, "接口不存在")
		return
	}
	if !f.hasIndex() {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		if r.URL.Path == "/" {
			_, _ = w.Write([]byte("Mook 后端已启动。前端尚未构建：请先运行 `npm run build`，或使用开发模式 `npm run dev`。"))
			return
		}
		http.NotFound(w, r)
		return
	}
	if r.URL.Path == "/" || r.URL.Path == "/index.html" {
		f.serveIndex(w, r)
		return
	}
	name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
	if st, err := fs.Stat(f.dist, name); err == nil && !st.IsDir() {
		if f.disk {
			// ServeFile handles Range/Content-Type nicely for disk files.
			http.ServeFile(w, r, path.Join(f.diskDir, name))
			return
		}
		data, err := fs.ReadFile(f.dist, name)
		if err != nil {
			f.serveIndex(w, r)
			return
		}
		if ct := contentTypeFor(name); ct != "" {
			w.Header().Set("Content-Type", ct)
		}
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_, _ = w.Write(data)
		return
	}
	f.serveIndex(w, r)
}

func contentTypeFor(name string) string {
	switch {
	case strings.HasSuffix(name, ".js"):
		return "text/javascript; charset=utf-8"
	case strings.HasSuffix(name, ".css"):
		return "text/css; charset=utf-8"
	case strings.HasSuffix(name, ".html"):
		return "text/html; charset=utf-8"
	case strings.HasSuffix(name, ".svg"):
		return "image/svg+xml"
	case strings.HasSuffix(name, ".png"):
		return "image/png"
	case strings.HasSuffix(name, ".ico"):
		return "image/x-icon"
	case strings.HasSuffix(name, ".json"):
		return "application/json"
	case strings.HasSuffix(name, ".webmanifest"):
		return "application/manifest+json"
	case strings.HasSuffix(name, ".woff2"):
		return "font/woff2"
	default:
		return ""
	}
}

// baseHrefFor decides the <base href> for this request: the configured prefix
// when the request came through the prefixed (gateway) path, "/" otherwise.
func baseHrefFor(r *http.Request, basePath string) string {
	if basePath == "" {
		return "/"
	}
	if marked, _ := r.Context().Value(basePrefixCtxKey{}).(bool); marked {
		return basePath + "/"
	}
	return "/"
}

// serveIndex outputs index.html with an injected <base href>.
func (f *frontendHandler) serveIndex(w http.ResponseWriter, r *http.Request) {
	raw, err := fs.ReadFile(f.dist, "index.html")
	if err != nil {
		http.NotFound(w, r)
		return
	}
	base := htmlEscape(baseHrefFor(r, f.basePath))
	html := strings.Replace(string(raw), "<head>", `<head>
    <base href="`+base+`" />`, 1)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = w.Write([]byte(html))
}

func htmlEscape(s string) string {
	r := strings.NewReplacer("&", "&amp;", `"`, "&#34;", "'", "&#39;", "<", "&lt;", ">", "&gt;")
	return r.Replace(s)
}

// basePrefixCtxKey marks a request that carried the external prefix before it
// was stripped (used to pick <base href>).
type basePrefixCtxKey struct{}

// WithBasePrefixMark marks the request context as "came through the prefix".
func WithBasePrefixMark(r *http.Request) *http.Request {
	return r.WithContext(context.WithValue(r.Context(), basePrefixCtxKey{}, true))
}

// logVersion logs the startup banner (kept for parity with v0.4.6).
func logVersion(port string) {
	log.Printf("Mook v%s 已启动: http://localhost:%s", version.Version, port)
}
