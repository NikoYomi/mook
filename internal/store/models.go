package store

import "time"

// User is the single admin account.
type User struct {
	ID           int64
	Username     string
	PasswordHash string
	CreatedAt    time.Time
}

// Server is a managed server configuration (credentials encrypted).
type Server struct {
	ID            int64  `json:"id"`
	Name          string `json:"name"`
	Host          string `json:"host"`
	Port          int    `json:"port"`
	Username      string `json:"username"`
	AuthType      string `json:"auth_type"`       // password | key
	PasswordEnc   string `json:"password_enc"`    // encrypted password
	PrivateKeyEnc string `json:"private_key_enc"` // encrypted private key
	// Plaintext credentials are only used for backup export/restore round trips.
	Password        string    `json:"password,omitempty"`
	PrivateKey      string    `json:"private_key,omitempty"`
	TagsRaw         string    `json:"tags_raw,omitempty"`
	Tags            []string  `json:"tags"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
	LastConnectedAt time.Time `json:"last_connected_at"`
	SortOrder       int       `json:"sort_order"`
}

// ServerAPI is the credential-free representation returned to the browser.
type ServerAPI struct {
	ID              int64     `json:"id"`
	Name            string    `json:"name"`
	Host            string    `json:"host"`
	Port            int       `json:"port"`
	Username        string    `json:"username"`
	AuthType        string    `json:"auth_type"`
	Tags            []string  `json:"tags"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
	LastConnectedAt string    `json:"last_connected_at"`
	SortOrder       int       `json:"sort_order"`
}

// CommonCommand is a saved command snippet. Scope is "all" (universal) or
// "hosts" (only ServerIDs; empty ServerIDs means unassigned).
type CommonCommand struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	Command    string  `json:"command"`
	Category   string  `json:"category,omitempty"`
	SortOrder  int     `json:"sort_order"`
	UsageCount int     `json:"usage_count"`
	Pinned     bool    `json:"pinned"`
	Scope      string  `json:"scope"`
	ServerIDs  []int64 `json:"server_ids"`
	HostOnly   bool    `json:"-"`
}

// APIKey is an external agent access key. Only the SHA-256 hash is stored.
type APIKey struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	Prefix     string    `json:"prefix"`
	Scopes     []string  `json:"scopes"`
	KeyHash    string    `json:"-"`
	CreatedAt  time.Time `json:"created_at"`
	LastUsedAt time.Time `json:"last_used_at"`
	ExpiresAt  time.Time `json:"expires_at"`
	Revoked    bool      `json:"revoked"`
}

// HasScope reports whether the key grants scope (or the "*" wildcard).
func (k *APIKey) HasScope(scope string) bool {
	for _, s := range k.Scopes {
		if s == scope || s == "*" {
			return true
		}
	}
	return false
}

// Valid reports whether the key is neither revoked nor expired.
func (k *APIKey) Valid() bool {
	if k.Revoked {
		return false
	}
	if !k.ExpiresAt.IsZero() && time.Now().After(k.ExpiresAt) {
		return false
	}
	return true
}
