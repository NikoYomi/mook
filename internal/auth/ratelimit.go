package auth

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Rate limit parameters (identical to v0.4.6).
const (
	maxLoginFails = 5
	lockoutDur    = 15 * time.Minute
	sweepInterval = 1 * time.Minute
)

type loginBucket struct {
	fails int
	until time.Time
	last  time.Time
}

// Limiter is a per-IP login failure limiter kept in memory.
type Limiter struct {
	mu         sync.Mutex
	fails      map[string]*loginBucket
	lastSweep  time.Time
	maxFails   int
	lockoutDur time.Duration
	sweepEvery time.Duration
}

// NewLimiter creates a login limiter with the standard policy (5 fails / 15 min).
func NewLimiter() *Limiter {
	return &Limiter{
		fails:      map[string]*loginBucket{},
		maxFails:   maxLoginFails,
		lockoutDur: lockoutDur,
		sweepEvery: sweepInterval,
	}
}

// Allow reports whether a login attempt from ip is allowed.
func (l *Limiter) Allow(ip string) bool {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	l.sweepLocked(now)

	b, ok := l.fails[ip]
	if !ok {
		return true
	}
	// until is only meaningful when non-zero; comparing zero time with After
	// would always be true and reset counters before they reach the threshold.
	if !b.until.IsZero() {
		if now.Before(b.until) {
			return false
		}
		delete(l.fails, ip)
		return true
	}
	return b.fails < l.maxFails
}

// NoteFail records a failed login attempt for ip.
func (l *Limiter) NoteFail(ip string) {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	l.sweepLocked(now)

	b, ok := l.fails[ip]
	if !ok {
		b = &loginBucket{}
		l.fails[ip] = b
	}
	b.fails++
	b.last = now
	if b.fails >= l.maxFails {
		b.until = now.Add(l.lockoutDur)
	}
}

// NoteOK clears the failure bucket after a successful login.
func (l *Limiter) NoteOK(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.fails, ip)
}

// sweepLocked reclaims idle buckets. Caller must hold l.mu.
func (l *Limiter) sweepLocked(now time.Time) {
	if !l.lastSweep.IsZero() && now.Sub(l.lastSweep) < l.sweepEvery {
		return
	}
	l.lastSweep = now
	for ip, b := range l.fails {
		if now.Sub(b.last) > l.lockoutDur {
			delete(l.fails, ip)
		}
	}
}

// ClientIP resolves the client address. X-Forwarded-For is only honoured when
// trustProxy is enabled (it is trivially spoofable otherwise).
func ClientIP(r *http.Request, trustProxy bool) string {
	if trustProxy {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			if first := strings.TrimSpace(strings.Split(xff, ",")[0]); first != "" {
				return first
			}
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
