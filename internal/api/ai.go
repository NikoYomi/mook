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

	"mook/internal/ai"
	"mook/internal/crypto"
	"mook/internal/store"
)

const (
	aiHistoryPromptMax   = 16 << 10
	aiHistoryResponseMax = 64 << 10
)

// recordAIHistory persists an AI conversation entry; failures are only logged.
func (s *Server) recordAIHistory(ctx context.Context, kind, contextLabel, prompt, response string) {
	entry := &store.AIHistory{
		Kind:      kind,
		Context:   truncateText(contextLabel, 200),
		Prompt:    truncateText(prompt, aiHistoryPromptMax),
		Response:  truncateText(response, aiHistoryResponseMax),
		CreatedAt: time.Now().Format(time.RFC3339),
	}
	if err := s.st.AddAIHistory(ctx, entry); err != nil {
		log.Printf("[ai] 保存对话历史失败：%v", err)
	}
}

// GET /api/ai/history?limit=&offset=
func (s *Server) handleListAIHistory(w http.ResponseWriter, r *http.Request) {
	limit, offset := 50, 0
	if v, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil {
		limit = v
	}
	if v, err := strconv.Atoi(r.URL.Query().Get("offset")); err == nil {
		offset = v
	}
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	if offset < 0 {
		offset = 0
	}
	entries, total, err := s.st.ListAIHistory(r.Context(), limit, offset)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "读取 AI 历史失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"entries": entries,
		"total":   total,
		"limit":   limit,
		"offset":  offset,
	})
}

// DELETE /api/ai/history
func (s *Server) handleClearAIHistory(w http.ResponseWriter, r *http.Request) {
	if err := s.st.ClearAIHistory(r.Context()); err != nil {
		writeErr(w, http.StatusInternalServerError, "清空 AI 历史失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// DELETE /api/ai/history/{id}
func (s *Server) handleDeleteAIHistory(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "无效的记录 ID")
		return
	}
	if err := s.st.DeleteAIHistory(r.Context(), id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "记录不存在")
			return
		}
		writeErr(w, http.StatusInternalServerError, "删除记录失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

var errAINotConfigured = errors.New("AI 尚未配置，请先到「设置」页填写 API Key")

func (s *Server) loadAIClient(r *http.Request) (*ai.Client, error) {
	ctx := r.Context()
	baseURL, _ := s.st.GetSetting(ctx, keyAIBaseURL)
	model, _ := s.st.GetSetting(ctx, keyAIModel)
	if baseURL == "" {
		baseURL = defaultAIBaseURL
	}
	if model == "" {
		model = defaultAIModel
	}
	apiKey, err := crypto.Decrypt(s.secret, s.getProviderKey(r, baseURL))
	if err != nil {
		return nil, err
	}
	if apiKey == "" {
		return nil, errAINotConfigured
	}
	return ai.NewClient(baseURL, apiKey, model), nil
}

// POST /api/ai/command
func (s *Server) handleAICommand(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	client, err := s.loadAIClient(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	var req struct {
		Prompt  string `json:"prompt"`
		Context string `json:"context"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if strings.TrimSpace(req.Prompt) == "" {
		writeErr(w, http.StatusBadRequest, "请描述你的需求")
		return
	}
	messages := []ai.Message{
		{Role: "system", Content: "你是一名资深 Linux 运维工程师。请根据用户需求，只输出一条可以直接在服务器上执行的命令，不要任何解释、前后缀或多余文字。若需求无法用单条命令完成，输出用 && 连接的组合命令。"},
		{Role: "user", Content: req.Prompt},
	}
	reply, err := client.Chat(ctx, messages)
	if err != nil {
		writeErr(w, http.StatusBadGateway, "AI 调用失败："+err.Error())
		return
	}
	s.recordAIHistory(ctx, "command", req.Context, req.Prompt, reply)
	log.Println("[ai] 生成命令完成")
	writeJSON(w, http.StatusOK, map[string]any{"result": reply})
}

// GET /api/ai/models?base_url=&api_key= (legacy) and POST /api/ai/models {base_url,api_key}
func (s *Server) handleListAIModels(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var baseURL, apiKey string
	if r.Method == http.MethodPost {
		var in struct {
			BaseURL string `json:"base_url"`
			APIKey  string `json:"api_key"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式错误")
			return
		}
		baseURL = strings.TrimSpace(in.BaseURL)
		apiKey = strings.TrimSpace(in.APIKey)
	} else {
		baseURL = strings.TrimSpace(r.URL.Query().Get("base_url"))
		apiKey = strings.TrimSpace(r.URL.Query().Get("api_key"))
	}
	if baseURL == "" {
		baseURL, _ = s.st.GetSetting(ctx, keyAIBaseURL)
	}
	if baseURL == "" {
		baseURL = defaultAIBaseURL
	}
	if apiKey == "" {
		apiKey, _ = crypto.Decrypt(s.secret, s.getProviderKey(r, baseURL))
	}
	client := ai.NewClient(baseURL, apiKey, "")
	models, err := client.ListModels(ctx)
	if err != nil {
		writeErr(w, http.StatusBadGateway, "获取模型列表失败："+err.Error())
		return
	}
	log.Println("[ai] 获取模型列表完成")
	writeJSON(w, http.StatusOK, map[string]any{"models": models})
}

// POST /api/ai/analyze
func (s *Server) handleAIAnalyze(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	client, err := s.loadAIClient(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	var req struct {
		Content string `json:"content"`
		Context string `json:"context"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if strings.TrimSpace(req.Content) == "" {
		writeErr(w, http.StatusBadRequest, "请粘贴要分析的日志或命令输出")
		return
	}
	messages := []ai.Message{
		{Role: "system", Content: ai.SystemPrompt},
		{Role: "user", Content: req.Content},
	}
	reply, err := client.Chat(ctx, messages)
	if err != nil {
		writeErr(w, http.StatusBadGateway, "AI 调用失败："+err.Error())
		return
	}
	s.recordAIHistory(ctx, "analyze", req.Context, req.Content, reply)
	log.Println("[ai] 日志分析完成")
	writeJSON(w, http.StatusOK, map[string]any{"result": reply})
}
