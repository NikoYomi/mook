package api

import (
	"context"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"mook/internal/auth"
	"mook/internal/store"
)

const (
	auditDetailMax = 2000
	auditErrorMax  = 500
)

// truncateText cuts s to at most max bytes (on a rune boundary) and appends a
// suffix when truncated.
func truncateText(s string, max int) string {
	if len(s) <= max {
		return s
	}
	cut := max
	for cut > 0 && !utf8.RuneStart(s[cut]) {
		cut--
	}
	return s[:cut] + "…（已截断）"
}

// recordAudit writes an audit record for the current agent request. Failures
// are only logged and never affect the API response.
func (s *Server) recordAudit(r *http.Request, e store.AuditLog) {
	if key := auth.APIKeyFrom(r); key != nil {
		e.KeyID = key.ID
		e.KeyName = key.Name
		e.KeyPrefix = key.Prefix
	}
	if e.Status == "" {
		e.Status = "ok"
	}
	if e.CreatedAt == "" {
		e.CreatedAt = time.Now().Format(time.RFC3339)
	}
	e.Detail = truncateText(e.Detail, auditDetailMax)
	e.Error = truncateText(e.Error, auditErrorMax)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := s.st.AddAuditLog(ctx, &e); err != nil {
		log.Printf("[audit] 写入审计日志失败：%v", err)
	}
}

// serverNameFor returns the current name of a server ("" when missing).
func (s *Server) serverNameFor(ctx context.Context, id int64) string {
	if id <= 0 {
		return ""
	}
	if srv, err := s.st.GetServer(ctx, id); err == nil {
		return srv.Name
	}
	return ""
}

func auditDurationMs(start time.Time) int64 {
	ms := time.Since(start).Milliseconds()
	if ms < 0 {
		return 0
	}
	return ms
}

// GET /api/audit?limit=&offset=&server_id=&key_id=&action=&status=&q=
func (s *Server) handleListAudit(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f := store.AuditFilter{
		Action: strings.TrimSpace(q.Get("action")),
		Query:  strings.TrimSpace(q.Get("q")),
		Status: strings.TrimSpace(q.Get("status")),
	}
	if v, err := strconv.Atoi(q.Get("limit")); err == nil {
		f.Limit = v
	}
	if v, err := strconv.Atoi(q.Get("offset")); err == nil {
		f.Offset = v
	}
	if v, err := strconv.ParseInt(q.Get("server_id"), 10, 64); err == nil {
		f.ServerID = v
	}
	if v, err := strconv.ParseInt(q.Get("key_id"), 10, 64); err == nil {
		f.KeyID = v
	}
	if f.Limit <= 0 {
		f.Limit = 50
	}
	if f.Limit > 200 {
		f.Limit = 200
	}
	if f.Offset < 0 {
		f.Offset = 0
	}
	entries, total, err := s.st.ListAuditLogs(r.Context(), f)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "读取审计日志失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"entries": entries,
		"total":   total,
		"limit":   f.Limit,
		"offset":  f.Offset,
	})
}

// DELETE /api/audit
func (s *Server) handleClearAudit(w http.ResponseWriter, r *http.Request) {
	if err := s.st.ClearAuditLogs(r.Context()); err != nil {
		writeErr(w, http.StatusInternalServerError, "清空审计日志失败")
		return
	}
	log.Printf("[audit] 清空审计日志")
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
