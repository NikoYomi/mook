package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"mook/internal/auth"
	"mook/internal/crypto"
	"mook/internal/store"
)

const maxAgentReadBytes = 1 << 20  // 1 MiB
const maxAgentExecOutput = 4 << 20 // 4 MiB

const (
	defaultExecTimeout = 60
	maxExecTimeout     = 600
)

func logAgent(r *http.Request, status int) {
	key := auth.APIKeyFrom(r)
	id := int64(0)
	if key != nil {
		id = key.ID
	}
	log.Printf("[agent] key #%d %s %s -> %d", id, r.Method, r.URL.Path, status)
}

type agentServerJSON struct {
	ID       int64    `json:"id"`
	Name     string   `json:"name"`
	Host     string   `json:"host"`
	Port     int      `json:"port"`
	Username string   `json:"username"`
	AuthType string   `json:"auth_type"`
	Tags     []string `json:"tags"`
}

func toAgentServer(srv *store.Server) *agentServerJSON {
	tags := srv.Tags
	if tags == nil {
		tags = []string{}
	}
	return &agentServerJSON{
		ID: srv.ID, Name: srv.Name, Host: srv.Host, Port: srv.Port,
		Username: srv.Username, AuthType: srv.AuthType, Tags: tags,
	}
}

// GET /api/agent/me — 当前 API 密钥的元信息（名称、前缀、权限、有效期）。
// 供插件/客户端确认密钥的真实权限范围（尤其是手动填写的密钥），不返回密钥明文。
func (s *Server) handleAgentMe(w http.ResponseWriter, r *http.Request) {
	key := auth.APIKeyFrom(r)
	if key == nil {
		logAgent(r, http.StatusUnauthorized)
		writeErr(w, http.StatusUnauthorized, "缺少 API 密钥")
		return
	}
	scopes := key.Scopes
	if scopes == nil {
		scopes = []string{}
	}
	expiresAt := ""
	if !key.ExpiresAt.IsZero() {
		expiresAt = key.ExpiresAt.Format(time.RFC3339)
	}
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{
		"id":         key.ID,
		"name":       key.Name,
		"prefix":     key.Prefix,
		"scopes":     scopes,
		"created_at": key.CreatedAt,
		"expires_at": expiresAt,
	})
}

// GET /api/agent/servers
func (s *Server) handleAgentListServers(w http.ResponseWriter, r *http.Request) {
	rows, err := s.st.ListServers(r.Context())
	if err != nil {
		logAgent(r, http.StatusInternalServerError)
		writeErr(w, http.StatusInternalServerError, "读取服务器失败")
		return
	}
	out := make([]*agentServerJSON, 0, len(rows))
	for _, srv := range rows {
		out = append(out, toAgentServer(srv))
	}
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"servers": out, "count": len(out)})
}

// GET /api/agent/servers/{id}
func (s *Server) handleAgentGetServer(w http.ResponseWriter, r *http.Request) {
	id, ok := serverIDFromPath(r)
	if !ok {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	srv, err := s.st.GetServer(r.Context(), id)
	if err != nil {
		logAgent(r, http.StatusNotFound)
		writeErr(w, http.StatusNotFound, "服务器不存在")
		return
	}
	start := time.Now()
	result := map[string]any{"server": toAgentServer(srv)}
	if client, err := s.dialServer(r.Context(), id); err == nil {
		defer client.Close()
		if stats, err := s.collectStats(client, id); err == nil {
			result["stats"] = stats
		}
	}
	s.recordAudit(r, store.AuditLog{
		Action: "servers.inspect", ServerID: id, ServerName: srv.Name,
		DurationMs: auditDurationMs(start),
	})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, result)
}

// POST /api/agent/servers
func (s *Server) handleAgentCreateServer(w http.ResponseWriter, r *http.Request) {
	var in ServerInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	srv, err := buildServer(&in, s.secret, nil)
	if err != nil {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	created, err := s.st.CreateServer(r.Context(), srv)
	if err != nil {
		logAgent(r, http.StatusInternalServerError)
		writeErr(w, http.StatusInternalServerError, "保存服务器失败")
		return
	}
	s.recordAudit(r, store.AuditLog{
		Action: "servers.create", ServerID: created.ID, ServerName: created.Name,
		Detail: fmt.Sprintf("%s@%s:%d", created.Username, created.Host, created.Port),
	})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"server": toAgentServer(created)})
}

