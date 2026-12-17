package api

import (
	"encoding/json"
	"net/http"
	"strings"

	"mook/internal/ai"
	"mook/internal/crypto"
	"mook/internal/store"
)

const (
	keyAIBaseURL       = "ai_base_url"
	keyAIAPIKey        = "ai_api_key"
	keyAIModel         = "ai_model"
	keyAIValidated     = "ai_validated"
	keyCustomProviders = "ai_custom_providers"
	keyAIProviderKeys  = "ai_provider_keys"

	defaultAIBaseURL = "https://api.deepseek.com"
	defaultAIModel   = "deepseek-chat"
)

// CustomProvider is a saved custom AI provider. APIKey holds the encrypted key
// and is serialized only into the internal settings JSON (never API responses).
type CustomProvider struct {
	Name    string `json:"name"`
	BaseURL string `json:"base_url"`
	Model   string `json:"model"`
	APIKey  string `json:"api_key,omitempty"`
}

// migrateLegacyProviderKey copies the legacy single ai_api_key into the
// per-provider key map (idempotent).
func (s *Server) migrateLegacyProviderKey(r *http.Request) {
	ctx := r.Context()
	enc, _ := s.st.GetSetting(ctx, keyAIAPIKey)
	if enc == "" {
		return
	}
	baseURL, _ := s.st.GetSetting(ctx, keyAIBaseURL)
	if baseURL == "" {
		baseURL = defaultAIBaseURL
	}
	m := s.loadProviderKeys(r)
	key := normalizeAIBaseURL(baseURL)
	if _, ok := m[key]; ok {
		return
	}
	m[key] = enc
	if raw, err := json.Marshal(m); err == nil {
		_ = s.st.SetSetting(ctx, keyAIProviderKeys, string(raw))
	}
}

// GET /api/settings/ai
func (s *Server) handleGetAISettings(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	s.migrateLegacyProviderKey(r)
	baseURL, _ := s.st.GetSetting(ctx, keyAIBaseURL)
	model, _ := s.st.GetSetting(ctx, keyAIModel)
	validated, _ := s.st.GetSetting(ctx, keyAIValidated)
	if baseURL == "" {
		baseURL = defaultAIBaseURL
	}
	if model == "" {
		model = defaultAIModel
	}
	customProviders := s.loadCustomProviders(r)
	list := make([]map[string]any, 0, len(customProviders))
	for _, p := range customProviders {
		list = append(list, map[string]any{
			"name":        p.Name,
			"base_url":    p.BaseURL,
			"model":       p.Model,
			"has_api_key": p.APIKey != "",
		})
	}
	providerKeys := s.loadProviderKeys(r)
	if _, ok := providerKeys[normalizeAIBaseURL(baseURL)]; !ok {
		if enc, _ := s.st.GetSetting(ctx, keyAIAPIKey); enc != "" {
			providerKeys[normalizeAIBaseURL(baseURL)] = enc
		}
	}
	hasKeys := map[string]bool{}
	for k, v := range providerKeys {
		hasKeys[k] = v != ""
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"base_url":         baseURL,
		"model":            model,
		"has_api_key":      hasKeys[normalizeAIBaseURL(baseURL)],
		"validated":        validated == "1",
		"custom_providers": list,
		"provider_keys":    hasKeys,
	})
}

