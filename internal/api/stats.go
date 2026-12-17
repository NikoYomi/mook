package api

import (
	"context"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"mook/internal/crypto"
	"mook/internal/store"
)

// statScript is the one-shot collection script executed over SSH.
// It only relies on POSIX utilities (grep/sed/cut/tr/head/tail), no awk.
const statScript = `echo "STAT_BEGIN"
if [ -r /proc/cpuinfo ]; then
  echo "cores=$(grep -c '^processor' /proc/cpuinfo)"
elif command -v getconf >/dev/null 2>&1; then
  echo "cores=$(getconf _NPROCESSORS_ONLN)"
else
  echo "cores=1"
fi
if [ -r /proc/loadavg ]; then
  echo "load=$(cut -d' ' -f1-3 /proc/loadavg)"
else
  echo "load=$(sysctl -n vm.loadavg | tr -d '{}')"
fi
if [ -r /proc/stat ]; then
  echo "cpu=$(grep '^cpu ' /proc/stat | head -n 1)"
fi
if [ -r /proc/meminfo ]; then
  T=$(grep '^MemTotal:' /proc/meminfo | tr -dc '0-9')
  A=$(grep '^MemAvailable:' /proc/meminfo | tr -dc '0-9')
  [ -z "$A" ] && A=$T
  echo "mem=$((T * 1024)) $(((T - A) * 1024))"
else
  T=$(sysctl -n hw.memsize 2>/dev/null)
  [ -n "$T" ] && {
    FREE=$(vm_stat | grep '^Pages free' | tr -dc '0-9')
    INACT=$(vm_stat | grep '^Pages inactive' | tr -dc '0-9')
    U=$((T - (FREE + INACT) * 4096))
    [ "$U" -lt 0 ] && U=0
    echo "mem=$T $U"
  }
fi
set -- $(df -Pk / 2>/dev/null | sed -n '2p')
if [ -n "$2" ]; then
  echo "disk=$(( $2 * 1024 )) $(( $3 * 1024 ))"
fi
echo "STAT_END"`

type cpuSample struct {
	ts    time.Time
	idle  float64
	total float64
}

type serverStats struct {
	LatencyMs  int64   `json:"latency_ms"`
	Cores      int     `json:"cores"`
	CPUPercent float64 `json:"cpu_percent"`
	Load1      float64 `json:"load1"`
	Load5      float64 `json:"load5"`
	Load15     float64 `json:"load15"`
	MemTotal   int64   `json:"mem_total"`
	MemUsed    int64   `json:"mem_used"`
	DiskTotal  int64   `json:"disk_total"`
	DiskUsed   int64   `json:"disk_used"`
	TS         int64   `json:"ts"`
}

// GET /api/servers/{id}/stats
func (s *Server) handleServerStats(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	serverID, ok := serverIDFromPath(r)
	if !ok {
		writeErr(w, http.StatusBadRequest, "无效的服务器 ID")
		return
	}
	row, err := s.st.GetServer(ctx, serverID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "服务器不存在")
		return
	}
	password, _ := crypto.Decrypt(s.secret, row.PasswordEnc)
	privateKey, _ := crypto.Decrypt(s.secret, row.PrivateKeyEnc)
	cfg := sshConfig(row.Host, row.Port, row.Username, password, privateKey)

	client := s.pool.Get(serverID)
	if client == nil {
		client, err = s.dialer.Dial(cfg)
		if err != nil {
			writeErr(w, http.StatusBadGateway, "SSH 连接失败："+err.Error())
			return
		}
		s.pool.Put(serverID, client)
	}
	stats, serr := s.collectStats(client, serverID)
	if serr != nil {
		s.pool.Drop(serverID)
		client2, derr := s.dialer.Dial(cfg)
		if derr != nil {
			writeErr(w, http.StatusBadGateway, "SSH 连接失败："+derr.Error())
			return
		}
		s.pool.Put(serverID, client2)
		stats, serr = s.collectStats(client2, serverID)
		if serr != nil {
			writeErr(w, http.StatusBadGateway, "采集系统状态失败："+serr.Error())
			return
		}
	}
	writeJSON(w, http.StatusOK, stats)
}

func (s *Server) collectStats(client *sshClient, serverID int64) (*serverStats, error) {
	start := time.Now()
	out, err := runCommand(client, statScript)
	if err != nil {
		return nil, err
	}
	return s.parseStatOutput(out, serverID, time.Since(start)), nil
}

func runCommand(client *sshClient, cmd string) (string, error) {
	session, err := client.NewSession()
	if err != nil {
		return "", err
	}
	defer session.Close()
	data, err := session.CombinedOutput(cmd)
	return string(data), err
}

