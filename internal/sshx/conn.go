// Package sshx establishes SSH connections with optional TOFU host key
// verification.
package sshx

import (
	"context"
	"encoding/base64"
	"fmt"
	"net"
	"strconv"
	"time"

	xssh "golang.org/x/crypto/ssh"
)

// Config is an SSH connection target.
type Config struct {
	Host       string
	Port       int
	Username   string
	Password   string
	PrivateKey string
}

// HostKeyStore persists trusted host keys (implemented by store.Store).
type HostKeyStore interface {
	GetKnownHost(ctx context.Context, host string, port int) (keyType, publicKey string, ok bool, err error)
	SaveKnownHost(ctx context.Context, host string, port int, keyType, publicKey string) error
}

// Dialer opens SSH connections. HostKeyMode is "tofu" (default: trust on first
// use, reject mismatches) or "off" (legacy InsecureIgnoreHostKey behaviour).
type Dialer struct {
	HostKeyMode string
	KnownHosts  HostKeyStore
}

// Dial connects to the configured server.
func (d *Dialer) Dial(cfg Config) (*xssh.Client, error) {
	return d.DialContext(context.Background(), cfg)
}

// DialContext connects to the configured server, honoring ctx cancellation
// while the TCP connection and SSH handshake are in progress.
func (d *Dialer) DialContext(ctx context.Context, cfg Config) (*xssh.Client, error) {
	addr := net.JoinHostPort(cfg.Host, strconv.Itoa(cfg.Port))
	var auths []xssh.AuthMethod
	if cfg.PrivateKey != "" {
		signer, err := xssh.ParsePrivateKey([]byte(cfg.PrivateKey))
		if err != nil {
			return nil, fmt.Errorf("解析私钥失败：%w", err)
		}
		auths = append(auths, xssh.PublicKeys(signer))
	} else {
		auths = append(auths, xssh.Password(cfg.Password))
	}
	netConn, err := (&net.Dialer{Timeout: 10 * time.Second}).DialContext(ctx, "tcp", addr)
	if err != nil {
		return nil, err
	}
	// Bound the SSH handshake (x/crypto/ssh.Dial applies the same 10s limit).
	_ = netConn.SetDeadline(time.Now().Add(10 * time.Second))
	stop := context.AfterFunc(ctx, func() { _ = netConn.Close() })
	c, chans, reqs, err := xssh.NewClientConn(netConn, addr, &xssh.ClientConfig{
		User:            cfg.Username,
		Auth:            auths,
		HostKeyCallback: d.hostKeyCallback(cfg),
	})
	stop()
	if err != nil {
		_ = netConn.Close()
		return nil, err
	}
	_ = netConn.SetDeadline(time.Time{})
	return xssh.NewClient(c, chans, reqs), nil
}

func (d *Dialer) hostKeyCallback(cfg Config) xssh.HostKeyCallback {
	if d.HostKeyMode == "off" || d.KnownHosts == nil {
		return xssh.InsecureIgnoreHostKey()
	}
	return func(hostname string, _ net.Addr, key xssh.PublicKey) error {
		host, port := cfg.Host, cfg.Port
		if h, p, err := net.SplitHostPort(hostname); err == nil {
			if pn, err := strconv.Atoi(p); err == nil {
				host, port = h, pn
			}
		}
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		keyType := key.Type()
		pub := base64.StdEncoding.EncodeToString(key.Marshal())

		storedType, storedPub, ok, err := d.KnownHosts.GetKnownHost(ctx, host, port)
		if err != nil {
			return fmt.Errorf("读取主机指纹失败：%w", err)
		}
		if !ok {
			if err := d.KnownHosts.SaveKnownHost(ctx, host, port, keyType, pub); err != nil {
				return fmt.Errorf("保存主机指纹失败：%w", err)
			}
			return nil
		}
		if storedType == keyType && storedPub == pub {
			return nil
		}
		return fmt.Errorf("SSH 主机指纹不匹配（%s:%d），已拒绝连接", host, port)
	}
}
