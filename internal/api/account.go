package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"mook/internal/auth"
	"mook/internal/store"
)

// POST /api/me/username
func (s *Server) handleChangeUsername(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u := auth.CurrentUser(r)
	if u == nil {
		writeErr(w, http.StatusUnauthorized, "请先登录")
		return
	}
	var in struct {
		Username string `json:"username"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	name := strings.TrimSpace(in.Username)
	if name == "" {
		writeErr(w, http.StatusBadRequest, "用户名不能为空")
		return
	}
	if len(name) > 32 {
		writeErr(w, http.StatusBadRequest, "用户名不能超过 32 个字符")
		return
	}
	if existing, err := s.st.GetUserByUsername(ctx, name); err == nil && existing.ID != u.ID {
		writeErr(w, http.StatusBadRequest, "用户名已被占用")
		return
	}
	if err := s.st.UpdateUsername(ctx, u.ID, name); err != nil {
		writeErr(w, http.StatusInternalServerError, "修改用户名失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "username": name})
}

// POST /api/me/verify-password
func (s *Server) handleVerifyPassword(w http.ResponseWriter, r *http.Request) {
	u := auth.CurrentUser(r)
	if u == nil {
		writeErr(w, http.StatusUnauthorized, "请先登录")
		return
	}
	var in struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if !auth.CheckPassword(u.PasswordHash, in.Password) {
		writeErr(w, http.StatusBadRequest, "当前密码错误")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// POST /api/me/password
func (s *Server) handleChangePassword(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u := auth.CurrentUser(r)
	if u == nil {
		writeErr(w, http.StatusUnauthorized, "请先登录")
		return
	}
	var in struct {
		OldPassword string `json:"old_password"`
		NewPassword string `json:"new_password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if len(in.NewPassword) < auth.MinPasswordLen {
		writeErr(w, http.StatusBadRequest, fmt.Sprintf("新密码至少 %d 位", auth.MinPasswordLen))
		return
	}
	if !auth.CheckPassword(u.PasswordHash, in.OldPassword) {
		writeErr(w, http.StatusBadRequest, "当前密码错误")
		return
	}
	hash, err := auth.HashPassword(in.NewPassword)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "密码处理失败")
		return
	}
	if err := s.st.UpdatePasswordHash(ctx, u.ID, hash); err != nil {
		writeErr(w, http.StatusInternalServerError, "修改密码失败")
		return
	}
	// Security: invalidate every existing session after a password change.
	_ = s.st.DeleteSessionsForUser(ctx, u.ID)
	auth.ClearSessionCookie(w, r)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

var _ = store.ErrNotFound
