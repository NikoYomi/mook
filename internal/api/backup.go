package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"

	"mook/internal/auth"
	"mook/internal/crypto"
	"mook/internal/store"
)

// backupSettingsKeys lists the settings included in backup export/restore.
var backupSettingsKeys = []string{keyAIBaseURL, keyAIModel, keyAIAPIKey, keyAIValidated, keyCustomProviders, keyAIProviderKeys}

type BackupPayload struct {
	Version        int                   `json:"version"`
	ExportedAt     string                `json:"exported_at"`
	Servers        []*store.Server       `json:"servers"`
	Settings       map[string]string     `json:"settings"`
	CommonCommands []store.CommonCommand `json:"common_commands"`
}

// GET /api/backup — structure export. Credentials stay encrypted (no plaintext
// secrets are ever returned by this endpoint).
func (s *Server) handleExportBackup(w http.ResponseWriter, r *http.Request) {
	payload := s.buildBackup(r, false)
	log.Printf("[backup] 导出备份（%d 台服务器、%d 条常用命令）", len(payload.Servers), len(payload.CommonCommands))
	writeJSON(w, http.StatusOK, payload)
}

// POST /api/backup/export — passphrase-encrypted, portable backup.
func (s *Server) handleExportBackupEncrypted(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if len(in.Password) < auth.MinPasswordLen {
		writeErr(w, http.StatusBadRequest, fmt.Sprintf("备份密码至少 %d 位", auth.MinPasswordLen))
		return
	}
	payload := s.buildBackup(r, true)
	raw, err := json.Marshal(payload)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "序列化备份失败")
		return
	}
	enc, err := crypto.EncryptWithPassword(in.Password, string(raw))
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "备份加密失败")
		return
	}
	log.Printf("[backup] 导出加密备份（%d 台服务器、%d 条常用命令）", len(payload.Servers), len(payload.CommonCommands))
	writeJSON(w, http.StatusOK, map[string]any{"data": enc})
}

// buildBackup assembles backup data.
// plaintextCreds=true is used by the passphrase-encrypted export so the package
// can be restored in another environment (re-encrypted with that environment's
// secret). plaintextCreds=false (GET /api/backup) keeps encrypted fields only.
func (s *Server) buildBackup(r *http.Request, plaintextCreds bool) BackupPayload {
	ctx := r.Context()
	servers, _ := s.st.ListServers(ctx)
	for _, srv := range servers {
		if plaintextCreds {
			if p, err := crypto.Decrypt(s.secret, srv.PasswordEnc); err == nil {
				srv.Password = p
			}
			if k, err := crypto.Decrypt(s.secret, srv.PrivateKeyEnc); err == nil {
				srv.PrivateKey = k
			}
			srv.PasswordEnc = ""
			srv.PrivateKeyEnc = ""
		} else {
			srv.Password = ""
			srv.PrivateKey = ""
		}
	}
	settings := map[string]string{}
	for _, key := range backupSettingsKeys {
		v, _ := s.st.GetSetting(ctx, key)
		if v != "" {
			settings[key] = v
		}
	}
	if plaintextCreds {
		decryptAISettings(settings, s.secret)
	}
	cmds, _ := s.st.ListCommonCommands(ctx)
	return BackupPayload{
		Version:        1,
		ExportedAt:     time.Now().Format(time.RFC3339),
		Servers:        servers,
		Settings:       settings,
		CommonCommands: cmds,
	}
}

