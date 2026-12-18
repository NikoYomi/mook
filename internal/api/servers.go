package api

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"mook/internal/crypto"
	"mook/internal/store"
)

// ServerInput is the create/update server request body.
type ServerInput struct {
	Name       string   `json:"name"`
	Host       string   `json:"host"`
	Port       int      `json:"port"`
	Username   string   `json:"username"`
	AuthType   string   `json:"auth_type"`
	Password   string   `json:"password"`
	PrivateKey string   `json:"private_key"`
	Tags       []string `json:"tags"`
}

// GET /api/servers
func (s *Server) handleListServers(w http.ResponseWriter, r *http.Request) {
	rows, err := s.st.ListServers(r.Context())
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "读取服务器失败")
		return
	}
	out := make([]*store.ServerAPI, 0, len(rows))
	for _, srv := range rows {
		out = append(out, toAPIServer(srv))
	}
	writeJSON(w, http.StatusOK, out)
}

// POST /api/servers
func (s *Server) handleCreateServer(w http.ResponseWriter, r *http.Request) {
	var in ServerInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	srv, err := buildServer(&in, s.secret, nil)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	created, err := s.st.CreateServer(r.Context(), srv)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "保存服务器失败")
		return
	}
	log.Printf("[server] 添加服务器 #%d %q", created.ID, created.Name)
	writeJSON(w, http.StatusOK, toAPIServer(created))
}

// PUT /api/servers/{id}
func (s *Server) handleUpdateServer(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	existing, err := s.st.GetServer(ctx, id)
	if err != nil {
		writeErr(w, http.StatusNotFound, "服务器不存在")
		return
	}
	var in ServerInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	srv, err := buildServer(&in, s.secret, existing)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := s.st.UpdateServer(ctx, srv); err != nil {
		writeErr(w, http.StatusInternalServerError, "更新服务器失败")
		return
	}
	updated, err := s.st.GetServer(ctx, id)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "更新服务器失败")
		return
	}
	s.pool.Invalidate(id)
	s.dropCPUSample(id)
	log.Printf("[server] 更新服务器 #%d %q", updated.ID, updated.Name)
	writeJSON(w, http.StatusOK, toAPIServer(updated))
}

// DELETE /api/servers/{id}
func (s *Server) handleDeleteServer(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	if err := s.st.DeleteServer(ctx, id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "服务器不存在")
			return
		}
		writeErr(w, http.StatusInternalServerError, "删除服务器失败")
		return
	}
	s.pool.Invalidate(id)
	s.dropCPUSample(id)
	log.Printf("[server] 删除服务器 #%d", id)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// PUT /api/servers/reorder
func (s *Server) handleReorderServers(w http.ResponseWriter, r *http.Request) {
	var in struct {
		IDs []int64 `json:"ids"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if len(in.IDs) == 0 {
		writeErr(w, http.StatusBadRequest, "排序列表不能为空")
		return
	}
	if err := s.st.ReorderServers(r.Context(), in.IDs); err != nil {
		writeErr(w, http.StatusInternalServerError, "保存排序失败")
		return
	}
	log.Printf("[server] 更新服务器排序（%d 台）", len(in.IDs))
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// buildServer validates input and encrypts credentials.
func buildServer(in *ServerInput, secret string, existing *store.Server) (*store.Server, error) {
	srv := &store.Server{
		Name:     strings.TrimSpace(in.Name),
		Host:     strings.TrimSpace(in.Host),
		Port:     in.Port,
		Username: strings.TrimSpace(in.Username),
		AuthType: in.AuthType,
		Tags:     in.Tags,
	}
	if existing != nil {
		srv.ID = existing.ID
	}
	if srv.Name == "" || srv.Host == "" {
		return nil, errors.New("服务器名称和地址不能为空")
	}
	if srv.Port == 0 {
		srv.Port = 22
	}
	if srv.Username == "" {
		srv.Username = "root"
	}
	if srv.AuthType == "" {
		if existing != nil {
			srv.AuthType = existing.AuthType
		} else {
			srv.AuthType = "password"
		}
	}
	if srv.AuthType != "password" && srv.AuthType != "key" {
		return nil, errors.New("认证方式仅支持 password 或 key")
	}
	if in.Tags == nil && existing != nil {
		srv.Tags = existing.Tags
	}
	if srv.AuthType == "password" {
		if in.Password != "" {
			enc, err := crypto.Encrypt(secret, in.Password)
			if err != nil {
				return nil, errors.New("密码加密失败")
			}
			srv.PasswordEnc = enc
			srv.PrivateKeyEnc = ""
		} else if existing != nil {
			srv.PasswordEnc = existing.PasswordEnc
		}
	} else {
		if in.PrivateKey != "" {
			enc, err := crypto.Encrypt(secret, in.PrivateKey)
			if err != nil {
				return nil, errors.New("私钥加密失败")
			}
			srv.PrivateKeyEnc = enc
			srv.PasswordEnc = ""
		} else if existing != nil {
			srv.PrivateKeyEnc = existing.PrivateKeyEnc
		}
	}
	if srv.PasswordEnc == "" && srv.PrivateKeyEnc == "" {
		return nil, errors.New("请填写密码或私钥")
	}
	return srv, nil
}

func toAPIServer(srv *store.Server) *store.ServerAPI {
	last := ""
	if !srv.LastConnectedAt.IsZero() {
		last = srv.LastConnectedAt.Format(time.RFC3339)
	}
	return &store.ServerAPI{
		ID:              srv.ID,
		Name:            srv.Name,
		Host:            srv.Host,
		Port:            srv.Port,
		Username:        srv.Username,
		AuthType:        srv.AuthType,
		Tags:            srv.Tags,
		CreatedAt:       srv.CreatedAt,
		UpdatedAt:       srv.UpdatedAt,
		LastConnectedAt: last,
		SortOrder:       srv.SortOrder,
	}
}

// dialServer opens a fresh SSH connection to the given server (with retry for
// transient handshake resets).
func (s *Server) dialServer(ctx context.Context, serverID int64) (*sshClient, error) {
	row, err := s.st.GetServer(ctx, serverID)
	if err != nil {
		return nil, err
	}
	password, _ := crypto.Decrypt(s.secret, row.PasswordEnc)
	privateKey, _ := crypto.Decrypt(s.secret, row.PrivateKeyEnc)
	return s.dialWithRetry(ctx, sshConfig(row.Host, row.Port, row.Username, password, privateKey))
}
