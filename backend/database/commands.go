package database

import (
	"database/sql"
	"errors"
	"sort"
	"strconv"
	"time"
)

// 常用命令的适用范围
const (
	ScopeGlobal = "global" // 通用：所有主机可见
	ScopeHosts  = "hosts"  // 指定主机：只在 ServerIDs 里的主机上可见
)

// CommonCommand 常用命令
type CommonCommand struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Command    string `json:"command"`
	Category   string `json:"category,omitempty"`
	SortOrder  int    `json:"sort_order"`
	UsageCount int    `json:"usage_count"` // 使用次数（排序用）
	Pinned     bool   `json:"pinned"`      // 用户手动置顶
	// Scope 适用范围：global（通用）| hosts（指定主机）。
	// 单独存一列而不是用「ServerIDs 为空」表示通用 —— 否则主机被删光后，
	// 原本只属于那几台主机的命令会悄悄变成全局可见。
	Scope     string  `json:"scope"`
	ServerIDs []int64 `json:"server_ids"` // Scope 为 hosts 时关联的主机；global 时恒为空
}

// normalizeScope 归一化适用范围。
// 兼容不带 scope 的旧数据 / 旧备份：未指定 scope 时，带了主机就视为 hosts，否则 global。
func normalizeScope(c *CommonCommand) {
	switch {
	case c.Scope == ScopeHosts:
	case c.Scope == "" && len(c.ServerIDs) > 0:
		c.Scope = ScopeHosts
	default:
		c.Scope = ScopeGlobal
	}
	if c.Scope == ScopeGlobal {
		c.ServerIDs = nil
	}
	c.ServerIDs = uniqueIDs(c.ServerIDs)
}

func uniqueIDs(ids []int64) []int64 {
	out := make([]int64, 0, len(ids))
	seen := make(map[int64]bool, len(ids))
	for _, id := range ids {
		if id <= 0 || seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, id)
	}
	sort.Slice(out, func(i, j int) bool { return out[i] < out[j] })
	return out
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func scopeFromHostOnly(hostOnly int) string {
	if hostOnly != 0 {
		return ScopeHosts
	}
	return ScopeGlobal
}

// execer 让同一段写入逻辑既能跑在事务里，也能直接跑在 *sql.DB 上
type execer interface {
	Exec(query string, args ...any) (sql.Result, error)
}

// setCommandServers 重写一条命令关联的主机。不存在的主机 id 会被静默丢弃。
func setCommandServers(x execer, commandID string, serverIDs []int64) error {
	if _, err := x.Exec(`DELETE FROM common_command_servers WHERE command_id = ?`, commandID); err != nil {
		return err
	}
	for _, sid := range serverIDs {
		if _, err := x.Exec(
			`INSERT OR IGNORE INTO common_command_servers (command_id, server_id)
			 SELECT ?, id FROM servers WHERE id = ?`,
			commandID, sid,
		); err != nil {
			return err
		}
	}
	return nil
}

