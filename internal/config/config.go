// Package config loads runtime configuration from environment variables.
package config

import (
	"os"
	"path/filepath"
	"strings"
)

// Config holds all runtime settings. Environment variable names and defaults
// are kept identical to v0.4.6 for drop-in compatibility.
type Config struct {
	Port        string // MOOK_PORT, default 5866
	BasePath    string // MOOK_BASE_PATH, e.g. /app/mook; empty = root
	SocketPath  string // MOOK_SOCKET, extra Unix socket path; empty = disabled
	DataDir     string // MOOK_DATA, default ./data
	FrontendDir string // MOOK_DIST, default ./dist (optional override for embedded web)
	Username    string // MOOK_USERNAME, admin login name (default admin, env-only)
	Password    string // MOOK_PASSWORD, optional initial admin password
	Secret      string // MOOK_SECRET, optional credential encryption secret
	// TrustProxy makes the login rate limiter trust X-Forwarded-For.
	// Only enable behind a trusted reverse proxy.
	TrustProxy bool
	// SSHHostKey controls SSH host key verification: "tofu" (default, trust on
	// first use) or "off" (legacy InsecureIgnoreHostKey behaviour).
	SSHHostKey string
	// UpdateURL is the release endpoint queried by GET /api/version.
	UpdateURL string
}

// Load reads configuration from the environment.
func Load() *Config {
	dataDir := getenv("MOOK_DATA", "./data")
	if abs, err := filepath.Abs(dataDir); err == nil {
		dataDir = abs
	}
	return &Config{
		Port:        getenv("MOOK_PORT", "5866"),
		BasePath:    NormalizeBasePath(os.Getenv("MOOK_BASE_PATH")),
		SocketPath:  os.Getenv("MOOK_SOCKET"),
		DataDir:     dataDir,
		FrontendDir: getenv("MOOK_DIST", "./dist"),
		Username:    normalizeUsername(os.Getenv("MOOK_USERNAME")),
		Password:    os.Getenv("MOOK_PASSWORD"),
		Secret:      os.Getenv("MOOK_SECRET"),
		TrustProxy:  getenvBool("MOOK_TRUST_PROXY"),
		SSHHostKey:  normalizeSSHHostKey(os.Getenv("MOOK_SSH_HOSTKEY")),
		UpdateURL:   getenv("MOOK_UPDATE_URL", "https://api.github.com/repos/NikoYomi/mook/releases/latest"),
	}
}

// NormalizeBasePath normalizes the external path prefix: leading slash, no
// trailing slash. Empty or "/" means root deployment (returns "").
func NormalizeBasePath(p string) string {
	p = strings.TrimSpace(p)
	if p == "" || p == "/" {
		return ""
	}
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	return strings.TrimRight(p, "/")
}

// normalizeUsername trims MOOK_USERNAME and falls back to "admin" when empty.
func normalizeUsername(v string) string {
	v = strings.TrimSpace(v)
	if v == "" {
		return "admin"
	}
	return v
}

func normalizeSSHHostKey(v string) string {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "off", "0", "false", "no", "insecure":
		return "off"
	default:
		return "tofu"
	}
}

func getenv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func getenvBool(key string) bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(key))) {
	case "1", "true", "yes", "on":
		return true
	}
	return false
}
