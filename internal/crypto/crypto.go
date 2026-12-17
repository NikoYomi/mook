// Package crypto implements the credential encryption primitives.
// The wire/at-rest formats are byte-for-byte compatible with v0.4.6.
package crypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"io"
	"os"

	"golang.org/x/crypto/pbkdf2"
)

// RandomHex returns n random bytes encoded as lowercase hex.
func RandomHex(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

// DeriveKey derives a 32-byte AES key from an arbitrary secret string.
func DeriveKey(secret string) []byte {
	sum := sha256.Sum256([]byte(secret))
	return sum[:]
}

// Encrypt encrypts plaintext with AES-256-GCM and returns base64(nonce||ct).
// Empty plaintext returns "" (same as v0.4.6).
func Encrypt(secret, plaintext string) (string, error) {
	if plaintext == "" {
		return "", nil
	}
	block, err := aes.NewCipher(DeriveKey(secret))
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	ct := gcm.Seal(nonce, nonce, []byte(plaintext), nil)
	return base64.StdEncoding.EncodeToString(ct), nil
}

// Decrypt reverses Encrypt.
func Decrypt(secret, encoded string) (string, error) {
	if encoded == "" {
		return "", nil
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(DeriveKey(secret))
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(data) < gcm.NonceSize() {
		return "", errors.New("密文长度不足")
	}
	nonce, ct := data[:gcm.NonceSize()], data[gcm.NonceSize():]
	pt, err := gcm.Open(nil, nonce, ct, nil)
	if err != nil {
		return "", err
	}
	return string(pt), nil
}

// EnsureSecret returns the encryption secret: environment variable first,
// otherwise reads/creates secret.key in the data directory.
func EnsureSecret(keyFile, envSecret string) (string, error) {
	if envSecret != "" {
		return envSecret, nil
	}
	if data, err := os.ReadFile(keyFile); err == nil {
		return string(data), nil
	}
	secret, err := RandomHex(32)
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(keyFile, []byte(secret), 0o600); err != nil {
		return "", err
	}
	return secret, nil
}

func derivePasswordKey(password string, salt []byte) []byte {
	return pbkdf2.Key([]byte(password), salt, 210000, 32, sha256.New)
}

// EncryptWithPassword encrypts plaintext with a user password:
// PBKDF2-SHA256 (210000) + AES-256-GCM, returning base64(salt(16)||nonce||ct).
func EncryptWithPassword(password, plaintext string) (string, error) {
	salt := make([]byte, 16)
	if _, err := io.ReadFull(rand.Reader, salt); err != nil {
		return "", err
	}
	block, err := aes.NewCipher(derivePasswordKey(password, salt))
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	ct := gcm.Seal(nonce, nonce, []byte(plaintext), nil)
	blob := make([]byte, 0, len(salt)+len(ct))
	blob = append(blob, salt...)
	blob = append(blob, ct...)
	return base64.StdEncoding.EncodeToString(blob), nil
}

// DecryptWithPassword reverses EncryptWithPassword.
func DecryptWithPassword(password, encoded string) (string, error) {
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return "", err
	}
	const saltLen = 16
	if len(data) < saltLen {
		return "", errors.New("密文长度不足")
	}
	salt := data[:saltLen]
	block, err := aes.NewCipher(derivePasswordKey(password, salt))
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	body := data[saltLen:]
	if len(body) < gcm.NonceSize() {
		return "", errors.New("密文长度不足")
	}
	nonce, ct := body[:gcm.NonceSize()], body[gcm.NonceSize():]
	pt, err := gcm.Open(nil, nonce, ct, nil)
	if err != nil {
		return "", err
	}
	return string(pt), nil
}