func (s *Server) parseStatOutput(out string, serverID int64, latency time.Duration) *serverStats {
	stats := &serverStats{
		LatencyMs:  latency.Milliseconds(),
		CPUPercent: -1,
	}
	var cpuLine string
	lines := strings.Split(out, "\n")
	started := false
	for _, raw := range lines {
		line := strings.TrimSpace(raw)
		if line == "STAT_BEGIN" {
			started = true
			continue
		}
		if !started {
			continue
		}
		if line == "STAT_END" {
			break
		}
		switch {
		case strings.HasPrefix(line, "cores="):
			stats.Cores, _ = strconv.Atoi(strings.TrimPrefix(line, "cores="))
		case strings.HasPrefix(line, "load="):
			parts := strings.Fields(strings.TrimPrefix(line, "load="))
			if len(parts) >= 3 {
				stats.Load1, _ = strconv.ParseFloat(parts[0], 64)
				stats.Load5, _ = strconv.ParseFloat(parts[1], 64)
				stats.Load15, _ = strconv.ParseFloat(parts[2], 64)
			}
		case strings.HasPrefix(line, "cpu="):
			// The stat script emits `cpu=$(grep '^cpu ' /proc/stat ...)`,
			// i.e. the line is `cpu=cpu  123 456 ...`. Strip the key prefix.
			cpuLine = strings.TrimSpace(strings.TrimPrefix(line, "cpu="))
		case strings.HasPrefix(line, "cpu "):
			cpuLine = line
		case strings.HasPrefix(line, "cpuusage="):
			if v, err := strconv.ParseFloat(strings.TrimPrefix(line, "cpuusage="), 64); err == nil && v >= 0 {
				stats.CPUPercent = v
			}
		case strings.HasPrefix(line, "mem="):
			parts := strings.Fields(strings.TrimPrefix(line, "mem="))
			if len(parts) >= 2 {
				stats.MemTotal, _ = strconv.ParseInt(parts[0], 10, 64)
				stats.MemUsed, _ = strconv.ParseInt(parts[1], 10, 64)
			}
		case strings.HasPrefix(line, "disk="):
			parts := strings.Fields(strings.TrimPrefix(line, "disk="))
			if len(parts) >= 2 {
				stats.DiskTotal, _ = strconv.ParseInt(parts[0], 10, 64)
				stats.DiskUsed, _ = strconv.ParseInt(parts[1], 10, 64)
			}
		}
	}
	stats.TS = time.Now().Unix()
	if cpuLine != "" && stats.CPUPercent < 0 {
		stats.CPUPercent = s.computeCPU(serverID, cpuLine)
	}
	return stats
}

func (s *Server) computeCPU(serverID int64, line string) float64 {
	fields := strings.Fields(line)
	if len(fields) < 5 || fields[0] != "cpu" {
		return -1
	}
	vals := make([]float64, 0, len(fields)-1)
	for _, f := range fields[1:] {
		v, err := strconv.ParseFloat(f, 64)
		if err != nil {
			v = 0
		}
		vals = append(vals, v)
	}
	total := 0.0
	for _, v := range vals {
		total += v
	}
	var idle float64
	if len(vals) >= 1 {
		idle = vals[3]
	}
	if len(vals) >= 5 {
		idle += vals[4]
	}
	if total <= 0 {
		return -1
	}
	return s.updateCPUSample(serverID, time.Now(), idle, total)
}

func (s *Server) updateCPUSample(serverID int64, now time.Time, idle, total float64) float64 {
	s.cpuMu.Lock()
	defer s.cpuMu.Unlock()
	prev, ok := s.cpuPrev[serverID]
	s.cpuPrev[serverID] = cpuSample{ts: now, idle: idle, total: total}
	if !ok {
		return -1
	}
	dt := now.Sub(prev.ts).Seconds()
	dTotal := total - prev.total
	dIdle := idle - prev.idle
	if dt <= 0 || dTotal <= 0 || dIdle < 0 {
		return -1
	}
	percent := (1 - dIdle/dTotal) * 100
	if percent < 0 {
		percent = 0
	}
	if percent > 100 {
		percent = 100
	}
	if math.IsNaN(percent) {
		return -1
	}
	return percent
}

func (s *Server) dropCPUSample(serverID int64) {
	s.cpuMu.Lock()
	defer s.cpuMu.Unlock()
	delete(s.cpuPrev, serverID)
}

func (s *Server) resetCPUSamples() {
	s.cpuMu.Lock()
	defer s.cpuMu.Unlock()
	s.cpuPrev = map[int64]cpuSample{}
}

var _ = context.Background
var _ = store.ErrNotFound
