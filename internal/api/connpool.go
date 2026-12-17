package api

import (
	"context"
	"sync"
	"time"

	xssh "golang.org/x/crypto/ssh"
)

const (
	poolIdleTTL    = 10 * time.Minute
	poolCleanEvery = 2 * time.Minute
)

type pooledConn struct {
	client *xssh.Client
	last   time.Time
}

// ConnPool reuses SSH connections for the stats poller, keyed by server ID.
type ConnPool struct {
	mu      sync.Mutex
	clients map[int64]*pooledConn
}

// NewConnPool creates an empty pool.
func NewConnPool() *ConnPool {
	return &ConnPool{clients: map[int64]*pooledConn{}}
}

// Get returns a reusable connection or nil.
func (p *ConnPool) Get(id int64) *xssh.Client {
	p.mu.Lock()
	defer p.mu.Unlock()
	pc, ok := p.clients[id]
	if !ok || pc.client == nil {
		return nil
	}
	pc.last = time.Now()
	return pc.client
}

// Put returns a connection to the pool. If an entry already exists, the extra
// connection is closed (fixes the v0.4.6 leak).
func (p *ConnPool) Put(id int64, c *xssh.Client) {
	if c == nil {
		return
	}
	p.mu.Lock()
	if pc, ok := p.clients[id]; ok && pc.client != nil {
		p.mu.Unlock()
		_ = c.Close()
		return
	}
	p.clients[id] = &pooledConn{client: c, last: time.Now()}
	p.mu.Unlock()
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

// CloseIdle closes connections idle longer than d.
func (p *ConnPool) CloseIdle(d time.Duration) {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := time.Now()
	for id, pc := range p.clients {
		if now.Sub(pc.last) > d {
			_ = pc.client.Close()
			delete(p.clients, id)
		}
	}
}

// StartCleaner runs the periodic idle cleanup until ctx is cancelled.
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
			}
		}
	}()
}
