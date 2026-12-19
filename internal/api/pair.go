package api

import (
	"crypto/rand"
	"encoding/json"
	"log"
	"math/big"
	"net/http"
	"strings"
	"time"

	"mook/internal/crypto"
	"mook/internal/version"
)

const (
	// 配对请求有效期：用户在 Mook 授权页确认的时间窗口。
	pairTTL = 5 * time.Minute
	// 已批准但插件尚未取走密钥时的保留时间。
	pairApprovedTTL = 10 * time.Minute
	// 待处理请求上限，避免匿名接口被刷爆内存。
	pairMaxPending    = 100
	pairClientNameMax = 64
)

const pairCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

type pairRequest struct {
	DeviceCode string
	UserCode   string
	ClientName string
	Scopes     []string
	Status     string // pending | approved | denied
	CreatedAt  time.Time
	ExpiresAt  time.Time
	ApprovedAt time.Time

	KeyID        int64
	KeyName      string
	KeyPrefix    string
	KeyPlain     string // 只在插件首次轮询取走时返回一次
	KeyExpiresAt string
	Delivered    bool
}

func newPairCode() (string, error) {
	var buf [8]byte
	for i := range buf {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(pairCodeAlphabet))))
		if err != nil {
			return "", err
		}
		buf[i] = pairCodeAlphabet[n.Int64()]
	}
	return string(buf[:4]) + "-" + string(buf[4:]), nil
}

func normalizePairCode(raw string) string {
	s := strings.ToUpper(strings.TrimSpace(raw))
	s = strings.NewReplacer("-", "", " ", "").Replace(s)
	if len(s) == 8 {
		return s[:4] + "-" + s[4:]
	}
	return strings.ToUpper(strings.TrimSpace(raw))
}

// prunePairsLocked removes stale pairing requests. Caller holds pairMu.
func (s *Server) prunePairsLocked(now time.Time) {
	for deviceCode, p := range s.pairs {
		drop := false
		switch p.Status {
		case "pending":
			drop = now.After(p.ExpiresAt.Add(time.Hour))
		case "denied":
			drop = now.After(p.ExpiresAt.Add(10 * time.Minute))
		case "approved":
			drop = p.Delivered || now.After(p.ApprovedAt.Add(pairApprovedTTL))
		default:
			drop = true
		}
		if drop {
			delete(s.pairs, deviceCode)
			delete(s.pairCodes, p.UserCode)
		}
	}
}

// GET /api/agent/info — 公开的轻量发现接口，供插件自动识别 Mook 地址。
func (s *Server) handleAgentInfo(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"app":                    "mook",
		"version":                version.Version,
		"pairing":                true,
		"pair_ttl_sec":           int(pairTTL.Seconds()),
		"pair_poll_interval_sec": 2,
	})
}

