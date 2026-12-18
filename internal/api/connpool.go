package api

import (
	"context"
	"sync"
	"time"

	xssh "golang.org/x/crypto/ssh"
)

const (
	poolIdleTTL     = 10 * time.Minute
	poolCleanEvery  = 30 * time.Second
	poolPingIdle    = 45 * time.Second
	poolPingTimeout = 5 * time.Second
)

type pooledConn struct {
	client *xssh.Client
	last   time.Time
	// refs counts in-flight users (stats poller, SFTP operations). Idle
	// cleanup and keepalive only touch connections with refs == 0.
	refs int
}

// ConnPool reuses SSH connections (stats poller, SFTP file operations), keyed
// by server ID, so file browsing does not open a fresh TCP/SSH handshake for
// every request.
type ConnPool struct {
	mu      sync.Mutex
	clients map[int64]*pooledConn
}

// NewConnPool creates an empty pool.
func NewConnPool() *ConnPool {
	return &ConnPool{clients: map[int64]*pooledConn{}}
}

// Acquire returns the pooled connection for id with one reference pinned until
// Release is called. It returns nil when no connection is pooled.
func (p *ConnPool) Acquire(id int64) *xssh.Client {
	p.mu.Lock()
	defer p.mu.Unlock()
	pc, ok := p.clients[id]
	if !ok || pc.client == nil {
		return nil
	}
	pc.refs++
	pc.last = time.Now()
	return pc.client
}

// Release unpins a connection previously returned by Acquire or Put.
func (p *ConnPool) Release(id int64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if pc, ok := p.clients[id]; ok {
		if pc.refs > 0 {
			pc.refs--
		}
		pc.last = time.Now()
	}
}

// Put stores c in the pool and returns the pooled connection with one
// reference pinned for the caller. If another connection is already pooled, c
// is closed and the existing connection is returned instead (fixes the v0.4.6
// leak).
func (p *ConnPool) Put(id int64, c *xssh.Client) *xssh.Client {
	if c == nil {
		return nil
	}
	var stale *xssh.Client
	p.mu.Lock()
	if pc, ok := p.clients[id]; ok && pc.client != nil {
		pc.refs++
		pc.last = time.Now()
		stale = c
		c = pc.client
	} else {
		p.clients[id] = &pooledConn{client: c, last: time.Now(), refs: 1}
	}
	p.mu.Unlock()
	if stale != nil {
		_ = stale.Close()
	}
	return c
}

// Drop removes and closes the connection for id.
func (p *ConnPool) Drop(id int64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if pc, ok := p.clients[id]; ok && pc.client != nil {
		_ = pc.client.Close()
		delete(p.clients, id)
	}
}

// Invalidate closes and removes the pooled connection for id.
func (p *ConnPool) Invalidate(id int64) { p.Drop(id) }

// InvalidateAll closes every pooled connection.
func (p *ConnPool) InvalidateAll() {
	p.mu.Lock()
	defer p.mu.Unlock()
	for id, pc := range p.clients {
		if pc.client != nil {
			_ = pc.client.Close()
		}
		delete(p.clients, id)
	}
}

// CloseIdle closes connections idle longer than d that are not in use.
func (p *ConnPool) CloseIdle(d time.Duration) {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := time.Now()
	for id, pc := range p.clients {
		if pc.refs == 0 && now.Sub(pc.last) > d {
			_ = pc.client.Close()
			delete(p.clients, id)
		}
	}
}

// KeepAlive sends an SSH keepalive to pooled connections idle for at least d
// and drops those that do not answer, so half-open connections left behind by
// NAT/firewall timeouts are detected before the next request uses them.
func (p *ConnPool) KeepAlive(d time.Duration) {
	type entry struct {
		id     int64
		client *xssh.Client
	}
	var targets []entry
	now := time.Now()
	p.mu.Lock()
	for id, pc := range p.clients {
		if pc.client != nil && pc.refs == 0 && now.Sub(pc.last) >= d {
			targets = append(targets, entry{id, pc.client})
		}
	}
	p.mu.Unlock()
	for _, t := range targets {
		if pingSSH(t.client, poolPingTimeout) {
			continue
		}
		p.mu.Lock()
		if pc, ok := p.clients[t.id]; ok && pc.client == t.client {
			_ = pc.client.Close()
			delete(p.clients, t.id)
		}
		p.mu.Unlock()
	}
}

func pingSSH(c *xssh.Client, timeout time.Duration) bool {
	done := make(chan error, 1)
	go func() {
		_, _, err := c.SendRequest("keepalive@openssh.com", true, nil)
		done <- err
	}()
	select {
	case err := <-done:
		return err == nil
	case <-time.After(timeout):
		return false
	}
}

// StartCleaner runs the periodic idle cleanup and keepalive until ctx is
// cancelled.
func (p *ConnPool) StartCleaner(ctx context.Context) {
	go func() {
		ticker := time.NewTicker(poolCleanEvery)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				p.InvalidateAll()
				return
			case <-ticker.C:
				p.CloseIdle(poolIdleTTL)
				p.KeepAlive(poolPingIdle)
			}
		}
	}()
}