// POST /api/backup/restore — restore from encrypted or legacy plaintext backup.
func (s *Server) handleRestoreBackup(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var req struct {
		Password string `json:"password"`
		Data     string `json:"data"`
	}
	body, err := decodeBody(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "备份文件格式错误")
		return
	}
	if err := json.Unmarshal(body, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "备份文件格式错误")
		return
	}
	plain := body
	if req.Data != "" {
		if req.Password == "" {
			writeErr(w, http.StatusBadRequest, "请输入备份密码")
			return
		}
		pt, err := crypto.DecryptWithPassword(req.Password, req.Data)
		if err != nil {
			writeErr(w, http.StatusBadRequest, "备份密码错误，请重新输入")
			return
		}
		plain = []byte(pt)
	}
	var in BackupPayload
	if err := json.Unmarshal(plain, &in); err != nil {
		writeErr(w, http.StatusBadRequest, "备份文件已损坏或不是有效的 Mook 备份")
		return
	}
	if in.Version != 1 {
		writeErr(w, http.StatusBadRequest, "不支持的备份版本")
		return
	}

	restored := 0
	respStatus := http.StatusInternalServerError
	respMsg := "还原备份失败"
	fail := func(status int, msg string) error {
		respStatus, respMsg = status, msg
		return fmt.Errorf("%s", msg)
	}

	err = s.st.WithTx(ctx, func(tx *store.Store) error {
		if err := tx.ClearServers(ctx); err != nil {
			return fail(http.StatusInternalServerError, "清空服务器失败")
		}
		// old server id -> new server id (used to remap per-host commands)
		idMap := map[int64]int64{}
		for _, srv := range in.Servers {
			if srv == nil || srv.Name == "" || srv.Host == "" {
				continue
			}
			if srv.Password != "" {
				enc, err := crypto.Encrypt(s.secret, srv.Password)
				if err != nil {
					return fail(http.StatusInternalServerError, "还原服务器密码失败："+err.Error())
				}
				srv.PasswordEnc = enc
			}
			if srv.PrivateKey != "" {
				enc, err := crypto.Encrypt(s.secret, srv.PrivateKey)
				if err != nil {
					return fail(http.StatusInternalServerError, "还原服务器私钥失败："+err.Error())
				}
				srv.PrivateKeyEnc = enc
			}
			oldID := srv.ID
			created, err := tx.CreateServer(ctx, srv)
			if err != nil {
				return fail(http.StatusInternalServerError, "还原服务器失败："+err.Error())
			}
			if oldID > 0 && created != nil {
				idMap[oldID] = created.ID
			}
			restored++
		}
		for key, val := range in.Settings {
			for _, allowed := range backupSettingsKeys {
				if key == allowed {
					val = reencryptAISetting(s.secret, key, val)
					_ = tx.SetSetting(ctx, key, val)
					break
				}
			}
		}
		if in.CommonCommands != nil {
			cmds := make([]store.CommonCommand, 0, len(in.CommonCommands))
			for _, c := range in.CommonCommands {
				if c.Scope == "hosts" || c.HostOnly {
					mapped := make([]int64, 0, len(c.ServerIDs))
					for _, old := range c.ServerIDs {
						if nid, ok := idMap[old]; ok {
							mapped = append(mapped, nid)
						}
					}
					c.ServerIDs = mapped
				} else {
					c.Scope = "all"
					c.ServerIDs = nil
				}
				cmds = append(cmds, c)
			}
			if err := tx.ReplaceCommonCommands(ctx, cmds); err != nil {
				return fail(http.StatusInternalServerError, "还原常用命令失败")
			}
		}
		return nil
	})
	if err != nil {
		writeErr(w, respStatus, respMsg)
		return
	}
	s.pool.InvalidateAll()
	s.resetCPUSamples()
	log.Printf("[backup] 还原备份（%d 台服务器）", restored)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "servers_restored": restored})
}

func decodeBody(r *http.Request) ([]byte, error) {
	defer r.Body.Close()
	var buf bytes.Buffer
	if _, err := io.Copy(&buf, r.Body); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func decryptAISettings(settings map[string]string, secret string) {
	for _, key := range []string{keyAIAPIKey} {
		if enc := settings[key]; enc != "" {
			if pt, err := crypto.Decrypt(secret, enc); err == nil {
				settings[key] = pt
			}
		}
	}
	if raw := settings[keyAIProviderKeys]; raw != "" {
		m := map[string]string{}
		if json.Unmarshal([]byte(raw), &m) == nil {
			changed := false
			for k, enc := range m {
				if pt, err := crypto.Decrypt(secret, enc); err == nil {
					m[k] = pt
					changed = true
				}
			}
			if changed {
				if b, err := json.Marshal(m); err == nil {
					settings[keyAIProviderKeys] = string(b)
				}
			}
		}
	}
	// 自定义厂商记录中的 api_key 密文同样解密为明文
	if raw := settings[keyCustomProviders]; raw != "" {
		var list []CustomProvider
		if json.Unmarshal([]byte(raw), &list) == nil {
			changed := false
			for i := range list {
				if list[i].APIKey == "" {
					continue
				}
				if pt, err := crypto.Decrypt(secret, list[i].APIKey); err == nil {
					list[i].APIKey = pt
					changed = true
				}
			}
			if changed {
				if b, err := json.Marshal(list); err == nil {
					settings[keyCustomProviders] = string(b)
				}
			}
		}
	}
}

func reencryptAISetting(secret, key, val string) string {
	switch key {
	case keyAIAPIKey:
		if _, err := crypto.Decrypt(secret, val); err == nil {
			return val
		}
		if enc, err := crypto.Encrypt(secret, val); err == nil {
			return enc
		}
	case keyAIProviderKeys:
		m := map[string]string{}
		if json.Unmarshal([]byte(val), &m) == nil {
			changed := false
			for k, v := range m {
				if _, err := crypto.Decrypt(secret, v); err == nil {
					m[k] = v
					changed = true
				} else if enc, err := crypto.Encrypt(secret, v); err == nil {
					m[k] = enc
					changed = true
				}
			}
			if changed {
				if b, err := json.Marshal(m); err == nil {
					return string(b)
				}
			}
		}
	case keyCustomProviders:
		var list []CustomProvider
		if json.Unmarshal([]byte(val), &list) == nil {
			changed := false
			for i := range list {
				if list[i].APIKey == "" {
					continue
				}
				if _, err := crypto.Decrypt(secret, list[i].APIKey); err == nil {
					changed = true
				} else if enc, err := crypto.Encrypt(secret, list[i].APIKey); err == nil {
					list[i].APIKey = enc
					changed = true
				}
			}
			if changed {
				if b, err := json.Marshal(list); err == nil {
					return string(b)
				}
			}
		}
	}
	return val
}
