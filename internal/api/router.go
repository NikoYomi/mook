// Package api wires HTTP routes and handlers.
package api

import (
	"context"
	"net/http"
	"sync"
	"time"

	"mook/internal/auth"
	"mook/internal/config"
	"mook/internal/sshx"
	"mook/internal/store"
	"mook/internal/ws"
)

// Server holds all handler dependencies.
type Server struct {
	cfg      *config.Config
	st       *store.Store
	secret   string
	limiter  *auth.Limiter
	pool     *ConnPool
	dialer   *sshx.Dialer
	frontend *frontendHandler

	cpuMu   sync.Mutex
	cpuPrev map[int64]cpuSample

	versionMu        sync.Mutex
	versionCache     *versionCheck
	versionCheckedAt time.Time

	pairMu    sync.Mutex
	pairs     map[string]*pairRequest
	pairCodes map[string]string
}

// New constructs the API server with its dependencies.
func New(cfg *config.Config, st *store.Store, secret string) *Server {
	return &Server{
		cfg:       cfg,
		st:        st,
		secret:    secret,
		limiter:   auth.NewLimiter(),
		pool:      NewConnPool(),
		dialer:    &sshx.Dialer{HostKeyMode: cfg.SSHHostKey, KnownHosts: st},
		frontend:  newFrontendHandler(cfg),
		cpuPrev:   map[int64]cpuSample{},
		pairs:     map[string]*pairRequest{},
		pairCodes: map[string]string{},
	}
}

// StartBackgroundTasks starts periodic maintenance (connection pool cleanup).
func (s *Server) StartBackgroundTasks(ctx context.Context) {
	s.pool.StartCleaner(ctx)
}

