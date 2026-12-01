package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"sync"
	"time"

	"mook/database"
	"mook/version"
)

// 版本检查：向 GitHub Release 查询最新版本，与当前版本比较后告知前端。
//
// 只做「提示」，不做自动升级 —— Docker / Windows 安装包 / macOS 压缩包 / fnOS
// 四种部署形态的升级方式各不相同。
const (
	releaseAPIURL   = "https://api.github.com/repos/NikoYomi/mook/releases/latest"
	releasesPageURL = "https://github.com/NikoYomi/mook/releases"

	updateCacheTTL     = 6 * time.Hour    // 成功结果缓存时长
	updateFailCacheTTL = 30 * time.Minute // 失败结果缓存时长（避免网络不通时每次都卡超时）
	updateHTTPTimeout  = 8 * time.Second
	updateNotesMaxLen  = 6000

	// settings 表中的开关键；值为 "0" 表示关闭自动检查，其余（含未设置）视为开启
	settingUpdateCheck = "update_check"
)

// updateInfo 返回给前端的版本检查结果
type updateInfo struct {
	Current     string `json:"current"`
	Latest      string `json:"latest"`       // 最新 Release 版本号（未取得时为空）
	HasUpdate   bool   `json:"has_update"`   // 是否有新版本
	Notes       string `json:"notes"`        // Release 说明（Markdown）
	URL         string `json:"url"`          // Release 页面地址
	PublishedAt string `json:"published_at"` // 发布时间（RFC3339）
	CheckedAt   string `json:"checked_at"`   // 本次结果的检查时间（RFC3339）；从未检查为空
	Enabled     bool   `json:"enabled"`      // 是否开启自动检查
	Error       string `json:"error,omitempty"`
}

type releaseResult struct {
	latest      string
	notes       string
	url         string
	publishedAt string
	err         string
	checkedAt   time.Time
}

var updateCache struct {
	mu     sync.Mutex
	result *releaseResult
}

// fetchLatestRelease 请求 GitHub API 取最新 Release。
func fetchLatestRelease(ctx context.Context) (*releaseResult, error) {
	ctx, cancel := context.WithTimeout(ctx, updateHTTPTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, releaseAPIURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	// GitHub API 要求带 User-Agent；这里只带应用名与版本，不含任何实例信息
	req.Header.Set("User-Agent", "mook/"+version.Current())

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("无法连接 GitHub")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GitHub 返回 %d", resp.StatusCode)
	}
	var body struct {
		TagName     string `json:"tag_name"`
		Body        string `json:"body"`
		HTMLURL     string `json:"html_url"`
		PublishedAt string `json:"published_at"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(nil, resp.Body, 1<<20)).Decode(&body); err != nil {
		return nil, fmt.Errorf("解析 GitHub 响应失败")
	}
	latest := version.Normalize(body.TagName)
	if latest == "" {
		return nil, fmt.Errorf("GitHub 响应中没有版本号")
	}
	notes := body.Body
	if r := []rune(notes); len(r) > updateNotesMaxLen {
		notes = string(r[:updateNotesMaxLen]) + "\n\n…"
	}
	url := body.HTMLURL
	if url == "" {
		url = releasesPageURL
	}
	return &releaseResult{latest: latest, notes: notes, url: url, publishedAt: body.PublishedAt}, nil
}

// latestRelease 返回（可能来自缓存的）最新 Release 信息。force 为 true 时跳过缓存。
func latestRelease(ctx context.Context, force bool) *releaseResult {
	updateCache.mu.Lock()
	defer updateCache.mu.Unlock()

	if c := updateCache.result; c != nil && !force {
		ttl := updateCacheTTL
		if c.err != "" {
			ttl = updateFailCacheTTL
		}
		if time.Since(c.checkedAt) < ttl {
			return c
		}
	}

	res, err := fetchLatestRelease(ctx)
	if err != nil {
		log.Printf("[update] 检查新版本失败: %v", err)
		res = &releaseResult{err: err.Error()}
		// 失败时保留上一次成功取得的版本信息，只标记错误
		if prev := updateCache.result; prev != nil && prev.latest != "" {
			cp := *prev
			cp.err = err.Error()
			res = &cp
		}
	}
	res.checkedAt = time.Now()
	updateCache.result = res
	return res
}

func updateCheckEnabled(db *sql.DB) bool {
	v, _ := database.GetSetting(db, settingUpdateCheck)
	return v != "0"
}

// GET /api/version —— 当前版本号（无需登录：登录页也要显示）
func handleVersion() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"version": version.Current()})
	}
}

// GET /api/update —— 版本检查结果。
//
//	?force=1  用户手动点击「检查更新」：跳过缓存，且无视自动检查开关
//
// 自动检查关闭且非 force 时，不会向 GitHub 发起任何请求。
func handleUpdateCheck(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		force := r.URL.Query().Get("force") == "1"
		enabled := updateCheckEnabled(db)
		info := updateInfo{Current: version.Current(), Enabled: enabled, URL: releasesPageURL}
		if !enabled && !force {
			writeJSON(w, http.StatusOK, info)
			return
		}
		res := latestRelease(r.Context(), force)
		info.Latest = res.latest
		info.Notes = res.notes
		info.PublishedAt = res.publishedAt
		info.Error = res.err
		info.CheckedAt = res.checkedAt.UTC().Format(time.RFC3339)
		if res.url != "" {
			info.URL = res.url
		}
		info.HasUpdate = version.IsNewer(res.latest, info.Current)
		writeJSON(w, http.StatusOK, info)
	}
}

// POST /api/update/settings —— 开关自动检查更新。body: {"enabled":true}
func saveUpdateSettings(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Enabled bool `json:"enabled"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式错误")
			return
		}
		val := "1"
		if !in.Enabled {
			val = "0"
		}
		if err := database.SetSetting(db, settingUpdateCheck, val); err != nil {
			writeErr(w, http.StatusInternalServerError, "保存设置失败")
			return
		}
		log.Printf("[update] 自动检查更新: %v", in.Enabled)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "enabled": in.Enabled})
	}
}
