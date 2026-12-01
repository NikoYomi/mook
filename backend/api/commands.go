package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"mook/database"
)

// GET /api/commands —— 常用命令列表（持久化于 /data）
func getCommonCommands(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		cmds, err := database.ListCommonCommands(db)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "读取常用命令失败")
			return
		}
		if cmds == nil {
			cmds = []database.CommonCommand{}
		}
		writeJSON(w, http.StatusOK, cmds)
	}
}

// PUT /api/commands —— 全量保存常用命令（仅用于首次写入默认命令与旧版备份还原；
// 日常增删改走下面的单条接口，避免覆盖 agent 同时写入的命令）
func saveCommonCommands(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var items []database.CommonCommand
		if err := json.NewDecoder(r.Body).Decode(&items); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式错误")
			return
		}
		valid := make([]database.CommonCommand, 0, len(items))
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
		if err := database.ReplaceCommonCommands(db, valid); err != nil {
			writeErr(w, http.StatusInternalServerError, "保存常用命令失败")
			return
		}
		log.Printf("[commands] 保存常用命令（%d 条）", len(valid))
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	}
}

// POST /api/commands/{id}/use —— 命令使用次数 +1（用于自动排序）
func useCommonCommand(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := strings.TrimSpace(r.PathValue("id"))
		if id == "" {
			writeErr(w, http.StatusBadRequest, "缺少命令 ID")
			return
		}
		if err := database.IncrementCommonCommandUsage(db, id); err != nil {
			writeErr(w, http.StatusInternalServerError, "记录使用次数失败")
			return
		}
		log.Printf("[commands] 命令使用次数 +1（id=%s）", id)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	}
}

// commandInput 网页端新增 / 编辑常用命令的请求体
type commandInput struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Command   string  `json:"command"`
	Category  string  `json:"category"`
	Pinned    bool    `json:"pinned"`
	Scope     string  `json:"scope"`      // global | hosts
	ServerIDs []int64 `json:"server_ids"` // scope=hosts 时关联的主机
}

func (in *commandInput) toModel() (*database.CommonCommand, string) {
	c := &database.CommonCommand{
		ID:        strings.TrimSpace(in.ID),
		Name:      strings.TrimSpace(in.Name),
		Command:   strings.TrimSpace(in.Command),
		Category:  strings.TrimSpace(in.Category),
		Pinned:    in.Pinned,
		Scope:     in.Scope,
		ServerIDs: in.ServerIDs,
	}
	if c.Name == "" || c.Command == "" {
		return nil, "命令名称与内容不能为空"
	}
	if c.Scope != "" && c.Scope != database.ScopeGlobal && c.Scope != database.ScopeHosts {
		return nil, "无效的适用范围"
	}
	return c, ""
}

// POST /api/commands —— 新增一条常用命令
func createCommonCommand(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var in commandInput
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式错误")
			return
		}
		c, msg := in.toModel()
		if msg != "" {
			writeErr(w, http.StatusBadRequest, msg)
			return
		}
		created, err := database.AddCommonCommand(db, c)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "保存常用命令失败")
			return
		}
		log.Printf("[commands] 新增常用命令（id=%s）", created.ID)
		writeJSON(w, http.StatusOK, created)
	}
}

// PUT /api/commands/{id} —— 整条覆盖一条常用命令（含适用范围）
func updateCommonCommand(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := strings.TrimSpace(r.PathValue("id"))
		var in commandInput
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式错误")
			return
		}
		c, msg := in.toModel()
		if msg != "" {
			writeErr(w, http.StatusBadRequest, msg)
			return
		}
		updated, err := database.SaveCommonCommand(db, id, c)
		if err != nil {
			if errors.Is(err, database.ErrNotFound) {
				writeErr(w, http.StatusNotFound, "命令不存在")
				return
			}
			writeErr(w, http.StatusInternalServerError, "保存常用命令失败")
			return
		}
		log.Printf("[commands] 更新常用命令（id=%s）", id)
		writeJSON(w, http.StatusOK, updated)
	}
}

// DELETE /api/commands/{id} —— 删除一条常用命令
func deleteCommonCommand(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := strings.TrimSpace(r.PathValue("id"))
		if err := database.DeleteCommonCommand(db, id); err != nil {
			if errors.Is(err, database.ErrNotFound) {
				writeErr(w, http.StatusNotFound, "命令不存在")
				return
			}
			writeErr(w, http.StatusInternalServerError, "删除常用命令失败")
			return
		}
		log.Printf("[commands] 删除常用命令（id=%s）", id)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	}
}
