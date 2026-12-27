// Package auth implements password hashing, cookie sessions, API keys and
// login rate limiting.
package auth

import "golang.org/x/crypto/bcrypt"

// MinPasswordLen is the minimum password length shared by admin password and
// backup passphrase. Enforced in four places: change password, encrypted
// backup export, MOOK_PASSWORD startup validation and legacy setup.
const MinPasswordLen = 8

// DefaultPassword is the initial admin password used when the database has no
// user yet and MOOK_PASSWORD is not set. Callers should change it after first
// login.
const DefaultPassword = "admin123456"

// HashPassword hashes a password with bcrypt.
func HashPassword(pw string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
	return string(b), err
}

// CheckPassword compares a bcrypt hash with a plaintext password.
func CheckPassword(hash, pw string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(pw)) == nil
}
