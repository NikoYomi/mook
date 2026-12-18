package store

import (
	"context"
	"strings"
	"time"
)

// AuditLog records an action performed by an external agent through an API key.
type AuditLog struct {
	ID         int64  `json:"id"`
	KeyID      int64  `json:"key_id"`
	KeyName    string `json:"key_name"`
	KeyPrefix  string `json:"key_prefix"`
	Action     string `json:"action"`
	ServerID   int64  `json:"server_id"`
	ServerName string `json:"server_name"`
	Detail     string `json:"detail"`
	Status     string `json:"status"`
	Error      string `json:"error,omitempty"`
	DurationMs int64  `json:"duration_ms"`
	CreatedAt  string `json:"created_at"`
}

// AuditFilter narrows ListAuditLogs. Action may be exact ("exec") or a prefix
// ending with a dot ("files.").
type AuditFilter struct {
	Limit    int
	Offset   int
	ServerID int64
	KeyID    int64
	Action   string
	Query    string
	Status   string
}

// AddAuditLog appends an audit record.
func (s *Store) AddAuditLog(ctx context.Context, e *AuditLog) error {
	if e.CreatedAt == "" {
		e.CreatedAt = time.Now().Format(time.RFC3339)
	}
	if e.Status == "" {
		e.Status = "ok"
	}
	res, err := s.q.ExecContext(ctx,
		`INSERT INTO audit_logs (key_id, key_name, key_prefix, action, server_id, server_name, detail, status, error, duration_ms, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		e.KeyID, e.KeyName, e.KeyPrefix, e.Action, e.ServerID, e.ServerName,
		e.Detail, e.Status, e.Error, e.DurationMs, e.CreatedAt,
	)
	if err != nil {
		return err
	}
	e.ID, _ = res.LastInsertId()
	return nil
}

// ListAuditLogs returns audit records newest first plus the total match count.
func (s *Store) ListAuditLogs(ctx context.Context, f AuditFilter) ([]*AuditLog, int, error) {
	if f.Limit <= 0 {
		f.Limit = 50
	}
	if f.Limit > 200 {
		f.Limit = 200
	}
	if f.Offset < 0 {
		f.Offset = 0
	}
	var where []string
	var args []any
	if f.ServerID > 0 {
		where = append(where, "server_id = ?")
		args = append(args, f.ServerID)
	}
	if f.KeyID > 0 {
		where = append(where, "key_id = ?")
		args = append(args, f.KeyID)
	}
	if f.Action != "" {
		if strings.HasSuffix(f.Action, ".") {
			where = append(where, "action LIKE ?")
			args = append(args, f.Action+"%")
		} else {
			where = append(where, "action = ?")
			args = append(args, f.Action)
		}
	}
	if f.Status != "" {
		where = append(where, "status = ?")
		args = append(args, f.Status)
	}
	if q := strings.TrimSpace(f.Query); q != "" {
		like := "%" + escapeLike(q) + "%"
		where = append(where, `(detail LIKE ? ESCAPE '\' OR server_name LIKE ? ESCAPE '\' OR key_name LIKE ? ESCAPE '\' OR error LIKE ? ESCAPE '\')`)
		args = append(args, like, like, like, like)
	}
	clause := ""
	if len(where) > 0 {
		clause = " WHERE " + strings.Join(where, " AND ")
	}
	var total int
	if err := s.q.QueryRowContext(ctx, `SELECT COUNT(*) FROM audit_logs`+clause, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	qargs := append(append([]any{}, args...), f.Limit, f.Offset)
	rows, err := s.q.QueryContext(ctx,
		`SELECT id, key_id, key_name, key_prefix, action, server_id, server_name, detail, status, error, duration_ms, created_at
		 FROM audit_logs`+clause+` ORDER BY id DESC LIMIT ? OFFSET ?`, qargs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	out := []*AuditLog{}
	for rows.Next() {
		var e AuditLog
		if err := rows.Scan(&e.ID, &e.KeyID, &e.KeyName, &e.KeyPrefix, &e.Action, &e.ServerID,
			&e.ServerName, &e.Detail, &e.Status, &e.Error, &e.DurationMs, &e.CreatedAt); err != nil {
			return nil, 0, err
		}
		out = append(out, &e)
	}
	return out, total, rows.Err()
}

// ClearAuditLogs deletes all audit records.
func (s *Store) ClearAuditLogs(ctx context.Context) error {
	_, err := s.q.ExecContext(ctx, `DELETE FROM audit_logs`)
	return err
}

func escapeLike(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(s)
}
