package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// CreateUser inserts a user.
func (s *Store) CreateUser(ctx context.Context, username, passwordHash string) (*User, error) {
	res, err := s.q.ExecContext(ctx,
		`INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)`,
		username, passwordHash, nowStr(),
	)
	if err != nil {
		return nil, err
	}
	id, _ := res.LastInsertId()
	return &User{ID: id, Username: username, PasswordHash: passwordHash, CreatedAt: time.Now()}, nil
}

// CreateFirstUser creates the first user only when the users table is empty.
// Returns false when a user already exists (initialisation already done).
func (s *Store) CreateFirstUser(ctx context.Context, username, passwordHash string) (bool, error) {
	created := false
	err := s.WithTx(ctx, func(tx *Store) error {
		var n int
		if err := tx.q.QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&n); err != nil {
			return err
		}
		if n > 0 {
			return nil
		}
		if _, err := tx.q.ExecContext(ctx,
			`INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)`,
			username, passwordHash, nowStr(),
		); err != nil {
			return err
		}
		created = true
		return nil
	})
	return created, err
}

// CountUsers returns the number of users.
func (s *Store) CountUsers(ctx context.Context) (int, error) {
	var n int
	err := s.q.QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&n)
	return n, err
}

// GetUserByUsername looks up a user by username.
func (s *Store) GetUserByUsername(ctx context.Context, username string) (*User, error) {
	row := s.q.QueryRowContext(ctx,
		`SELECT id, username, password_hash, created_at FROM users WHERE username = ?`, username)
	return scanUser(row)
}

// GetFirstUser returns the first (single-admin) user.
func (s *Store) GetFirstUser(ctx context.Context) (*User, error) {
	return scanUser(s.q.QueryRowContext(ctx,
		`SELECT id, username, password_hash, created_at FROM users ORDER BY id LIMIT 1`))
}

// GetUserByID looks up a user by id.
func (s *Store) GetUserByID(ctx context.Context, id int64) (*User, error) {
	return scanUser(s.q.QueryRowContext(ctx,
		`SELECT id, username, password_hash, created_at FROM users WHERE id = ?`, id))
}

// UpdateUsername changes a username.
func (s *Store) UpdateUsername(ctx context.Context, id int64, username string) error {
	_, err := s.q.ExecContext(ctx, `UPDATE users SET username = ? WHERE id = ?`, username, id)
	return err
}

// UpdatePasswordHash changes a password hash.
func (s *Store) UpdatePasswordHash(ctx context.Context, id int64, passwordHash string) error {
	_, err := s.q.ExecContext(ctx, `UPDATE users SET password_hash = ? WHERE id = ?`, passwordHash, id)
	return err
}

type rowScanner interface{ Scan(dest ...any) error }

func scanUser(row rowScanner) (*User, error) {
	var u User
	var created string
	if err := row.Scan(&u.ID, &u.Username, &u.PasswordHash, &created); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	u.CreatedAt, _ = time.Parse(time.RFC3339, created)
	return &u, nil
}
