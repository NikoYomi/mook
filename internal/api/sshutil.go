package api

import (
	"context"
	"strings"
	"time"

	"github.com/pkg/sftp"
	xssh "golang.org/x/crypto/ssh"

	"mook/internal/crypto"
	"mook/internal/sshx"
)

type sshClient = xssh.Client

func sshConfig(host string, port int, username, password, privateKey string) sshx.Config {
	return sshx.Config{Host: host, Port: port, Username: username, Password: password, PrivateKey: privateKey}
}

// dialWithRetry dials an SSH connection, retrying transient network/handshake
// failures a few times with a short backoff. Some servers or NAT gateways
// sporadically reset new SSH connections ("connection reset by peer" during
// the handshake); a quick retry usually succeeds. Auth and host-key errors are
// not retried.
func (s *Server) dialWithRetry(ctx context.Context, cfg sshx.Config) (*xssh.Client, error) {
	var lastErr error
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-time.After(time.Duration(attempt) * 250 * time.Millisecond):
			}
		}
		client, err := s.dialer.DialContext(ctx, cfg)
		if err == nil {
			return client, nil
		}
		lastErr = err
		if !retryableDialErr(err) {
			break
		}
	}
	return nil, lastErr
}

func retryableDialErr(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	for _, s := range []string{
		"unable to authenticate",
		"no supported methods",
		"主机指纹不匹配",
		"解析私钥失败",
		"读取主机指纹失败",
		"保存主机指纹失败",
	} {
		if strings.Contains(msg, s) {
			return false
		}
	}
	return true
}

// acquireSSH returns a pooled SSH connection for serverID, pinned until
// Release is called. It dials (with retry) when no pooled connection exists.
func (s *Server) acquireSSH(ctx context.Context, serverID int64) (*xssh.Client, error) {
	if c := s.pool.Acquire(serverID); c != nil {
		return c, nil
	}
	row, err := s.st.GetServer(ctx, serverID)
	if err != nil {
		return nil, err
	}
	password, _ := crypto.Decrypt(s.secret, row.PasswordEnc)
	privateKey, _ := crypto.Decrypt(s.secret, row.PrivateKeyEnc)
	cfg := sshConfig(row.Host, row.Port, row.Username, password, privateKey)
	c, err := s.dialWithRetry(ctx, cfg)
	if err != nil {
		return nil, err
	}
	return s.pool.Put(serverID, c), nil
}

// openSFTP opens an SFTP subsystem on the server's pooled SSH connection.
// Reusing the SSH connection avoids a fresh TCP/SSH handshake for every file
// operation. If the pooled connection turns out to be dead, it is dropped and
// one fresh attempt is made. The returned release function must be called when
// the operation is finished.
func (s *Server) openSFTP(ctx context.Context, serverID int64) (*sftp.Client, func(), error) {
	var lastErr error
	for attempt := 0; attempt < 2; attempt++ {
		client, err := s.acquireSSH(ctx, serverID)
		if err != nil {
			return nil, nil, err
		}
		sc, err := sftp.NewClient(client)
		if err == nil {
			release := func() {
				_ = sc.Close()
				s.pool.Release(serverID)
			}
			return sc, release, nil
		}
		s.pool.Release(serverID)
		lastErr = err
		if attempt == 0 {
			s.pool.Drop(serverID)
		}
	}
	return nil, nil, lastErr
}