// PUT /api/agent/servers/{id}
func (s *Server) handleAgentUpdateServer(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id, ok := serverIDFromPath(r)
	if !ok {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	existing, err := s.st.GetServer(ctx, id)
	if err != nil {
		logAgent(r, http.StatusNotFound)
		writeErr(w, http.StatusNotFound, "服务器不存在")
		return
	}
	var in ServerInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	srv, err := buildServer(&in, s.secret, existing)
	if err != nil {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := s.st.UpdateServer(ctx, srv); err != nil {
		logAgent(r, http.StatusInternalServerError)
		writeErr(w, http.StatusInternalServerError, "更新服务器失败")
		return
	}
	updated, err := s.st.GetServer(ctx, id)
	if err != nil {
		logAgent(r, http.StatusInternalServerError)
		writeErr(w, http.StatusInternalServerError, "更新服务器失败")
		return
	}
	s.pool.Invalidate(id)
	s.dropCPUSample(id)
	s.recordAudit(r, store.AuditLog{
		Action: "servers.update", ServerID: updated.ID, ServerName: updated.Name,
		Detail: fmt.Sprintf("%s@%s:%d", updated.Username, updated.Host, updated.Port),
	})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"server": toAgentServer(updated)})
}

// DELETE /api/agent/servers/{id}
func (s *Server) handleAgentDeleteServer(w http.ResponseWriter, r *http.Request) {
	id, ok := serverIDFromPath(r)
	if !ok {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	existing, _ := s.st.GetServer(r.Context(), id)
	if err := s.st.DeleteServer(r.Context(), id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			logAgent(r, http.StatusNotFound)
			writeErr(w, http.StatusNotFound, "服务器不存在")
			return
		}
		logAgent(r, http.StatusInternalServerError)
		writeErr(w, http.StatusInternalServerError, "删除服务器失败")
		return
	}
	s.pool.Invalidate(id)
	s.dropCPUSample(id)
	entry := store.AuditLog{Action: "servers.delete", ServerID: id}
	if existing != nil {
		entry.ServerName = existing.Name
		entry.Detail = fmt.Sprintf("%s@%s:%d", existing.Username, existing.Host, existing.Port)
	}
	s.recordAudit(r, entry)
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// POST /api/agent/servers/{id}/exec
func (s *Server) handleAgentExec(w http.ResponseWriter, r *http.Request) {
	id, ok := serverIDFromPath(r)
	if !ok {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	var in struct {
		Command    string `json:"command"`
		TimeoutSec int    `json:"timeout_sec"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	cmd := strings.TrimSpace(in.Command)
	if cmd == "" {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "命令不能为空")
		return
	}
	timeout := in.TimeoutSec
	if timeout <= 0 {
		timeout = defaultExecTimeout
	}
	if timeout > maxExecTimeout {
		timeout = maxExecTimeout
	}
	serverName := s.serverNameFor(r.Context(), id)
	start := time.Now()
	client, err := s.dialServer(r.Context(), id)
	if err != nil {
		s.recordAudit(r, store.AuditLog{
			Action: "exec", ServerID: id, ServerName: serverName, Detail: cmd,
			Status: "error", Error: err.Error(), DurationMs: auditDurationMs(start),
		})
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "SSH 连接失败："+err.Error())
		return
	}
	defer client.Close()
	output, err := runCommandTimeout(client, cmd, timeout)
	if err != nil {
		s.recordAudit(r, store.AuditLog{
			Action: "exec", ServerID: id, ServerName: serverName, Detail: cmd,
			Status: "error", Error: err.Error(), DurationMs: auditDurationMs(start),
		})
		logAgent(r, http.StatusOK)
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":      false,
			"output":  output,
			"error":   err.Error(),
			"timeout": timeout,
		})
		return
	}
	s.recordAudit(r, store.AuditLog{
		Action: "exec", ServerID: id, ServerName: serverName, Detail: cmd,
		DurationMs: auditDurationMs(start),
	})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"output":  output,
		"timeout": timeout,
	})
}

// GET /api/agent/servers/{id}/files?path=
func (s *Server) handleAgentListFiles(w http.ResponseWriter, r *http.Request) {
	id, ok := serverIDFromPath(r)
	if !ok {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	dir := cleanRemotePath(r.URL.Query().Get("path"))
	serverName := s.serverNameFor(r.Context(), id)
	start := time.Now()
	sc, release, err := s.openSFTP(r.Context(), id)
	if err != nil {
		s.recordAudit(r, store.AuditLog{
			Action: "files.list", ServerID: id, ServerName: serverName, Detail: dir,
			Status: "error", Error: err.Error(), DurationMs: auditDurationMs(start),
		})
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "SFTP 连接失败："+err.Error())
		return
	}
	defer release()
	entries, err := sc.ReadDir(dir)
	if err != nil {
		s.recordAudit(r, store.AuditLog{
			Action: "files.list", ServerID: id, ServerName: serverName, Detail: dir,
			Status: "error", Error: err.Error(), DurationMs: auditDurationMs(start),
		})
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "读取目录失败："+err.Error())
		return
	}
	out := make([]fileEntry, 0, len(entries))
	for _, e := range entries {
		out = append(out, fileEntry{
			Name:    e.Name(),
			Path:    joinRemote(dir, e.Name()),
			IsDir:   e.IsDir(),
			Size:    e.Size(),
			ModTime: e.ModTime().Format("2006-01-02 15:04"),
			Mode:    e.Mode().String(),
		})
	}
	s.recordAudit(r, store.AuditLog{
		Action: "files.list", ServerID: id, ServerName: serverName, Detail: dir,
		DurationMs: auditDurationMs(start),
	})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"path": dir, "entries": out})
}

// GET /api/agent/servers/{id}/files/read?path=
func (s *Server) handleAgentReadFile(w http.ResponseWriter, r *http.Request) {
	id, ok := serverIDFromPath(r)
	if !ok {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	filePath := cleanRemotePath(r.URL.Query().Get("path"))
	serverName := s.serverNameFor(r.Context(), id)
	start := time.Now()
	auditErr := func(msg string) {
		s.recordAudit(r, store.AuditLog{
			Action: "files.read", ServerID: id, ServerName: serverName, Detail: filePath,
			Status: "error", Error: msg, DurationMs: auditDurationMs(start),
		})
	}
	sc, release, err := s.openSFTP(r.Context(), id)
	if err != nil {
		auditErr(err.Error())
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "SFTP 连接失败："+err.Error())
		return
	}
	defer release()
	info, err := sc.Stat(filePath)
	if err != nil {
		auditErr("文件不存在")
		logAgent(r, http.StatusNotFound)
		writeErr(w, http.StatusNotFound, "文件不存在")
		return
	}
	if info.IsDir() {
		auditErr("该路径是目录")
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "该路径是目录，请用列目录接口")
		return
	}
	f, err := sc.Open(filePath)
	if err != nil {
		auditErr(err.Error())
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "打开文件失败："+err.Error())
		return
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxAgentReadBytes+1))
	if err != nil {
		auditErr(err.Error())
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "读取文件失败："+err.Error())
		return
	}
	truncated := len(data) > maxAgentReadBytes
	if truncated {
		data = data[:maxAgentReadBytes]
	}
	s.recordAudit(r, store.AuditLog{
		Action: "files.read", ServerID: id, ServerName: serverName, Detail: filePath,
		DurationMs: auditDurationMs(start),
	})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{
		"path":      filePath,
		"content":   string(data),
		"size":      info.Size(),
		"truncated": truncated,
	})
}

// POST /api/agent/servers/{id}/files/write
func (s *Server) handleAgentWriteFile(w http.ResponseWriter, r *http.Request) {
	id, ok := serverIDFromPath(r)
	if !ok {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	var in struct {
		Path    string `json:"path"`
		Content string `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if strings.TrimSpace(in.Path) == "" {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "请指定文件路径")
		return
	}
	filePath := cleanRemotePath(in.Path)
	serverName := s.serverNameFor(r.Context(), id)
	start := time.Now()
	auditErr := func(msg string) {
		s.recordAudit(r, store.AuditLog{
			Action: "files.write", ServerID: id, ServerName: serverName, Detail: filePath,
			Status: "error", Error: msg, DurationMs: auditDurationMs(start),
		})
	}
	sc, release, err := s.openSFTP(r.Context(), id)
	if err != nil {
		auditErr(err.Error())
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "SFTP 连接失败："+err.Error())
		return
	}
	defer release()
	f, err := sc.Create(filePath)
	if err != nil {
		auditErr(err.Error())
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "创建文件失败："+err.Error())
		return
	}
	if _, err := f.Write([]byte(in.Content)); err != nil {
		f.Close()
		auditErr(err.Error())
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "写入文件失败："+err.Error())
		return
	}
	if err := f.Close(); err != nil {
		auditErr(err.Error())
		logAgent(r, http.StatusBadGateway)
		writeErr(w, http.StatusBadGateway, "写入文件失败："+err.Error())
		return
	}
	s.recordAudit(r, store.AuditLog{
		Action: "files.write", ServerID: id, ServerName: serverName,
		Detail:     fmt.Sprintf("%s（%d 字节）", filePath, len(in.Content)),
		DurationMs: auditDurationMs(start),
	})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"path":  filePath,
		"bytes": len(in.Content),
	})
}