// Handler returns the fully wrapped HTTP handler.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	authed := auth.RequireAuth(s.st)

	// ---- public ----
	mux.HandleFunc("GET /api/setup/status", s.handleSetupStatus)
	mux.HandleFunc("POST /api/setup", s.handleSetup)
	mux.HandleFunc("POST /api/login", s.handleLogin)
	mux.HandleFunc("POST /api/logout", s.handleLogout)
	mux.HandleFunc("GET /api/agent/info", s.handleAgentInfo)
	mux.HandleFunc("POST /api/agent/pair/start", s.handlePairStart)
	mux.HandleFunc("POST /api/agent/pair/status", s.handlePairStatus)

	// ---- cookie session ----
	mux.Handle("GET /api/me", authed(http.HandlerFunc(s.handleMe)))
	mux.Handle("GET /api/servers", authed(http.HandlerFunc(s.handleListServers)))
	mux.Handle("POST /api/servers", authed(http.HandlerFunc(s.handleCreateServer)))
	mux.Handle("PUT /api/servers/{id}", authed(http.HandlerFunc(s.handleUpdateServer)))
	mux.Handle("DELETE /api/servers/{id}", authed(http.HandlerFunc(s.handleDeleteServer)))
	mux.Handle("PUT /api/servers/reorder", authed(http.HandlerFunc(s.handleReorderServers)))
	mux.Handle("GET /api/servers/{id}/stats", authed(http.HandlerFunc(s.handleServerStats)))
	mux.Handle("GET /api/commands", authed(http.HandlerFunc(s.handleListCommands)))
	mux.Handle("POST /api/commands", authed(http.HandlerFunc(s.handleCreateCommand)))
	mux.Handle("PUT /api/commands", authed(http.HandlerFunc(s.handleSaveCommands)))
	mux.Handle("PUT /api/commands/{id}", authed(http.HandlerFunc(s.handleUpdateCommand)))
	mux.Handle("DELETE /api/commands/{id}", authed(http.HandlerFunc(s.handleDeleteCommand)))
	mux.Handle("POST /api/commands/{id}/use", authed(http.HandlerFunc(s.handleUseCommand)))
	mux.Handle("GET /api/servers/{id}/files", authed(http.HandlerFunc(s.handleListFiles)))
	mux.Handle("GET /api/servers/{id}/files/download", authed(http.HandlerFunc(s.handleDownloadFile)))
	mux.Handle("POST /api/servers/{id}/files/upload", authed(http.HandlerFunc(s.handleUploadFile)))
	mux.Handle("POST /api/servers/{id}/files/mkdir", authed(http.HandlerFunc(s.handleMkdir)))
	mux.Handle("POST /api/servers/{id}/files/rename", authed(http.HandlerFunc(s.handleRename)))
	mux.Handle("POST /api/servers/{id}/files/remove", authed(http.HandlerFunc(s.handleRemove)))
	mux.Handle("GET /api/settings/ai", authed(http.HandlerFunc(s.handleGetAISettings)))
	mux.Handle("POST /api/settings/ai", authed(http.HandlerFunc(s.handleSaveAISettings)))
	mux.Handle("POST /api/ai/command", authed(http.HandlerFunc(s.handleAICommand)))
	mux.Handle("POST /api/ai/analyze", authed(http.HandlerFunc(s.handleAIAnalyze)))
	mux.Handle("GET /api/ai/models", authed(http.HandlerFunc(s.handleListAIModels)))
	mux.Handle("POST /api/ai/models", authed(http.HandlerFunc(s.handleListAIModels)))
	mux.Handle("GET /api/ai/history", authed(http.HandlerFunc(s.handleListAIHistory)))
	mux.Handle("DELETE /api/ai/history", authed(http.HandlerFunc(s.handleClearAIHistory)))
	mux.Handle("DELETE /api/ai/history/{id}", authed(http.HandlerFunc(s.handleDeleteAIHistory)))
	mux.Handle("GET /api/version", authed(http.HandlerFunc(s.handleVersionCheck)))
	mux.Handle("GET /api/audit", authed(http.HandlerFunc(s.handleListAudit)))
	mux.Handle("DELETE /api/audit", authed(http.HandlerFunc(s.handleClearAudit)))
	// Username comes only from MOOK_USERNAME; kept as 403 for older clients.
	mux.Handle("POST /api/me/username", authed(http.HandlerFunc(s.handleChangeUsername)))
	mux.Handle("POST /api/me/verify-password", authed(http.HandlerFunc(s.handleVerifyPassword)))
	mux.Handle("POST /api/me/password", authed(http.HandlerFunc(s.handleChangePassword)))
	mux.Handle("GET /api/backup", authed(http.HandlerFunc(s.handleExportBackup)))
	mux.Handle("POST /api/backup/export", authed(http.HandlerFunc(s.handleExportBackupEncrypted)))
	mux.Handle("POST /api/backup/restore", authed(http.HandlerFunc(s.handleRestoreBackup)))

	// ---- websocket terminal ----
	term := &ws.Terminal{St: s.st, Secret: s.secret, Dialer: s.dialer}
	mux.Handle("GET /ws/terminal", authed(term))

	// ---- Agent 接入配对（管理员在网页端批准）----
	mux.Handle("GET /api/pair/{code}", authed(http.HandlerFunc(s.handlePairGet)))
	mux.Handle("POST /api/pair/{code}/approve", authed(http.HandlerFunc(s.handlePairApprove)))
	mux.Handle("POST /api/pair/{code}/deny", authed(http.HandlerFunc(s.handlePairDeny)))

	// ---- API keys (browser, cookie session) ----
	mux.Handle("GET /api/keys/scopes", authed(http.HandlerFunc(s.handleListKeyScopes)))
	mux.Handle("GET /api/keys", authed(http.HandlerFunc(s.handleListKeys)))
	mux.Handle("POST /api/keys", authed(http.HandlerFunc(s.handleCreateKey)))
	mux.Handle("POST /api/keys/{id}/revoke", authed(http.HandlerFunc(s.handleRevokeKey)))
	mux.Handle("DELETE /api/keys/{id}", authed(http.HandlerFunc(s.handleDeleteKey)))

	// ---- agent API (API key auth) ----
	mux.Handle("GET /api/agent/me",
		auth.RequireAPIKey(s.st, "")(http.HandlerFunc(s.handleAgentMe)))
	mux.Handle("GET /api/agent/servers",
		auth.RequireAPIKey(s.st, "servers:read")(http.HandlerFunc(s.handleAgentListServers)))
	mux.Handle("POST /api/agent/servers",
		auth.RequireAPIKey(s.st, "servers:write")(http.HandlerFunc(s.handleAgentCreateServer)))
	mux.Handle("GET /api/agent/servers/{id}",
		auth.RequireAPIKey(s.st, "servers:read")(http.HandlerFunc(s.handleAgentGetServer)))
	mux.Handle("PUT /api/agent/servers/{id}",
		auth.RequireAPIKey(s.st, "servers:write")(http.HandlerFunc(s.handleAgentUpdateServer)))
	mux.Handle("DELETE /api/agent/servers/{id}",
		auth.RequireAPIKey(s.st, "servers:write")(http.HandlerFunc(s.handleAgentDeleteServer)))
	mux.Handle("POST /api/agent/servers/{id}/exec",
		auth.RequireAPIKey(s.st, "servers:exec")(http.HandlerFunc(s.handleAgentExec)))
	mux.Handle("GET /api/agent/servers/{id}/files",
		auth.RequireAPIKey(s.st, "servers:exec")(http.HandlerFunc(s.handleAgentListFiles)))
	mux.Handle("GET /api/agent/servers/{id}/files/read",
		auth.RequireAPIKey(s.st, "servers:exec")(http.HandlerFunc(s.handleAgentReadFile)))
	mux.Handle("POST /api/agent/servers/{id}/files/write",
		auth.RequireAPIKey(s.st, "servers:exec")(http.HandlerFunc(s.handleAgentWriteFile)))
	mux.Handle("GET /api/agent/commands",
		auth.RequireAPIKey(s.st, "commands:read")(http.HandlerFunc(s.handleAgentListCommands)))
	mux.Handle("POST /api/agent/commands",
		auth.RequireAPIKey(s.st, "commands:write")(http.HandlerFunc(s.handleAgentCreateCommand)))
	mux.Handle("PUT /api/agent/commands/{id}",
		auth.RequireAPIKey(s.st, "commands:write")(http.HandlerFunc(s.handleAgentUpdateCommand)))
	mux.Handle("DELETE /api/agent/commands/{id}",
		auth.RequireAPIKey(s.st, "commands:write")(http.HandlerFunc(s.handleAgentDeleteCommand)))
	mux.Handle("POST /api/agent/commands/{id}/use",
		auth.RequireAPIKey(s.st, "commands:read")(http.HandlerFunc(s.handleAgentUseCommand)))

	// ---- frontend static + SPA fallback ----
	mux.Handle("/", s.frontend)

	var h http.Handler = mux
	h = bodyLimit(h)
	h = securityHeaders(h)
	h = logRequests(h)
	h = recoverer(h)
	return h
}
