// Package ws bridges the browser WebSocket terminal to an SSH PTY session.
package ws

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	xssh "golang.org/x/crypto/ssh"

	"mook/internal/crypto"
	"mook/internal/sshx"
	"mook/internal/store"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	CheckOrigin:     checkOrigin,
}

// checkOrigin allows same-origin browser connections and non-browser clients
// (no Origin header). Cross-origin browser handshakes are rejected.
func checkOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	return strings.EqualFold(u.Host, r.Host)
}

type wsMsg struct {
	Type string `json:"type"` // input | resize
	Data string `json:"data"`
	Cols int    `json:"cols"`
	Rows int    `json:"rows"`
}

// Terminal handles GET /ws/terminal?serverId=N (wrapped by RequireAuth).
type Terminal struct {
	St     *store.Store
	Secret string
	Dialer *sshx.Dialer
}

func (h *Terminal) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	serverID, err := strconv.ParseInt(r.URL.Query().Get("serverId"), 10, 64)
	if err != nil {
		http.Error(w, "缺少有效的 serverId", http.StatusBadRequest)
		return
	}
	row, err := h.St.GetServer(ctx, serverID)
	if err != nil {
		http.Error(w, "服务器不存在", http.StatusNotFound)
		return
	}
	password, _ := crypto.Decrypt(h.Secret, row.PasswordEnc)
	privateKey, _ := crypto.Decrypt(h.Secret, row.PrivateKeyEnc)
	if row.AuthType == "password" && password == "" {
		http.Error(w, "该服务器未配置密码", http.StatusBadRequest)
		return
	}
	if row.AuthType == "key" && privateKey == "" {
		http.Error(w, "该服务器未配置私钥", http.StatusBadRequest)
		return
	}

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer func() {
		conn.Close()
		log.Printf("[ws] 终端已断开：server #%d", serverID)
	}()

	client, err := h.Dialer.Dial(sshx.Config{
		Host:       row.Host,
		Port:       row.Port,
		Username:   row.Username,
		Password:   password,
		PrivateKey: privateKey,
	})
	if err != nil {
		log.Printf("[ws] 终端 SSH 连接失败：server #%d（%v）", serverID, err)
		_ = conn.WriteJSON(map[string]any{"type": "error", "message": "SSH 连接失败：" + err.Error()})
		return
	}
	defer client.Close()
	_ = h.St.UpdateLastConnected(context.Background(), serverID)
	log.Printf("[ws] 终端已连接：server #%d", serverID)

	session, err := client.NewSession()
	if err != nil {
		_ = conn.WriteJSON(map[string]any{"type": "error", "message": "创建会话失败：" + err.Error()})
		return
	}
	defer session.Close()

	cols, rows := 80, 24
	modes := xssh.TerminalModes{
		xssh.ECHO:          1,
		xssh.TTY_OP_ISPEED: 14400,
		xssh.TTY_OP_OSPEED: 14400,
	}
	if err := session.RequestPty("xterm-256color", rows, cols, modes); err != nil {
		_ = conn.WriteJSON(map[string]any{"type": "error", "message": "申请终端失败：" + err.Error()})
		return
	}
	stdin, err := session.StdinPipe()
	if err != nil {
		_ = conn.WriteJSON(map[string]any{"type": "error", "message": "初始化失败：" + err.Error()})
		return
	}
	stdout, err := session.StdoutPipe()
	if err != nil {
		_ = conn.WriteJSON(map[string]any{"type": "error", "message": "初始化失败：" + err.Error()})
		return
	}
	stderr, err := session.StderrPipe()
	if err != nil {
		_ = conn.WriteJSON(map[string]any{"type": "error", "message": "初始化失败：" + err.Error()})
		return
	}
	if err := session.Shell(); err != nil {
		_ = conn.WriteJSON(map[string]any{"type": "error", "message": "启动 Shell 失败：" + err.Error()})
		return
	}

	var writeMu sync.Mutex
	send := func(v any) {
		writeMu.Lock()
		defer writeMu.Unlock()
		_ = conn.WriteJSON(v)
	}

	go func() {
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			writeMu.Lock()
			err := conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(10*time.Second))
			writeMu.Unlock()
			if err != nil {
				return
			}
		}
	}()

	go func() {
		buf := make([]byte, 4096)
		for {
			n, err := stdout.Read(buf)
			if n > 0 {
				send(map[string]any{"type": "output", "data": string(buf[:n])})
			}
			if err != nil {
				send(map[string]any{"type": "closed", "reason": "SSH 会话已结束"})
				return
			}
		}
	}()
	go func() {
		buf := make([]byte, 4096)
		for {
			n, err := stderr.Read(buf)
			if n > 0 {
				send(map[string]any{"type": "output", "data": string(buf[:n])})
			}
			if err != nil {
				return
			}
		}
	}()

	conn.SetReadDeadline(time.Now().Add(120 * time.Second))
	conn.SetPongHandler(func(string) error {
		conn.SetReadDeadline(time.Now().Add(120 * time.Second))
		return nil
	})
	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			break
		}
		var m wsMsg
		if err := json.Unmarshal(data, &m); err != nil {
			continue
		}
		switch m.Type {
		case "input":
			_, _ = stdin.Write([]byte(m.Data))
		case "resize":
			if m.Cols > 0 && m.Rows > 0 {
				_ = session.WindowChange(m.Rows, m.Cols)
			}
		}
	}
}
