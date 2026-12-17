package api

import (
	xssh "golang.org/x/crypto/ssh"

	"mook/internal/sshx"
)

type sshClient = xssh.Client

func sshConfig(host string, port int, username, password, privateKey string) sshx.Config {
	return sshx.Config{Host: host, Port: port, Username: username, Password: password, PrivateKey: privateKey}
}
