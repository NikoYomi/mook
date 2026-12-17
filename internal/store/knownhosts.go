package store

import (
	"context"
	"database/sql"
	"errors"
)

// GetKnownHost returns the stored host key for host:port.
func (s *Store) GetKnownHost(ctx context.Context, host string, port int) (keyType, publicKey string, ok bool, err error) {
	err = s.q.QueryRowContext(ctx,
		`SELECT key_type, public_key FROM known_hosts WHERE host = ? AND port = ?`, host, port,
	).Scan(&keyType, &publicKey)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", "", false, nil
		}
		return "", "", false, err
	}
	return keyType, publicKey, true, nil
}

// SaveKnownHost stores (or replaces) the host key for host:port.
func (s *Store) SaveKnownHost(ctx context.Context, host string, port int, keyType, publicKey string) error {
	_, err := s.q.ExecContext(ctx,
		`INSERT INTO known_hosts (host, port, key_type, public_key, added_at) VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT(host, port) DO UPDATE SET key_type = excluded.key_type, public_key = excluded.public_key, added_at = excluded.added_at`,
		host, port, keyType, publicKey, nowStr(),
	)
	return err
}
