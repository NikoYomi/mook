package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"mook/internal/store"
)

const (
	headerAuthorization = "Authorization"
	headerAPIKey        = "X-API-Key"
	bearerPrefix        = "Bearer "
)

// apiKeyCtxKey is distinct from the browser session ctxKey so the two
// identity sources can never be confused.
type apiKeyCtxKey struct{}

// APIKeyFrom returns the authenticated API key from the request context.
func APIKeyFrom(r *http.Request) *store.APIKey {
	k, _ := r.Context().Value(apiKeyCtxKey{}).(*store.APIKey)
	return k
}

func extractAPIKey(r *http.Request) string {
	if raw := strings.TrimSpace(r.Header.Get(headerAuthorization)); raw != "" {
		if len(raw) >= len(bearerPrefix) && strings.EqualFold(raw[:len(bearerPrefix)], bearerPrefix) {
			return strings.TrimSpace(raw[len(bearerPrefix):])
		}
	}
	return strings.TrimSpace(r.Header.Get(headerAPIKey))
}

// RequireAPIKey is the API-key authentication middleware for /api/agent/*.
func RequireAPIKey(st *store.Store, scope string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			plaintext := extractAPIKey(r)
			if plaintext == "" {
				writeAPIError(w, http.StatusUnauthorized, "缺少 API 密钥")
				return
			}
			key, err := st.GetAPIKeyByHash(r.Context(), store.HashAPIKey(plaintext))
			if err != nil {
				// Do not distinguish "not found" from "hash mismatch".
				writeAPIError(w, http.StatusUnauthorized, "API 密钥无效")
				return
			}
			if key.Revoked {
				writeAPIError(w, http.StatusUnauthorized, "API 密钥已撤销")
				return
			}
			if !key.Valid() {
				writeAPIError(w, http.StatusUnauthorized, "API 密钥已过期")
				return
			}
			if scope != "" && !key.HasScope(scope) {
				writeAPIError(w, http.StatusForbidden, "密钥缺少权限："+scope)
				return
			}
			_ = st.TouchAPIKey(r.Context(), key.ID)
			ctx := context.WithValue(r.Context(), apiKeyCtxKey{}, key)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func writeAPIError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	body, err := json.Marshal(map[string]string{"error": msg})
	if err != nil {
		body = []byte(`{"error":"请求失败"}`)
	}
	_, _ = w.Write(body)
}
