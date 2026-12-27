package api

import (
	"encoding/json"
	"fmt"
	"net/http"

	"mook/internal/auth"
)

// POST /api/me/username
// The admin username is defined only by MOOK_USERNAME; changing it in the UI is
// not allowed.
func (s *Server) handleChangeUsername(w http.ResponseWriter, r *http.Request) {
	writeErr(w, http.StatusForbidden, "用户名由环境变量 MOOK_USERNAME 决定，不能在页面修改")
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
