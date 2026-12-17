package auth

import (
	"context"
	"net/http"
	"strings"
	"time"

	"mook/internal/crypto"
	"mook/internal/store"
)

const (
	// CookieName is the session cookie name.
	CookieName = "mook_session"
	// SessionTTL is the session lifetime (6 hours).
	SessionTTL = 6 * time.Hour
)

type ctxKey struct{}

// isSecureRequest reports whether the request arrived over HTTPS (directly or
// via a reverse proxy declaring X-Forwarded-Proto: https).
func isSecureRequest(r *http.Request) bool {
	if r.TLS != nil {
		return true
	}
	return strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")), "https")
}

// CreateSession creates a session and sets the session cookie.
func CreateSession(ctx context.Context, st *store.Store, w http.ResponseWriter, r *http.Request, userID int64) error {
	token, err := crypto.RandomHex(32)
	if err != nil {
		return err
	}
	if err := st.CreateSession(ctx, token, userID, SessionTTL); err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   isSecureRequest(r),
		SameSite: http.SameSiteLaxMode,
		MaxAge:   int(SessionTTL.Seconds()),
	})
	return nil
}

// DestroySession deletes the current session and clears the cookie.
func DestroySession(ctx context.Context, st *store.Store, w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(CookieName); err == nil {
		_ = st.DeleteSession(ctx, c.Value)
	}
	ClearSessionCookie(w, r)
}

// ClearSessionCookie asks the browser to drop the session cookie.
func ClearSessionCookie(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name: CookieName, Value: "", Path: "/", HttpOnly: true,
		Secure: isSecureRequest(r), MaxAge: -1,
	})
}

// CurrentUser returns the authenticated user from the request context.
func CurrentUser(r *http.Request) *store.User {
	u, _ := r.Context().Value(ctxKey{}).(*store.User)
	return u
}

// RequireAuth is the cookie-session authentication middleware.
func RequireAuth(st *store.Store) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			c, err := r.Cookie(CookieName)
			if err != nil {
				writeUnauthorized(w)
				return
			}
			u, err := st.GetUserByToken(r.Context(), c.Value)
			if err != nil {
				writeUnauthorized(w)
				return
			}
			ctx := context.WithValue(r.Context(), ctxKey{}, u)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func writeUnauthorized(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusUnauthorized)
	_, _ = w.Write([]byte(`{"error":"请先登录"}`))
}
