package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"strings"
	"time"

	"mook/internal/crypto"
)

// APIKeyPrefix is the common prefix of agent access keys.
const APIKeyPrefix = "mk_"

// HashAPIKey returns the SHA-256 hex digest of a key plaintext.
func HashAPIKey(plaintext string) string {
	sum := sha256.Sum256([]byte(plaintext))
	return hex.EncodeToString(sum[:])
}

func joinScopes(scopes []string) string {
	out := make([]string, 0, len(scopes))
	for _, s := range scopes {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	return strings.Join(out, ",")
}

func splitScopes(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return []string{}
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// CreateAPIKey creates a key; plaintext is returned only once.
func (s *Store) CreateAPIKey(ctx context.Context, name string, scopes []string, expiresAt time.Time) (*APIKey, string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, "", errors.New("请填写密钥名称")
	}
	body, err := crypto.RandomHex(24)
	if err != nil {
		return nil, "", err
	}
	plaintext := APIKeyPrefix + body
	hash := HashAPIKey(plaintext)
	prefix := plaintext
	if len(prefix) > 11 {
		prefix = prefix[:11]
	}
	expires := ""
	if !expiresAt.IsZero() {
		expires = expiresAt.Format(time.RFC3339)
	}
	res, err := s.q.ExecContext(ctx,
		`INSERT INTO api_keys (name, prefix, key_hash, scopes, created_at, last_used_at, expires_at, revoked)
		 VALUES (?, ?, ?, ?, ?, '', ?, 0)`,
		name, prefix, hash, joinScopes(scopes), nowStr(), expires,
	)
	if err != nil {
		return nil, "", err
	}
	id, _ := res.LastInsertId()
	return &APIKey{
		ID:        id,
		Name:      name,
		Prefix:    prefix,
		Scopes:    splitScopes(joinScopes(scopes)),
		CreatedAt: time.Now(),
		ExpiresAt: expiresAt,
	}, plaintext, nil
}

func scanAPIKey(row rowScanner) (*APIKey, error) {
	var k APIKey
	var scopes, createdAt, lastUsed, expires string
	var revoked int
	if err := row.Scan(&k.ID, &k.Name, &k.Prefix, &k.KeyHash, &scopes, &createdAt, &lastUsed, &expires, &revoked); err != nil {
		return nil, err
	}
	k.Scopes = splitScopes(scopes)
	k.CreatedAt = parseTime(createdAt)
	k.LastUsedAt = parseTime(lastUsed)
	k.ExpiresAt = parseTime(expires)
	k.Revoked = revoked != 0
	return &k, nil
}

const apiKeyColumns = `id, name, prefix, key_hash, scopes, created_at, last_used_at, expires_at, revoked`

// ListAPIKeys returns all keys (newest first, no plaintext).
func (s *Store) ListAPIKeys(ctx context.Context) ([]*APIKey, error) {
	rows, err := s.q.QueryContext(ctx, `SELECT `+apiKeyColumns+` FROM api_keys ORDER BY id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*APIKey{}
	for rows.Next() {
		k, err := scanAPIKey(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

// GetAPIKeyByHash looks up a key by its SHA-256 hash.
func (s *Store) GetAPIKeyByHash(ctx context.Context, hash string) (*APIKey, error) {
	row := s.q.QueryRowContext(ctx, `SELECT `+apiKeyColumns+` FROM api_keys WHERE key_hash = ?`, hash)
	k, err := scanAPIKey(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return k, nil
}

// TouchAPIKey updates last_used_at.
func (s *Store) TouchAPIKey(ctx context.Context, id int64) error {
	_, err := s.q.ExecContext(ctx, `UPDATE api_keys SET last_used_at = ? WHERE id = ?`, nowStr(), id)
	return err
}

// RevokeAPIKey marks a key revoked (record kept for auditing).
func (s *Store) RevokeAPIKey(ctx context.Context, id int64) error {
	res, err := s.q.ExecContext(ctx, `UPDATE api_keys SET revoked = 1 WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// DeleteAPIKey deletes a key record.
func (s *Store) DeleteAPIKey(ctx context.Context, id int64) error {
	res, err := s.q.ExecContext(ctx, `DELETE FROM api_keys WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}