// GET /api/agent/commands?server_id=
func (s *Server) handleAgentListCommands(w http.ResponseWriter, r *http.Request) {
	var (
		items []store.CommonCommand
		err   error
	)
	if raw := strings.TrimSpace(r.URL.Query().Get("server_id")); raw != "" {
		sid, perr := strconv.ParseInt(raw, 10, 64)
		if perr != nil || sid <= 0 {
			logAgent(r, http.StatusBadRequest)
			writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
			return
		}
		items, err = s.st.ListCommonCommandsForServer(r.Context(), sid)
	} else {
		items, err = s.st.ListCommonCommands(r.Context())
	}
	if err != nil {
		logAgent(r, http.StatusInternalServerError)
		writeErr(w, http.StatusInternalServerError, "读取常用命令失败")
		return
	}
	if items == nil {
		items = []store.CommonCommand{}
	}
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"commands": items, "count": len(items)})
}

// POST /api/agent/commands
func (s *Server) handleAgentCreateCommand(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name      string  `json:"name"`
		Command   string  `json:"command"`
		Category  string  `json:"category"`
		Pinned    bool    `json:"pinned"`
		Scope     string  `json:"scope"`
		ServerIDs []int64 `json:"server_ids"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	scope, ok := parseScope(in.Scope)
	if !ok {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的适用范围")
		return
	}
	if scope == "" {
		scope = "all"
	}
	c := &store.CommonCommand{
		Name:      strings.TrimSpace(in.Name),
		Command:   strings.TrimSpace(in.Command),
		Category:  strings.TrimSpace(in.Category),
		Pinned:    in.Pinned,
		Scope:     scope,
		ServerIDs: in.ServerIDs,
	}
	created, err := s.st.AddCommonCommand(r.Context(), c)
	if err != nil {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	s.recordAudit(r, store.AuditLog{
		Action: "commands.create",
		Detail: created.Name + "：" + created.Command,
	})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"command": created})
}

// PUT /api/agent/commands/{id}
func (s *Server) handleAgentUpdateCommand(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的命令 ID")
		return
	}
	var in struct {
		Name      string  `json:"name"`
		Command   string  `json:"command"`
		Category  string  `json:"category"`
		Pinned    *bool   `json:"pinned"`
		Scope     string  `json:"scope"`
		ServerIDs []int64 `json:"server_ids"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	scope, ok := parseScope(in.Scope)
	if !ok {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的适用范围")
		return
	}
	var scopePtr *string
	if scope != "" {
		scopePtr = &scope
	}
	var sidsPtr *[]int64
	if in.ServerIDs != nil {
		sids := in.ServerIDs
		sidsPtr = &sids
	}
	updated, err := s.st.UpdateCommonCommand(r.Context(), id,
		strings.TrimSpace(in.Name), strings.TrimSpace(in.Command), strings.TrimSpace(in.Category),
		in.Pinned, scopePtr, sidsPtr)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			logAgent(r, http.StatusNotFound)
			writeErr(w, http.StatusNotFound, "命令不存在")
			return
		}
		logAgent(r, http.StatusInternalServerError)
		writeErr(w, http.StatusInternalServerError, "更新命令失败")
		return
	}
	s.recordAudit(r, store.AuditLog{
		Action: "commands.update",
		Detail: updated.Name + "：" + updated.Command,
	})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"command": updated})
}

