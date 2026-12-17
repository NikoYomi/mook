// Package auth implements password hashing, cookie sessions, API keys and
// login rate limiting.
package auth

import "golang.org/x/crypto/bcrypt"

// MinPasswordLen is the minimum password length shared by admin password and
// backup passphrase. Enforced in four places: setup, change password, encrypted
// backup export, and MOOK_PASSWORD startup validation.
const MinPasswordLen = 8

// HashPassword hashes a password with bcrypt.
func HashPassword(pw string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
	return string(b), err
}

// CheckPassword compares a bcrypt hash with a plaintext password.
func CheckPassword(hash, pw string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(pw)) == nil
}
