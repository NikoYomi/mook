package store

import (
	"context"
	"database/sql"
	"errors"
	"strconv"
	"time"
)

// ListCommonCommands returns all commands (pinned first, then usage count).
func (s *Store) ListCommonCommands(ctx context.Context) ([]CommonCommand, error) {
	rows, err := s.q.QueryContext(ctx,
		`SELECT id, name, command, category, sort_order, usage_count, pinned
		 FROM common_commands ORDER BY pinned DESC, usage_count DESC, sort_order, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []CommonCommand
	for rows.Next() {
		var c CommonCommand
		var pinned int
		if err := rows.Scan(&c.ID, &c.Name, &c.Command, &c.Category, &c.SortOrder, &c.UsageCount, &pinned); err != nil {
			return nil, err
		}
		c.Pinned = pinned != 0
		out = append(out, c)
	}
	return out, rows.Err()
}

// ReplaceCommonCommands replaces the whole command list atomically.
func (s *Store) ReplaceCommonCommands(ctx context.Context, items []CommonCommand) error {
	return s.WithTx(ctx, func(tx *Store) error {
		if _, err := tx.q.ExecContext(ctx, `DELETE FROM common_commands`); err != nil {
			return err
		}
		for i, c := range items {
			if c.ID == "" || c.Name == "" || c.Command == "" {
				continue
			}
			pinned := 0
			if c.Pinned {
				pinned = 1
			}
			if _, err := tx.q.ExecContext(ctx,
				`INSERT INTO common_commands (id, name, command, category, sort_order, usage_count, pinned, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
				c.ID, c.Name, c.Command, c.Category, i, c.UsageCount, pinned, nowStr(),
			); err != nil {
				return err
			}
		}
		return nil
	})
}

// IncrementCommonCommandUsage increments usage_count for a command id.
func (s *Store) IncrementCommonCommandUsage(ctx context.Context, id string) error {
	_, err := s.q.ExecContext(ctx, `UPDATE common_commands SET usage_count = usage_count + 1 WHERE id = ?`, id)
	return err
}

// GetCommonCommand returns one command by id.
func (s *Store) GetCommonCommand(ctx context.Context, id string) (*CommonCommand, error) {
	row := s.q.QueryRowContext(ctx,
		`SELECT id, name, command, category, sort_order, usage_count, pinned
		 FROM common_commands WHERE id = ?`, id)
	var c CommonCommand
	var pinned int
	if err := row.Scan(&c.ID, &c.Name, &c.Command, &c.Category, &c.SortOrder, &c.UsageCount, &pinned); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	c.Pinned = pinned != 0
	return &c, nil
}

// AddCommonCommand inserts a single command (agent API). Empty ID is generated.
func (s *Store) AddCommonCommand(ctx context.Context, c *CommonCommand) (*CommonCommand, error) {
	if c.ID == "" {
		c.ID = "cmd-" + strconv.FormatInt(time.Now().UnixNano(), 10)
	}
	if c.Name == "" || c.Command == "" {
		return nil, errors.New("命令名称与内容不能为空")
	}
	var maxOrder sql.NullInt64
	_ = s.q.QueryRowContext(ctx, `SELECT MAX(sort_order) FROM common_commands`).Scan(&maxOrder)
	order := 0
	if maxOrder.Valid {
		order = int(maxOrder.Int64) + 1
	}
	pinned := 0
	if c.Pinned {
		pinned = 1
	}
	if _, err := s.q.ExecContext(ctx,
		`INSERT INTO common_commands (id, name, command, category, sort_order, usage_count, pinned, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		c.ID, c.Name, c.Command, c.Category, order, c.UsageCount, pinned, nowStr(),
	); err != nil {
		return nil, err
	}
	c.SortOrder = order
	return c, nil
}

// UpdateCommonCommand updates a single command. Empty name/command/category keep
// their previous values; pinned == nil keeps the previous pinned state.
func (s *Store) UpdateCommonCommand(ctx context.Context, id, name, command, category string, pinned *bool) (*CommonCommand, error) {
	current, err := s.GetCommonCommand(ctx, id)
	if err != nil {
		return nil, err
	}
	if name != "" {
		current.Name = name
	}
	if command != "" {
		current.Command = command
	}
	if category != "" {
		current.Category = category
	}
	if pinned != nil {
		current.Pinned = *pinned
	}
	pinInt := 0
	if current.Pinned {
		pinInt = 1
	}
	if _, err := s.q.ExecContext(ctx,
		`UPDATE common_commands SET name = ?, command = ?, category = ?, pinned = ? WHERE id = ?`,
		current.Name, current.Command, current.Category, pinInt, id,
	); err != nil {
		return nil, err
	}
	return current, nil
}

// DeleteCommonCommand deletes one command.
func (s *Store) DeleteCommonCommand(ctx context.Context, id string) error {
	res, err := s.q.ExecContext(ctx, `DELETE FROM common_commands WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}