// DELETE /api/agent/commands/{id}
func (s *Server) handleAgentDeleteCommand(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的命令 ID")
		return
	}
	existing, _ := s.st.GetCommonCommand(r.Context(), id)
	if err := s.st.DeleteCommonCommand(r.Context(), id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			logAgent(r, http.StatusNotFound)
			writeErr(w, http.StatusNotFound, "命令不存在")
			return
		}
		logAgent(r, http.StatusInternalServerError)
		writeErr(w, http.StatusInternalServerError, "删除命令失败")
		return
	}
	detail := id
	if existing != nil {
		detail = existing.Name + "：" + existing.Command
	}
	s.recordAudit(r, store.AuditLog{Action: "commands.delete", Detail: detail})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// POST /api/agent/commands/{id}/use
func (s *Server) handleAgentUseCommand(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		logAgent(r, http.StatusBadRequest)
		writeErr(w, http.StatusBadRequest, "无效的命令 ID")
		return
	}
	if err := s.st.IncrementCommonCommandUsage(r.Context(), id); err != nil {
		logAgent(r, http.StatusInternalServerError)
		writeErr(w, http.StatusInternalServerError, "记录使用失败")
		return
	}
	detail := id
	if existing, err := s.st.GetCommonCommand(r.Context(), id); err == nil && existing != nil {
		detail = existing.Name + "：" + existing.Command
	}
	s.recordAudit(r, store.AuditLog{Action: "commands.use", Detail: detail})
	logAgent(r, http.StatusOK)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// runCommandTimeout runs a command on the remote host with a timeout.