// loadCommandServers 读取全部「命令 → 主机」关联
func loadCommandServers(db *sql.DB) (map[string][]int64, error) {
	rows, err := db.Query(`SELECT command_id, server_id FROM common_command_servers ORDER BY server_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string][]int64{}
	for rows.Next() {
		var cid string
		var sid int64
		if err := rows.Scan(&cid, &sid); err != nil {
			return nil, err
		}
		out[cid] = append(out[cid], sid)
	}
	return out, rows.Err()
}

// ListCommonCommands 列出全部常用命令（置顶优先，其次按使用次数，再次按添加顺序）
func ListCommonCommands(db *sql.DB) ([]CommonCommand, error) {
	rows, err := db.Query(
		`SELECT id, name, command, category, sort_order, usage_count, pinned, host_only
		 FROM common_commands ORDER BY pinned DESC, usage_count DESC, sort_order, id`,
	)
	if err != nil {
		return nil, err
	}
	var out []CommonCommand
	for rows.Next() {
		var c CommonCommand
		var pinned, hostOnly int
		if err := rows.Scan(&c.ID, &c.Name, &c.Command, &c.Category, &c.SortOrder, &c.UsageCount, &pinned, &hostOnly); err != nil {
			rows.Close()
			return nil, err
		}
		c.Pinned = pinned != 0
		c.Scope = scopeFromHostOnly(hostOnly)
		out = append(out, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	links, err := loadCommandServers(db)
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i].ServerIDs = []int64{}
		if out[i].Scope == ScopeHosts && links[out[i].ID] != nil {
			out[i].ServerIDs = links[out[i].ID]
		}
	}
	return out, nil
}

// ReplaceCommonCommands 全量替换常用命令（用于首次写入默认命令与还原备份）
func ReplaceCommonCommands(db *sql.DB, items []CommonCommand) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`DELETE FROM common_commands`); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM common_command_servers`); err != nil {
		return err
	}
	for i, c := range items {
		if c.ID == "" || c.Name == "" || c.Command == "" {
			continue
		}
		normalizeScope(&c)
		if _, err := tx.Exec(
			`INSERT INTO common_commands (id, name, command, category, sort_order, usage_count, pinned, host_only, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			c.ID, c.Name, c.Command, c.Category, i, c.UsageCount, boolInt(c.Pinned), boolInt(c.Scope == ScopeHosts), nowStr(),
		); err != nil {
			return err
		}
		if err := setCommandServers(tx, c.ID, c.ServerIDs); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// IncrementCommonCommandUsage 使用次数 +1（用于自动按使用次数排序）
func IncrementCommonCommandUsage(db *sql.DB, id string) error {
	_, err := db.Exec(`UPDATE common_commands SET usage_count = usage_count + 1 WHERE id = ?`, id)
	return err
}

// GetCommonCommand 按 id 取单条常用命令
func GetCommonCommand(db *sql.DB, id string) (*CommonCommand, error) {
	row := db.QueryRow(
		`SELECT id, name, command, category, sort_order, usage_count, pinned, host_only
		 FROM common_commands WHERE id = ?`, id,
	)
	var c CommonCommand
	var pinned, hostOnly int
	if err := row.Scan(&c.ID, &c.Name, &c.Command, &c.Category, &c.SortOrder, &c.UsageCount, &pinned, &hostOnly); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	c.Pinned = pinned != 0
	c.Scope = scopeFromHostOnly(hostOnly)
	c.ServerIDs = []int64{}
	if c.Scope == ScopeHosts {
		rows, err := db.Query(`SELECT server_id FROM common_command_servers WHERE command_id = ? ORDER BY server_id`, id)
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
	return &c, nil
}

// AddCommonCommand 新增单条常用命令。
//
// 与 ReplaceCommonCommands 的全量替换语义不同，这里只动一条记录，
// 因此不会影响其他命令。id 为空时自动生成。
func AddCommonCommand(db *sql.DB, c *CommonCommand) (*CommonCommand, error) {
	if c.ID == "" {
		c.ID = "cmd-" + strconv.FormatInt(time.Now().UnixNano(), 10)
	}
	if c.Name == "" || c.Command == "" {
		return nil, errors.New("命令名称与内容不能为空")
	}
	normalizeScope(c)
	tx, err := db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	// 新命令排到末尾
	var maxOrder sql.NullInt64
	_ = tx.QueryRow(`SELECT MAX(sort_order) FROM common_commands`).Scan(&maxOrder)
	order := 0
	if maxOrder.Valid {
		order = int(maxOrder.Int64) + 1
	}
	if _, err := tx.Exec(
		`INSERT INTO common_commands (id, name, command, category, sort_order, usage_count, pinned, host_only, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		c.ID, c.Name, c.Command, c.Category, order, c.UsageCount, boolInt(c.Pinned), boolInt(c.Scope == ScopeHosts), nowStr(),
	); err != nil {
		return nil, err
	}
	if err := setCommandServers(tx, c.ID, c.ServerIDs); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetCommonCommand(db, c.ID)
}

// SaveCommonCommand 整条覆盖一条常用命令（网页端编辑用）：
// 名称 / 命令 / 分类 / 置顶 / 适用范围全部以传入值为准，使用次数与排序保持不变。
func SaveCommonCommand(db *sql.DB, id string, c *CommonCommand) (*CommonCommand, error) {
	if c.Name == "" || c.Command == "" {
		return nil, errors.New("命令名称与内容不能为空")
	}
	normalizeScope(c)
	tx, err := db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	res, err := tx.Exec(
		`UPDATE common_commands SET name = ?, command = ?, category = ?, pinned = ?, host_only = ? WHERE id = ?`,
		c.Name, c.Command, c.Category, boolInt(c.Pinned), boolInt(c.Scope == ScopeHosts), id,
	)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	if err := setCommandServers(tx, id, c.ServerIDs); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetCommonCommand(db, id)
}

// UpdateCommonCommand 更新单条常用命令（外部 agent 用：仅覆盖传入的非空字段，其余保持原值）。
// 不涉及适用范围 —— 需要改范围时另调 SetCommonCommandScope。
func UpdateCommonCommand(db *sql.DB, id string, patch *CommonCommand) (*CommonCommand, error) {
	current, err := GetCommonCommand(db, id)
	if err != nil {
		return nil, err
	}
	if patch.Name != "" {
		current.Name = patch.Name
	}
	if patch.Command != "" {
		current.Command = patch.Command
	}
	if patch.Category != "" {
		current.Category = patch.Category
	}
	if _, err := db.Exec(
		`UPDATE common_commands SET name = ?, command = ?, category = ?, pinned = ? WHERE id = ?`,
		current.Name, current.Command, current.Category, boolInt(patch.Pinned), id,
	); err != nil {
		return nil, err
	}
	current.Pinned = patch.Pinned
	return current, nil
}

// SetCommonCommandScope 只修改一条命令的适用范围与关联主机
func SetCommonCommandScope(db *sql.DB, id, scope string, serverIDs []int64) (*CommonCommand, error) {
	c := &CommonCommand{Scope: scope, ServerIDs: serverIDs}
	normalizeScope(c)
	tx, err := db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	res, err := tx.Exec(`UPDATE common_commands SET host_only = ? WHERE id = ?`, boolInt(c.Scope == ScopeHosts), id)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	if err := setCommandServers(tx, id, c.ServerIDs); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetCommonCommand(db, id)
}

// DeleteCommonCommand 删除单条常用命令
func DeleteCommonCommand(db *sql.DB, id string) error {
	res, err := db.Exec(`DELETE FROM common_commands WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_, err = db.Exec(`DELETE FROM common_command_servers WHERE command_id = ?`, id)
	return err
}
