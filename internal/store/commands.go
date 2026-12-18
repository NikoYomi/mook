package store

import (
	"context"
	"database/sql"
	"errors"
	"strconv"
	"time"
)

const commandColumns = `id, name, command, category, sort_order, usage_count, pinned, host_only`

func scanCommonCommand(sc rowScanner) (*CommonCommand, error) {
	var c CommonCommand
	var pinned, hostOnly int
	if err := sc.Scan(&c.ID, &c.Name, &c.Command, &c.Category, &c.SortOrder, &c.UsageCount, &pinned, &hostOnly); err != nil {
		return nil, err
	}
	c.Pinned = pinned != 0
	c.HostOnly = hostOnly != 0
	if c.HostOnly {
		c.Scope = "hosts"
	} else {
		c.Scope = "all"
	}
	c.ServerIDs = []int64{}
	return &c, nil
}

// attachCommandServers fills ServerIDs for host-scoped commands.
func (s *Store) attachCommandServers(ctx context.Context, cmds []CommonCommand) error {
	need := false
	for i := range cmds {
		if cmds[i].HostOnly {
			need = true
			break
		}
	}
	if !need {
		return nil
	}
	rows, err := s.q.QueryContext(ctx, `SELECT command_id, server_id FROM common_command_servers ORDER BY server_id`)
	if err != nil {
		return err
	}
	defer rows.Close()
	byCmd := map[string][]int64{}
	for rows.Next() {
		var cmdID string
		var sid int64
		if err := rows.Scan(&cmdID, &sid); err != nil {
			return err
		}
		byCmd[cmdID] = append(byCmd[cmdID], sid)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range cmds {
		if cmds[i].HostOnly {
			if ids, ok := byCmd[cmds[i].ID]; ok {
				cmds[i].ServerIDs = ids
			}
		}
	}
	return nil
}

// filterExistingServerIDs keeps only ids that refer to existing servers (order
// preserved, duplicates removed). Unknown ids are ignored.
func (s *Store) filterExistingServerIDs(ctx context.Context, ids []int64) ([]int64, error) {
	seen := map[int64]bool{}
	out := []int64{}
	for _, id := range ids {
		if id <= 0 || seen[id] {
			continue
		}
		seen[id] = true
		var one int
		err := s.q.QueryRowContext(ctx, `SELECT 1 FROM servers WHERE id = ?`, id).Scan(&one)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, nil
}

func (s *Store) replaceCommandServers(ctx context.Context, commandID string, ids []int64) error {
	if _, err := s.q.ExecContext(ctx, `DELETE FROM common_command_servers WHERE command_id = ?`, commandID); err != nil {
		return err
	}
	for _, sid := range ids {
		if _, err := s.q.ExecContext(ctx,
			`INSERT OR IGNORE INTO common_command_servers (command_id, server_id) VALUES (?, ?)`, commandID, sid); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) queryCommands(ctx context.Context, query string, args ...any) ([]CommonCommand, error) {
	rows, err := s.q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	out := []CommonCommand{}
	for rows.Next() {
		c, err := scanCommonCommand(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, *c)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	if err := s.attachCommandServers(ctx, out); err != nil {
		return nil, err
	}
	return out, nil
}

// ListCommonCommands returns all commands (pinned first, then usage count).
func (s *Store) ListCommonCommands(ctx context.Context) ([]CommonCommand, error) {
	return s.queryCommands(ctx,
		`SELECT `+commandColumns+` FROM common_commands ORDER BY pinned DESC, usage_count DESC, sort_order, id`)
}

// ListCommonCommandsForServer returns the commands available on a server:
// universal commands plus those assigned to that server.
func (s *Store) ListCommonCommandsForServer(ctx context.Context, serverID int64) ([]CommonCommand, error) {
	return s.queryCommands(ctx,
		`SELECT `+commandColumns+` FROM common_commands
		 WHERE host_only = 0 OR id IN (SELECT command_id FROM common_command_servers WHERE server_id = ?)
		 ORDER BY pinned DESC, usage_count DESC, sort_order, id`, serverID)
}

// ReplaceCommonCommands replaces the whole command list atomically (used for
// default seeding, legacy backups and restore).
func (s *Store) ReplaceCommonCommands(ctx context.Context, items []CommonCommand) error {
	return s.WithTx(ctx, func(tx *Store) error {
		if _, err := tx.q.ExecContext(ctx, `DELETE FROM common_command_servers`); err != nil {
			return err
		}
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
			hostOnly := 0
			if c.Scope == "hosts" || c.HostOnly {
				hostOnly = 1
			}
			if _, err := tx.q.ExecContext(ctx,
				`INSERT INTO common_commands (id, name, command, category, sort_order, usage_count, pinned, host_only, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				c.ID, c.Name, c.Command, c.Category, i, c.UsageCount, pinned, hostOnly, nowStr(),
			); err != nil {
				return err
			}
			if hostOnly == 1 {
				ids, err := tx.filterExistingServerIDs(ctx, c.ServerIDs)
				if err != nil {
					return err
				}
				if err := tx.replaceCommandServers(ctx, c.ID, ids); err != nil {
					return err
				}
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
	row := s.q.QueryRowContext(ctx, `SELECT `+commandColumns+` FROM common_commands WHERE id = ?`, id)
	c, err := scanCommonCommand(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if c.HostOnly {
		rows, err := s.q.QueryContext(ctx, `SELECT server_id FROM common_command_servers WHERE command_id = ? ORDER BY server_id`, id)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		for rows.Next() {
			var sid int64
			if err := rows.Scan(&sid); err != nil {
				return nil, err
			}
			c.ServerIDs = append(c.ServerIDs, sid)
		}
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	return c, nil
}

// AddCommonCommand inserts a single command. Empty ID is generated. Scope
// defaults to "all"; scope "hosts" stores server_ids (unknown ids are ignored).
func (s *Store) AddCommonCommand(ctx context.Context, c *CommonCommand) (*CommonCommand, error) {
	if c.ID == "" {
		c.ID = "cmd-" + strconv.FormatInt(time.Now().UnixNano(), 10)
	}
	if c.Name == "" || c.Command == "" {
		return nil, errors.New("命令名称与内容不能为空")
	}
	hostOnly := 0
	if c.Scope == "hosts" {
		hostOnly = 1
	} else {
		c.Scope = "all"
	}
	err := s.WithTx(ctx, func(tx *Store) error {
		var maxOrder sql.NullInt64
		_ = tx.q.QueryRowContext(ctx, `SELECT MAX(sort_order) FROM common_commands`).Scan(&maxOrder)
		order := 0
		if maxOrder.Valid {
			order = int(maxOrder.Int64) + 1
		}
		pinned := 0
		if c.Pinned {
			pinned = 1
		}
		if _, err := tx.q.ExecContext(ctx,
			`INSERT INTO common_commands (id, name, command, category, sort_order, usage_count, pinned, host_only, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			c.ID, c.Name, c.Command, c.Category, order, c.UsageCount, pinned, hostOnly, nowStr(),
		); err != nil {
			return err
		}
		c.SortOrder = order
		c.HostOnly = hostOnly == 1
		if c.HostOnly {
			ids, err := tx.filterExistingServerIDs(ctx, c.ServerIDs)
			if err != nil {
				return err
			}
			if err := tx.replaceCommandServers(ctx, c.ID, ids); err != nil {
				return err
			}
			c.ServerIDs = ids
		} else {
			c.ServerIDs = []int64{}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return c, nil
}

// UpdateCommonCommand updates a single command. Empty name/command/category
// keep their previous values; pinned == nil keeps the previous pinned state.
// scope == nil keeps the previous scope; scope "all" clears host associations;
// scope "hosts" sets them from serverIDs (nil serverIDs keeps existing ones).
func (s *Store) UpdateCommonCommand(ctx context.Context, id, name, command, category string, pinned *bool, scope *string, serverIDs *[]int64) (*CommonCommand, error) {
	err := s.WithTx(ctx, func(tx *Store) error {
		current, err := tx.GetCommonCommand(ctx, id)
		if err != nil {
			return err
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
		if scope != nil {
			if *scope == "hosts" {
				current.HostOnly = true
				current.Scope = "hosts"
			} else {
				current.HostOnly = false
				current.Scope = "all"
				current.ServerIDs = []int64{}
				if err := tx.replaceCommandServers(ctx, id, nil); err != nil {
					return err
				}
			}
		}
		if current.HostOnly && serverIDs != nil {
			ids, err := tx.filterExistingServerIDs(ctx, *serverIDs)
			if err != nil {
				return err
			}
			if err := tx.replaceCommandServers(ctx, id, ids); err != nil {
				return err
			}
			current.ServerIDs = ids
		}
		pinInt := 0
		if current.Pinned {
			pinInt = 1
		}
		hostOnly := 0
		if current.HostOnly {
			hostOnly = 1
		}
		_, err = tx.q.ExecContext(ctx,
			`UPDATE common_commands SET name = ?, command = ?, category = ?, pinned = ?, host_only = ? WHERE id = ?`,
			current.Name, current.Command, current.Category, pinInt, hostOnly, id,
		)
		return err
	})
	if err != nil {
		return nil, err
	}
	return s.GetCommonCommand(ctx, id)
}

// DeleteCommonCommand deletes one command and its host associations.
func (s *Store) DeleteCommonCommand(ctx context.Context, id string) error {
	return s.WithTx(ctx, func(tx *Store) error {
		if _, err := tx.q.ExecContext(ctx, `DELETE FROM common_command_servers WHERE command_id = ?`, id); err != nil {
			return err
		}
		res, err := tx.q.ExecContext(ctx, `DELETE FROM common_commands WHERE id = ?`, id)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return ErrNotFound
		}
		return nil
	})
}
