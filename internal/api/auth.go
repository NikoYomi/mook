package api

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"

	"mook/internal/auth"
)

// GET /api/setup/status
// The admin account is auto-created at startup, so setup_required is normally
// false; username lets the login page prefill the configured (env) username.
func (s *Server) handleSetupStatus(w http.ResponseWriter, r *http.Request) {
	n, err := s.st.CountUsers(r.Context())
	writeJSON(w, http.StatusOK, map[string]any{
		"setup_required": err == nil && n == 0,
		"username":       s.cfg.Username,
	})
}

// POST /api/setup (legacy)
// Kept for older clients: once the startup bootstrap has created the admin
// user this always returns 403. If the users table is somehow still empty, it
// creates the admin with the configured username.
func (s *Server) handleSetup(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	n, err := s.st.CountUsers(ctx)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "读取用户失败")
		return
	}
	if n > 0 {
		writeErr(w, http.StatusForbidden, "系统已完成初始化")
		return
	}
	var req struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	password := req.Password
	if s.cfg.Password != "" {
		password = s.cfg.Password
	}
	if len(password) < auth.MinPasswordLen {
		writeErr(w, http.StatusBadRequest, fmt.Sprintf("密码至少 %d 位", auth.MinPasswordLen))
		return
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "密码处理失败")
		return
	}
	created, err := s.st.CreateFirstUser(ctx, s.cfg.Username, hash)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "创建用户失败")
		return
	}
	if !created {
		writeErr(w, http.StatusForbidden, "系统已完成初始化")
		return
	}
	log.Println("[auth] 完成首次初始化（设置管理员密码）")
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// POST /api/login
func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	ip := auth.ClientIP(r, s.cfg.TrustProxy)
	if !s.limiter.Allow(ip) {
		writeErr(w, http.StatusTooManyRequests, "尝试次数过多，请 15 分钟后再试")
		return
	}
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	name := strings.TrimSpace(req.Username)
	if name == "" {
		name = s.cfg.Username
	}
	u, err := s.st.GetUserByUsername(ctx, name)
	if err != nil || u == nil || !auth.CheckPassword(u.PasswordHash, req.Password) {
		s.limiter.NoteFail(ip)
		log.Println("[auth] 登录失败：用户名或密码错误")
		writeErr(w, http.StatusUnauthorized, "用户名或密码错误")
		return
	}
	s.limiter.NoteOK(ip)
	log.Println("[auth] 登录成功")
	if err := auth.CreateSession(ctx, s.st, w, r, u.ID); err != nil {
		writeErr(w, http.StatusInternalServerError, "创建会话失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "username": s.cfg.Username})
}

// POST /api/logout
func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	auth.DestroySession(r.Context(), s.st, w, r)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// GET /api/me
func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	u := auth.CurrentUser(r)
	if u == nil {
		writeErr(w, http.StatusUnauthorized, "请先登录")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"username": s.cfg.Username})
}
