package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// CreateSession stores a session token with a TTL.
func (s *Store) CreateSession(ctx context.Context, token string, userID int64, ttl time.Duration) error {
	now := time.Now()
	_, err := s.q.ExecContext(ctx,
		`INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
		token, userID, now.Add(ttl).Format(time.RFC3339), now.Format(time.RFC3339),
	)
	return err
}

// GetUserByToken validates a session token and returns its user.
// Expired sessions are deleted on access.
func (s *Store) GetUserByToken(ctx context.Context, token string) (*User, error) {
	if token == "" {
		return nil, ErrNotFound
	}
	var userID int64
	var expires string
	err := s.q.QueryRowContext(ctx,
		`SELECT user_id, expires_at FROM sessions WHERE token = ?`, token,
	).Scan(&userID, &expires)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	exp, err := time.Parse(time.RFC3339, expires)
	if err != nil || time.Now().After(exp) {
		_ = s.DeleteSession(ctx, token)
		return nil, ErrNotFound
	}
	return s.GetUserByID(ctx, userID)
}

// DeleteSession removes one session.
func (s *Store) DeleteSession(ctx context.Context, token string) error {
	_, err := s.q.ExecContext(ctx, `DELETE FROM sessions WHERE token = ?`, token)
	return err
}

// DeleteSessionsForUser removes every session of a user (used after password change).
func (s *Store) DeleteSessionsForUser(ctx context.Context, userID int64) error {
	_, err := s.q.ExecContext(ctx, `DELETE FROM sessions WHERE user_id = ?`, userID)
	return err
}

// DeleteExpiredSessions purges expired sessions.
func (s *Store) DeleteExpiredSessions(ctx context.Context) error {
	_, err := s.q.ExecContext(ctx, `DELETE FROM sessions WHERE expires_at < ?`, nowStr())
	return err
}
