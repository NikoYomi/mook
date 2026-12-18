package store

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"
)

// ListServers returns all servers ordered by sort_order, id.
func (s *Store) ListServers(ctx context.Context) ([]*Server, error) {
	rows, err := s.q.QueryContext(ctx,
		`SELECT id, name, host, port, username, auth_type, password_enc, private_key_enc, tags, created_at, updated_at, last_connected_at, sort_order
		 FROM servers ORDER BY sort_order, id`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []*Server
	for rows.Next() {
		srv, err := scanServer(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, srv)
	}
	return out, rows.Err()
}

// GetServer returns one server (with encrypted credentials).
func (s *Store) GetServer(ctx context.Context, id int64) (*Server, error) {
	row := s.q.QueryRowContext(ctx,
		`SELECT id, name, host, port, username, auth_type, password_enc, private_key_enc, tags, created_at, updated_at, last_connected_at, sort_order
		 FROM servers WHERE id = ?`, id)
	return scanServer(row)
}

// CreateServer inserts a server and fills its ID/timestamps.
func (s *Store) CreateServer(ctx context.Context, srv *Server) (*Server, error) {
	now := nowStr()
	res, err := s.q.ExecContext(ctx,
		`INSERT INTO servers (name, host, port, username, auth_type, password_enc, private_key_enc, tags, created_at, updated_at, last_connected_at, sort_order)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		srv.Name, srv.Host, srv.Port, srv.Username, srv.AuthType, srv.PasswordEnc, srv.PrivateKeyEnc,
		joinTags(srv.Tags), now, now, timeStr(srv.LastConnectedAt), srv.SortOrder,
	)
	if err != nil {
		return nil, err
	}
	id, _ := res.LastInsertId()
	srv.ID = id
	srv.CreatedAt = time.Now()
	srv.UpdatedAt = time.Now()
	return srv, nil
}

// UpdateServer updates a server's mutable fields.
func (s *Store) UpdateServer(ctx context.Context, srv *Server) error {
	_, err := s.q.ExecContext(ctx,
		`UPDATE servers SET name=?, host=?, port=?, username=?, auth_type=?, password_enc=?, private_key_enc=?, tags=?, updated_at=?
		 WHERE id=?`,
		srv.Name, srv.Host, srv.Port, srv.Username, srv.AuthType, srv.PasswordEnc, srv.PrivateKeyEnc,
		joinTags(srv.Tags), nowStr(), srv.ID,
	)
	return err
}

// UpdateLastConnected records the last successful connection time.
func (s *Store) UpdateLastConnected(ctx context.Context, id int64) error {
	_, err := s.q.ExecContext(ctx, `UPDATE servers SET last_connected_at=? WHERE id=?`, nowStr(), id)
	return err
}

// DeleteServer deletes a server.
func (s *Store) DeleteServer(ctx context.Context, id int64) error {
	return s.WithTx(ctx, func(tx *Store) error {
		if _, err := tx.q.ExecContext(ctx, `DELETE FROM common_command_servers WHERE server_id = ?`, id); err != nil {
			return err
		}
		res, err := tx.q.ExecContext(ctx, `DELETE FROM servers WHERE id = ?`, id)
		if err != nil {
			return err
		}
		n, _ := res.RowsAffected()
		if n == 0 {
			return ErrNotFound
		}
		return nil
	})
}

// ReorderServers sets sort_order = index for the given ids.
func (s *Store) ReorderServers(ctx context.Context, ids []int64) error {
	return s.WithTx(ctx, func(tx *Store) error {
		for i, id := range ids {
			if _, err := tx.q.ExecContext(ctx, `UPDATE servers SET sort_order=? WHERE id=?`, i, id); err != nil {
				return err
			}
		}
		return nil
	})
}

// ClearServers deletes all servers (used by backup restore).
func (s *Store) ClearServers(ctx context.Context) error {
	if _, err := s.q.ExecContext(ctx, `DELETE FROM common_command_servers`); err != nil {
		return err
	}
	_, err := s.q.ExecContext(ctx, `DELETE FROM servers`)
	return err
}

func joinTags(tags []string) string { return strings.Join(tags, ",") }

func splitTags(raw string) []string {
	if raw == "" {
		return []string{}
	}
	out := []string{}
	for _, t := range strings.Split(raw, ",") {
		t = strings.TrimSpace(t)
		if t != "" {
			out = append(out, t)
		}
	}
	return out
}

func scanServer(row rowScanner) (*Server, error) {
	var srv Server
	var created, updated, lastConnected string
	if err := row.Scan(
		&srv.ID, &srv.Name, &srv.Host, &srv.Port, &srv.Username, &srv.AuthType,
		&srv.PasswordEnc, &srv.PrivateKeyEnc, &srv.TagsRaw, &created, &updated, &lastConnected, &srv.SortOrder,
	); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	srv.CreatedAt, _ = time.Parse(time.RFC3339, created)
	srv.UpdatedAt, _ = time.Parse(time.RFC3339, updated)
	srv.LastConnectedAt, _ = time.Parse(time.RFC3339, lastConnected)
	srv.Tags = splitTags(srv.TagsRaw)
	return &srv, nil
}
