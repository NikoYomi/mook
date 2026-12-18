package store

import (
	"context"
	"time"
)

// maxAIHistoryEntries bounds the persisted AI conversation history.
const maxAIHistoryEntries = 200

// AIHistory is a persisted AI conversation entry (log analysis or command
// generation).
type AIHistory struct {
	ID        int64  `json:"id"`
	Kind      string `json:"kind"`
	Context   string `json:"context"`
	Prompt    string `json:"prompt"`
	Response  string `json:"response"`
	CreatedAt string `json:"created_at"`
}

// AddAIHistory stores a conversation entry and prunes the oldest records.
func (s *Store) AddAIHistory(ctx context.Context, e *AIHistory) error {
	if e.CreatedAt == "" {
		e.CreatedAt = time.Now().Format(time.RFC3339)
	}
	res, err := s.q.ExecContext(ctx,
		`INSERT INTO ai_history (kind, context, prompt, response, created_at) VALUES (?, ?, ?, ?, ?)`,
		e.Kind, e.Context, e.Prompt, e.Response, e.CreatedAt,
	)
	if err != nil {
		return err
	}
	e.ID, _ = res.LastInsertId()
	_, _ = s.q.ExecContext(ctx,
		`DELETE FROM ai_history WHERE id NOT IN (SELECT id FROM ai_history ORDER BY id DESC LIMIT ?)`,
		maxAIHistoryEntries,
	)
	return nil
}

// ListAIHistory returns history entries newest first plus the total count.
func (s *Store) ListAIHistory(ctx context.Context, limit, offset int) ([]*AIHistory, int, error) {
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	if offset < 0 {
		offset = 0
	}
	var total int
	if err := s.q.QueryRowContext(ctx, `SELECT COUNT(*) FROM ai_history`).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.q.QueryContext(ctx,
		`SELECT id, kind, context, prompt, response, created_at FROM ai_history ORDER BY id DESC LIMIT ? OFFSET ?`,
		limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	out := []*AIHistory{}
	for rows.Next() {
		var e AIHistory
		if err := rows.Scan(&e.ID, &e.Kind, &e.Context, &e.Prompt, &e.Response, &e.CreatedAt); err != nil {
			return nil, 0, err
		}
		out = append(out, &e)
	}
	return out, total, rows.Err()
}

// DeleteAIHistory removes one history entry.
func (s *Store) DeleteAIHistory(ctx context.Context, id int64) error {
	res, err := s.q.ExecContext(ctx, `DELETE FROM ai_history WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// ClearAIHistory removes all history entries.
func (s *Store) ClearAIHistory(ctx context.Context) error {
	_, err := s.q.ExecContext(ctx, `DELETE FROM ai_history`)
	return err
}
