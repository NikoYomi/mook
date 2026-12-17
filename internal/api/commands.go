package api

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"mook/internal/store"
)

// GET /api/commands
func (s *Server) handleListCommands(w http.ResponseWriter, r *http.Request) {
	cmds, err := s.st.ListCommonCommands(r.Context())
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "读取常用命令失败")
		return
	}
	if cmds == nil {
		cmds = []store.CommonCommand{}
	}
	writeJSON(w, http.StatusOK, cmds)
}

// PUT /api/commands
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