// Output is capped at maxAgentExecOutput bytes to bound memory use.
func runCommandTimeout(client *sshClient, cmd string, timeout int) (string, error) {
	session, err := client.NewSession()
	if err != nil {
		return "", err
	}
	defer session.Close()

	var buf cappedBuffer
	buf.limit = maxAgentExecOutput
	session.Stdout = &buf
	session.Stderr = &buf

	type result struct {
		out string
		err error
	}
	done := make(chan result, 1)
	go func() {
		err := session.Run(cmd)
		out := buf.String()
		if buf.truncated {
			out += "\n...[输出过长已截断]"
		}
		done <- result{out, err}
	}()

	ctx, cancel := context.WithTimeout(context.Background(), time.Duration(timeout)*time.Second)
	defer cancel()
	select {
	case res := <-done:
		return res.out, res.err
	case <-ctx.Done():
		_ = session.Close()
		select {
		case res := <-done:
			return res.out, errors.New("命令执行超时")
		case <-time.After(2 * time.Second):
			return "", errors.New("命令执行超时")
		}
	}
}

// cappedBuffer buffers up to limit bytes and records whether it truncated.
// A mutex guards concurrent writes from stdout/stderr copy goroutines.
type cappedBuffer struct {
	mu        sync.Mutex
	buf       bytes.Buffer
	limit     int
	truncated bool
}

func (c *cappedBuffer) Write(p []byte) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.buf.Len() < c.limit {
		remain := c.limit - c.buf.Len()
		if len(p) > remain {
			_, _ = c.buf.Write(p[:remain])
			c.truncated = true
		} else {
			_, _ = c.buf.Write(p)
		}
	} else if len(p) > 0 {
		c.truncated = true
	}
	return len(p), nil
}

func (c *cappedBuffer) String() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.buf.String()
}

func joinRemote(dir, name string) string { return path.Join(dir, name) }

var _ = crypto.Decrypt