// POST /api/agent/pair/start — 插件发起接入请求（无需登录，但需要管理员在 Mook 网页端批准）。
func (s *Server) handlePairStart(w http.ResponseWriter, r *http.Request) {
	var in struct {
		ClientName string   `json:"client_name"`
		Scopes     []string `json:"scopes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	name := strings.TrimSpace(in.ClientName)
	if name == "" {
		name = "Agent"
	}
	if len(name) > pairClientNameMax {
		name = name[:pairClientNameMax]
	}
	scopes := make([]string, 0, len(in.Scopes))
	seen := map[string]bool{}
	for _, sc := range in.Scopes {
		sc = strings.TrimSpace(sc)
		if sc == "" || seen[sc] {
			continue
		}
		if !validScope(sc) {
			writeErr(w, http.StatusBadRequest, "无效的权限："+sc)
			return
		}
		seen[sc] = true
		scopes = append(scopes, sc)
	}
	if len(scopes) == 0 {
		scopes = []string{"servers:read", "commands:read"}
	}
	deviceCode, err := crypto.RandomHex(24)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "生成配对码失败")
		return
	}
	userCode, err := newPairCode()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "生成配对码失败")
		return
	}
	now := time.Now()
	s.pairMu.Lock()
	if s.pairs == nil {
		s.pairs = map[string]*pairRequest{}
		s.pairCodes = map[string]string{}
	}
	s.prunePairsLocked(now)
	if len(s.pairs) >= pairMaxPending {
		s.pairMu.Unlock()
		writeErr(w, http.StatusTooManyRequests, "配对请求过多，请稍后重试")
		return
	}
	req := &pairRequest{
		DeviceCode: deviceCode,
		UserCode:   userCode,
		ClientName: name,
		Scopes:     scopes,
		Status:     "pending",
		CreatedAt:  now,
		ExpiresAt:  now.Add(pairTTL),
	}
	s.pairs[deviceCode] = req
	s.pairCodes[userCode] = deviceCode
	s.pairMu.Unlock()
	log.Printf("[pair] 收到接入请求：%s（%d 项权限）", name, len(scopes))
	writeJSON(w, http.StatusOK, map[string]any{
		"device_code": deviceCode,
		"user_code":   userCode,
		"verify_path": "/pair?code=" + userCode,
		"expires_in":  int(pairTTL.Seconds()),
		"interval":    2,
	})
}

// POST /api/agent/pair/status — 插件轮询配对结果；批准后密钥只返回一次。
func (s *Server) handlePairStatus(w http.ResponseWriter, r *http.Request) {
	var in struct {
		DeviceCode string `json:"device_code"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	deviceCode := strings.TrimSpace(in.DeviceCode)
	if deviceCode == "" {
		writeErr(w, http.StatusBadRequest, "缺少 device_code")
		return
	}
	now := time.Now()
	s.pairMu.Lock()
	defer s.pairMu.Unlock()
	req, ok := s.pairs[deviceCode]
	if !ok {
		writeJSON(w, http.StatusOK, map[string]any{"status": "invalid"})
		return
	}
	switch req.Status {
	case "pending":
		if now.After(req.ExpiresAt) {
			writeJSON(w, http.StatusOK, map[string]any{"status": "expired"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"status": "pending"})
	case "denied":
		writeJSON(w, http.StatusOK, map[string]any{"status": "denied"})
	case "approved":
		if req.Delivered || req.KeyPlain == "" {
			writeJSON(w, http.StatusOK, map[string]any{"status": "delivered"})
			return
		}
		plain := req.KeyPlain
		req.KeyPlain = ""
		req.Delivered = true
		resp := map[string]any{
			"status":  "approved",
			"api_key": plain,
			"key": map[string]any{
				"id":         req.KeyID,
				"name":       req.KeyName,
				"prefix":     req.KeyPrefix,
				"scopes":     req.Scopes,
				"expires_at": req.KeyExpiresAt,
			},
		}
		delete(s.pairs, deviceCode)
		delete(s.pairCodes, req.UserCode)
		writeJSON(w, http.StatusOK, resp)
	default:
		writeJSON(w, http.StatusOK, map[string]any{"status": "invalid"})
	}
}

// GET /api/pair/{code} — 授权页读取配对请求详情（需要管理员登录）。
func (s *Server) handlePairGet(w http.ResponseWriter, r *http.Request) {
	code := normalizePairCode(r.PathValue("code"))
	now := time.Now()
	s.pairMu.Lock()
	var req *pairRequest
	if deviceCode, ok := s.pairCodes[code]; ok {
		req = s.pairs[deviceCode]
	}
	if req == nil {
		s.pairMu.Unlock()
		writeErr(w, http.StatusNotFound, "配对请求不存在或已过期")
		return
	}
	if req.Status == "pending" && now.After(req.ExpiresAt) {
		s.pairMu.Unlock()
		writeErr(w, http.StatusNotFound, "配对请求已过期，请在插件中重新发起")
		return
	}
	resp := map[string]any{
		"client_name": req.ClientName,
		"scopes":      req.Scopes,
		"status":      req.Status,
		"expires_at":  req.ExpiresAt.Format(time.RFC3339),
		"expires_in":  int(time.Until(req.ExpiresAt).Seconds()),
	}
	s.pairMu.Unlock()
	writeJSON(w, http.StatusOK, resp)
}

// POST /api/pair/{code}/approve — 管理员批准接入：按所选权限与有效期创建访问密钥。
func (s *Server) handlePairApprove(w http.ResponseWriter, r *http.Request) {
	code := normalizePairCode(r.PathValue("code"))
	var in struct {
		Name          string   `json:"name"`
		Scopes        []string `json:"scopes"`
		ExpiresInDays int      `json:"expires_in_days"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	now := time.Now()
	s.pairMu.Lock()
	var req *pairRequest
	if deviceCode, ok := s.pairCodes[code]; ok {
		req = s.pairs[deviceCode]
	}
	if req == nil {
		s.pairMu.Unlock()
		writeErr(w, http.StatusNotFound, "配对请求不存在或已过期")
		return
	}
	if req.Status != "pending" || now.After(req.ExpiresAt) {
		s.pairMu.Unlock()
		writeErr(w, http.StatusConflict, "配对请求已处理或已过期")
		return
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		name = req.ClientName
	}
	if len(name) > 64 {
		name = name[:64]
	}
	rawScopes := in.Scopes
	if len(rawScopes) == 0 {
		rawScopes = req.Scopes
	}
	scopes := make([]string, 0, len(rawScopes))
	seen := map[string]bool{}
	for _, sc := range rawScopes {
		sc = strings.TrimSpace(sc)
		if sc == "" || seen[sc] {
			continue
		}
		if !validScope(sc) {
			s.pairMu.Unlock()
			writeErr(w, http.StatusBadRequest, "无效的权限："+sc)
			return
		}
		seen[sc] = true
		scopes = append(scopes, sc)
	}
	if len(scopes) == 0 {
		s.pairMu.Unlock()
		writeErr(w, http.StatusBadRequest, "请至少选择一项权限")
		return
	}
	days := in.ExpiresInDays
	if days < 0 {
		days = 0
	}
	if days > 3650 {
		days = 3650
	}
	var expiresAt time.Time
	if days > 0 {
		expiresAt = time.Now().AddDate(0, 0, days)
	}
	key, plaintext, err := s.st.CreateAPIKey(r.Context(), name, scopes, expiresAt)
	if err != nil {
		s.pairMu.Unlock()
		writeErr(w, http.StatusInternalServerError, "创建密钥失败："+err.Error())
		return
	}
	expiresStr := ""
	if !expiresAt.IsZero() {
		expiresStr = expiresAt.Format(time.RFC3339)
	}
	req.Status = "approved"
	req.ApprovedAt = now
	req.Scopes = scopes
	req.KeyID = key.ID
	req.KeyName = key.Name
	req.KeyPrefix = key.Prefix
	req.KeyPlain = plaintext
	req.KeyExpiresAt = expiresStr
	s.pairMu.Unlock()
	log.Printf("[pair] 已批准接入：%s（密钥 #%d，%d 项权限，%d 天有效）", name, key.ID, len(scopes), days)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true,
		"key": map[string]any{
			"id":         key.ID,
			"name":       key.Name,
			"prefix":     key.Prefix,
			"scopes":     scopes,
			"created_at": key.CreatedAt,
			"expires_at": expiresStr,
			"revoked":    false,
		},
	})
}

// POST /api/pair/{code}/deny — 管理员拒绝接入请求。
func (s *Server) handlePairDeny(w http.ResponseWriter, r *http.Request) {
	code := normalizePairCode(r.PathValue("code"))
	now := time.Now()
	s.pairMu.Lock()
	var req *pairRequest
	if deviceCode, ok := s.pairCodes[code]; ok {
		req = s.pairs[deviceCode]
	}
	if req == nil {
		s.pairMu.Unlock()
		writeErr(w, http.StatusNotFound, "配对请求不存在或已过期")
		return
	}
	if req.Status == "pending" && now.After(req.ExpiresAt) {
		s.pairMu.Unlock()
		writeErr(w, http.StatusNotFound, "配对请求已过期")
		return
	}
	if req.Status == "pending" {
		req.Status = "denied"
	}
	s.pairMu.Unlock()
	log.Printf("[pair] 已拒绝接入请求：%s", req.ClientName)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