// POST /api/settings/ai
func (s *Server) handleSaveAISettings(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	s.migrateLegacyProviderKey(r)
	var in struct {
		BaseURL    string `json:"base_url"`
		Model      string `json:"model"`
		APIKey     string `json:"api_key"`
		ProviderID string `json:"provider_id"`
		CustomName string `json:"custom_name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if in.BaseURL != "" {
		_ = s.st.SetSetting(ctx, keyAIBaseURL, in.BaseURL)
	}
	if in.Model != "" {
		_ = s.st.SetSetting(ctx, keyAIModel, in.Model)
	}
	baseURL := strings.TrimSpace(in.BaseURL)
	if baseURL == "" {
		baseURL, _ = s.st.GetSetting(ctx, keyAIBaseURL)
	}
	if baseURL == "" {
		baseURL = defaultAIBaseURL
	}
	if in.APIKey != "" {
		enc, err := crypto.Encrypt(s.secret, in.APIKey)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "API Key 加密失败")
			return
		}
		_ = s.st.SetSetting(ctx, keyAIAPIKey, enc)
		_ = s.saveProviderKey(r, baseURL, enc)
	}
	model := strings.TrimSpace(in.Model)
	if model == "" {
		model, _ = s.st.GetSetting(ctx, keyAIModel)
	}
	if model == "" {
		model = defaultAIModel
	}
	apiKey := strings.TrimSpace(in.APIKey)
	if apiKey == "" {
		encKey := s.getProviderKey(r, baseURL)
		apiKey, _ = crypto.Decrypt(s.secret, encKey)
	}
	validated := false
	var verr string
	if apiKey != "" {
		client := ai.NewClient(baseURL, apiKey, model)
		if _, err := client.ListModels(ctx); err == nil {
			validated = true
		} else if _, err := client.Chat(ctx, []ai.Message{{Role: "user", Content: "ping"}}); err == nil {
			validated = true
		} else {
			verr = err.Error()
		}
	}
	_ = s.st.SetSetting(ctx, keyAIValidated, boolStr(validated))
	if validated && in.ProviderID == "custom" && strings.TrimSpace(in.CustomName) != "" {
		if err := s.saveCustomProvider(r, strings.TrimSpace(in.CustomName), baseURL, model, apiKey); err != nil {
			verr = "自定义厂商保存失败：" + err.Error()
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":        true,
		"validated": validated,
		"error":     verr,
	})
}

func (s *Server) loadCustomProviders(r *http.Request) []CustomProvider {
	raw, _ := s.st.GetSetting(r.Context(), keyCustomProviders)
	var list []CustomProvider
	if raw != "" {
		_ = json.Unmarshal([]byte(raw), &list)
	}
	if list == nil {
		list = []CustomProvider{}
	}
	return list
}

func (s *Server) saveCustomProvider(r *http.Request, name, baseURL, model, apiKey string) error {
	ctx := r.Context()
	list := s.loadCustomProviders(r)
	found := false
	for i := range list {
		if list[i].Name == name {
			list[i].BaseURL = baseURL
			list[i].Model = model
			if apiKey != "" {
				enc, err := crypto.Encrypt(s.secret, apiKey)
				if err != nil {
					return err
				}
				list[i].APIKey = enc
			}
			found = true
			break
		}
	}
	if !found {
		enc, err := crypto.Encrypt(s.secret, apiKey)
		if err != nil {
			return err
		}
		list = append(list, CustomProvider{Name: name, BaseURL: baseURL, Model: model, APIKey: enc})
	}
	raw, err := json.Marshal(list)
	if err != nil {
		return err
	}
	return s.st.SetSetting(ctx, keyCustomProviders, string(raw))
}

func boolStr(b bool) string {
	if b {
		return "1"
	}
	return "0"
}

func normalizeAIBaseURL(u string) string {
	u = strings.ToLower(strings.TrimSpace(u))
	return strings.TrimRight(u, "/")
}

func (s *Server) loadProviderKeys(r *http.Request) map[string]string {
	raw, _ := s.st.GetSetting(r.Context(), keyAIProviderKeys)
	if raw == "" {
		return map[string]string{}
	}
	m := map[string]string{}
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		return map[string]string{}
	}
	return m
}

func (s *Server) getProviderKey(r *http.Request, baseURL string) string {
	if baseURL == "" {
		baseURL = defaultAIBaseURL
	}
	m := s.loadProviderKeys(r)
	if enc, ok := m[normalizeAIBaseURL(baseURL)]; ok && enc != "" {
		return enc
	}
	enc, _ := s.st.GetSetting(r.Context(), keyAIAPIKey)
	return enc
}

func (s *Server) saveProviderKey(r *http.Request, baseURL, enc string) error {
	m := s.loadProviderKeys(r)
	m[normalizeAIBaseURL(baseURL)] = enc
	raw, err := json.Marshal(m)
	if err != nil {
		return err
	}
	return s.st.SetSetting(r.Context(), keyAIProviderKeys, string(raw))
}

var _ = store.ErrNotFound
