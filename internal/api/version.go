package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"mook/internal/version"
)

const (
	versionCacheTTL      = 30 * time.Minute
	versionErrorCacheTTL = time.Minute
	defaultUpdateURL     = "https://api.github.com/repos/NikoYomi/mook/releases/latest"
)

type versionCheck struct {
	Current      string `json:"current"`
	Latest       string `json:"latest"`
	HasUpdate    bool   `json:"has_update"`
	ReleaseURL   string `json:"release_url,omitempty"`
	PublishedAt  string `json:"published_at,omitempty"`
	ReleaseNotes string `json:"release_notes,omitempty"`
	CheckedAt    int64  `json:"checked_at"`
	Error        string `json:"error,omitempty"`
}

// compareVersions compares dotted numeric versions (x.y.z); returns >0 when a > b.
func compareVersions(a, b string) int {
	pa, pb := parseVersionParts(a), parseVersionParts(b)
	n := len(pa)
	if len(pb) > n {
		n = len(pb)
	}
	for i := 0; i < n; i++ {
		var x, y int
		if i < len(pa) {
			x = pa[i]
		}
		if i < len(pb) {
			y = pb[i]
		}
		if x > y {
			return 1
		}
		if x < y {
			return -1
		}
	}
	return 0
}

func parseVersionParts(v string) []int {
	v = strings.TrimPrefix(strings.TrimSpace(v), "v")
	if i := strings.IndexAny(v, "-+ "); i >= 0 {
		v = v[:i]
	}
	parts := strings.Split(v, ".")
	out := make([]int, 0, len(parts))
	for _, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil {
			break
		}
		out = append(out, n)
	}
	return out
}

// GET /api/version — checks GitHub for the latest release (cached in memory).
func (s *Server) handleVersionCheck(w http.ResponseWriter, r *http.Request) {
	s.versionMu.Lock()
	defer s.versionMu.Unlock()
	now := time.Now()
	force := r.URL.Query().Get("force") == "1"
	if !force && s.versionCache != nil {
		ttl := versionCacheTTL
		if s.versionCache.Error != "" {
			ttl = versionErrorCacheTTL
		}
		if now.Sub(s.versionCheckedAt) < ttl {
			writeJSON(w, http.StatusOK, s.versionCache)
			return
		}
	}
	info := &versionCheck{Current: version.Version, CheckedAt: now.Unix()}
	url := s.cfg.UpdateURL
	if url == "" {
		url = defaultUpdateURL
	}
	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err == nil {
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("User-Agent", "mook/"+version.Version)
		var resp *http.Response
		resp, err = (&http.Client{Timeout: 6 * time.Second}).Do(req)
		if err == nil {
			func() {
				defer resp.Body.Close()
				if resp.StatusCode != http.StatusOK {
					err = fmt.Errorf("GitHub API 返回 %d", resp.StatusCode)
					return
				}
				var rel struct {
					TagName     string `json:"tag_name"`
					HTMLURL     string `json:"html_url"`
					PublishedAt string `json:"published_at"`
					Body        string `json:"body"`
				}
				if derr := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&rel); derr != nil {
					err = derr
					return
				}
				latest := strings.TrimPrefix(strings.TrimSpace(rel.TagName), "v")
				if latest == "" {
					err = errors.New("未找到最新版本标签")
					return
				}
				info.Latest = latest
				info.ReleaseURL = rel.HTMLURL
				info.PublishedAt = rel.PublishedAt
				info.HasUpdate = compareVersions(latest, version.Version) > 0
				// 更新说明（GitHub Release 正文）；过长时截断，避免响应过大
				notes := strings.TrimSpace(rel.Body)
				if r := []rune(notes); len(r) > 6000 {
					notes = string(r[:6000]) + "…"
				}
				info.ReleaseNotes = notes
			}()
		}
	}
	if err != nil {
		info.Error = "检查更新失败：" + err.Error()
	}
	s.versionCache = info
	s.versionCheckedAt = now
	writeJSON(w, http.StatusOK, info)
}
