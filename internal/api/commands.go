package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"mook/internal/store"
)

// commandInput is the request body for creating/updating a single command.
// Pinned is a pointer so omitted values keep the previous state on update.
type commandInput struct {
	Name      string  `json:"name"`
	Command   string  `json:"command"`
	Category  string  `json:"category"`
	Pinned    *bool   `json:"pinned"`
	Scope     string  `json:"scope"`
	ServerIDs []int64 `json:"server_ids"`
}

// parseScope validates scope values: "" (unspecified), "all" or "hosts".
func parseScope(raw string) (string, bool) {
	s := strings.TrimSpace(raw)
	if s == "" || s == "all" || s == "hosts" {
		return s, true
	}
	return "", false
}

// GET /api/commands?server_id=
func (s *Server) handleListCommands(w http.ResponseWriter, r *http.Request) {
	var (
		cmds []store.CommonCommand
		err  error
	)
	if raw := strings.TrimSpace(r.URL.Query().Get("server_id")); raw != "" {
		sid, perr := strconv.ParseInt(raw, 10, 64)
		if perr != nil || sid <= 0 {
			writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
			return
		}
		cmds, err = s.st.ListCommonCommandsForServer(r.Context(), sid)
	} else {
		cmds, err = s.st.ListCommonCommands(r.Context())
	}
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "读取常用命令失败")
		return
	}
	if cmds == nil {
		cmds = []store.CommonCommand{}
	}
	writeJSON(w, http.StatusOK, cmds)
}

// POST /api/commands
func (s *Server) handleCreateCommand(w http.ResponseWriter, r *http.Request) {
	var in commandInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	scope, ok := parseScope(in.Scope)
	if !ok {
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
		Pinned:    in.Pinned != nil && *in.Pinned,
		Scope:     scope,
		ServerIDs: in.ServerIDs,
	}
	created, err := s.st.AddCommonCommand(r.Context(), c)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	log.Printf("[commands] 新增命令 %q", created.Name)
	writeJSON(w, http.StatusOK, map[string]any{"command": created})
}

// PUT /api/commands/{id}
func (s *Server) handleUpdateCommand(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		writeErr(w, http.StatusBadRequest, "缺少命令 ID")
		return
	}
	var in commandInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	scope, ok := parseScope(in.Scope)
	if !ok {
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
			writeErr(w, http.StatusNotFound, "命令不存在")
			return
		}
		writeErr(w, http.StatusInternalServerError, "更新命令失败")
		return
	}
	log.Printf("[commands] 更新命令 %q", updated.Name)
	writeJSON(w, http.StatusOK, map[string]any{"command": updated})
}

// DELETE /api/commands/{id}
func (s *Server) handleDeleteCommand(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		writeErr(w, http.StatusBadRequest, "缺少命令 ID")
		return
	}
	if err := s.st.DeleteCommonCommand(r.Context(), id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "命令不存在")
			return
		}
		writeErr(w, http.StatusInternalServerError, "删除命令失败")
		return
	}
	log.Printf("[commands] 删除命令 %s", id)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// PUT /api/commands — full list replace (default seeding / legacy backup restore).
func (s *Server) handleSaveCommands(w http.ResponseWriter, r *http.Request) {
	var items []store.CommonCommand
	if err := json.NewDecoder(r.Body).Decode(&items); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	valid := make([]store.CommonCommand, 0, len(items))
	for _, c := range items {
		c.Name = strings.TrimSpace(c.Name)
		c.Command = strings.TrimSpace(c.Command)
		if c.Name == "" || c.Command == "" {
			continue
		}
		if c.ID == "" {
			c.ID = fmt.Sprintf("cmd-%d", time.Now().UnixNano())
		}
		scope, ok := parseScope(c.Scope)
		if !ok || scope == "" {
			scope = "all"
		}
		c.Scope = scope
		if scope == "all" {
			c.ServerIDs = nil
		}
		valid = append(valid, c)
	}
	if err := s.st.ReplaceCommonCommands(r.Context(), valid); err != nil {
		writeErr(w, http.StatusInternalServerError, "保存常用命令失败")
		return
	}
	log.Printf("[commands] 保存常用命令（%d 条）", len(valid))
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// POST /api/commands/{id}/use
func (s *Server) handleUseCommand(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		writeErr(w, http.StatusBadRequest, "缺少命令 ID")
		return
	}
	if err := s.st.IncrementCommonCommandUsage(r.Context(), id); err != nil {
		writeErr(w, http.StatusInternalServerError, "记录使用次数失败")
		return
	}
	log.Printf("[commands] 命令使用次数 +1（id=%s）", id)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
