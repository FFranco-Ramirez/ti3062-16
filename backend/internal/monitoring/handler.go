package monitoring

import (
	"bufio"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Target struct {
	Name string
	URL  string
}

type Handler struct {
	db        *pgxpool.Pool
	targets   map[string]string
	client    *http.Client
	mu        sync.Mutex
	previous  map[string]cpuCounters
	pollEvery time.Duration
}

type cpuCounters struct {
	total float64
	idle  float64
}

type rawMetrics struct {
	cpuTotal           float64
	cpuIdle            float64
	memoryTotal        float64
	memoryAvailable    float64
	hasMemoryAvailable bool
	diskTotal          float64
	diskAvailable      float64
	hasDiskAvailable   bool
	networkRX          float64
	networkTX          float64
	hasNetworkRX       bool
	hasNetworkTX       bool
	hasLoad1           bool
	bootTime           float64
	load1              float64
}

type snapshot struct {
	serverName          string
	status              string
	observedAt          time.Time
	cpuPercent          *float64
	memoryTotalBytes    *int64
	memoryUsedBytes     *int64
	memoryPercent       *float64
	diskTotalBytes      *int64
	diskUsedBytes       *int64
	diskPercent         *float64
	networkRXBytesTotal *int64
	networkTXBytesTotal *int64
	load1               *float64
	uptimeSeconds       *int64
	errorMessage        string
}

type serverStatus struct {
	Name                string     `json:"name"`
	Status              string     `json:"status"`
	ObservedAt          *time.Time `json:"observed_at,omitempty"`
	LastSeen            *time.Time `json:"last_seen,omitempty"`
	CPUPercent          *float64   `json:"cpu_percent"`
	MemoryTotalBytes    *int64     `json:"memory_total_bytes"`
	MemoryUsedBytes     *int64     `json:"memory_used_bytes"`
	MemoryPercent       *float64   `json:"memory_percent"`
	DiskTotalBytes      *int64     `json:"disk_total_bytes"`
	DiskUsedBytes       *int64     `json:"disk_used_bytes"`
	DiskPercent         *float64   `json:"disk_percent"`
	NetworkRXBytesTotal *int64     `json:"network_rx_bytes_total"`
	NetworkTXBytesTotal *int64     `json:"network_tx_bytes_total"`
	Load1               *float64   `json:"load1"`
	UptimeSeconds       *int64     `json:"uptime_seconds"`
	Error               string     `json:"error,omitempty"`
}

type historyPoint struct {
	ObservedAt    time.Time `json:"observed_at"`
	CPUPercent    *float64  `json:"cpu_percent"`
	MemoryPercent *float64  `json:"memory_percent"`
	DiskPercent   *float64  `json:"disk_percent"`
}

func NewHandler(db *pgxpool.Pool) *Handler {
	targets := make(map[string]string)
	if value := strings.TrimSpace(os.Getenv("MONITOR_WEB_URL")); value != "" {
		targets["web-16"] = value
	}
	if value := strings.TrimSpace(os.Getenv("MONITOR_DB_URL")); value != "" {
		targets["bd-16"] = value
	}

	pollEvery := 30 * time.Second
	if value := strings.TrimSpace(os.Getenv("MONITOR_POLL_INTERVAL")); value != "" {
		if parsed, err := time.ParseDuration(value); err == nil && parsed >= 10*time.Second {
			pollEvery = parsed
		}
	}

	return &Handler{
		db:        db,
		targets:   targets,
		client:    &http.Client{Timeout: 5 * time.Second},
		previous:  make(map[string]cpuCounters),
		pollEvery: pollEvery,
	}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/monitoring/servers", h.listServers)
	mux.HandleFunc("GET /api/monitoring/history", h.getHistory)
}

// Start inicia el sondeo periódico. Solo consulta destinos configurados explícitamente.
func (h *Handler) Start(ctx context.Context) {
	if len(h.targets) == 0 {
		log.Println("Monitoreo: no hay exporters configurados; no se generarán métricas simuladas")
		return
	}

	go func() {
		h.pollAll(ctx)
		ticker := time.NewTicker(h.pollEvery)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				h.pollAll(ctx)
			}
		}
	}()
}

func (h *Handler) pollAll(ctx context.Context) {
	for name, targetURL := range h.targets {
		pollCtx, cancel := context.WithTimeout(ctx, 7*time.Second)
		metrics, err := h.fetchMetrics(pollCtx, targetURL)
		if err != nil {
			cancel()
			log.Printf("Monitoreo %s: %v", name, err)
			h.saveSnapshot(ctx, snapshot{
				serverName:   name,
				status:       "offline",
				observedAt:   time.Now().UTC(),
				errorMessage: err.Error(),
			})
			continue
		}
		cancel()
		h.saveSnapshot(ctx, h.buildSnapshot(name, metrics))
	}
}

func (h *Handler) fetchMetrics(ctx context.Context, targetURL string) (rawMetrics, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return rawMetrics{}, fmt.Errorf("URL de exporter inválida: %w", err)
	}
	request.Header.Set("User-Agent", "CloudOps-Monitor/1.0")

	response, err := h.client.Do(request)
	if err != nil {
		return rawMetrics{}, fmt.Errorf("no se pudo consultar Node Exporter: %w", err)
	}
	defer response.Body.Close()

	if response.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, io.LimitReader(response.Body, 4096))
		return rawMetrics{}, fmt.Errorf("Node Exporter respondió HTTP %d", response.StatusCode)
	}

	return parsePrometheus(response.Body)
}

func parsePrometheus(body io.Reader) (rawMetrics, error) {
	var result rawMetrics
	var rootDiskSize float64
	var rootDiskAvailable float64
	scanner := bufio.NewScanner(body)
	scanner.Buffer(make([]byte, 64*1024), 2*1024*1024)

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}

		metricName, labels := splitMetricName(fields[0])
		value, err := strconv.ParseFloat(fields[1], 64)
		if err != nil || math.IsNaN(value) || math.IsInf(value, 0) {
			continue
		}

		switch metricName {
		case "node_cpu_seconds_total":
			result.cpuTotal += value
			mode := labelValue(labels, "mode")
			if mode == "idle" || mode == "iowait" {
				result.cpuIdle += value
			}
		case "node_memory_MemTotal_bytes":
			result.memoryTotal = value
		case "node_memory_MemAvailable_bytes":
			result.memoryAvailable = value
			result.hasMemoryAvailable = true
		case "node_filesystem_size_bytes":
			if labelValue(labels, "mountpoint") == "/" && !ignoredFilesystem(labelValue(labels, "fstype")) {
				rootDiskSize = value
			}
		case "node_filesystem_avail_bytes":
			if labelValue(labels, "mountpoint") == "/" && !ignoredFilesystem(labelValue(labels, "fstype")) {
				rootDiskAvailable = value
				result.hasDiskAvailable = true
			}
		case "node_network_receive_bytes_total":
			if labelValue(labels, "device") != "lo" {
				result.networkRX += value
				result.hasNetworkRX = true
			}
		case "node_network_transmit_bytes_total":
			if labelValue(labels, "device") != "lo" {
				result.networkTX += value
				result.hasNetworkTX = true
			}
		case "node_boot_time_seconds":
			result.bootTime = value
		case "node_load1":
			result.load1 = value
			result.hasLoad1 = true
		}
	}

	if err := scanner.Err(); err != nil {
		return rawMetrics{}, fmt.Errorf("error leyendo métricas Prometheus: %w", err)
	}
	result.diskTotal = rootDiskSize
	result.diskAvailable = rootDiskAvailable
	if result.memoryTotal == 0 && result.diskTotal == 0 && result.cpuTotal == 0 {
		return rawMetrics{}, fmt.Errorf("la respuesta no contiene métricas reconocibles de Node Exporter")
	}
	return result, nil
}

func splitMetricName(value string) (string, string) {
	index := strings.IndexByte(value, '{')
	if index < 0 {
		return value, ""
	}
	return value[:index], strings.TrimSuffix(value[index+1:], "}")
}

func labelValue(labels, key string) string {
	for _, part := range strings.Split(labels, ",") {
		pair := strings.SplitN(strings.TrimSpace(part), "=", 2)
		if len(pair) == 2 && pair[0] == key {
			return strings.Trim(pair[1], "\"")
		}
	}
	return ""
}

func ignoredFilesystem(value string) bool {
	return value == "tmpfs" || value == "overlay" || value == "squashfs" || value == "ramfs"
}

func (h *Handler) buildSnapshot(name string, metrics rawMetrics) snapshot {
	now := time.Now().UTC()
	result := snapshot{serverName: name, status: "online", observedAt: now}

	h.mu.Lock()
	previous, hasPrevious := h.previous[name]
	h.previous[name] = cpuCounters{total: metrics.cpuTotal, idle: metrics.cpuIdle}
	h.mu.Unlock()

	if hasPrevious {
		totalDelta := metrics.cpuTotal - previous.total
		idleDelta := metrics.cpuIdle - previous.idle
		if totalDelta > 0 {
			usage := (1 - idleDelta/totalDelta) * 100
			if usage < 0 {
				usage = 0
			}
			if usage > 100 {
				usage = 100
			}
			result.cpuPercent = floatPointer(usage)
		}
	}

	if metrics.memoryTotal > 0 && metrics.hasMemoryAvailable {
		total := int64(metrics.memoryTotal)
		available := int64(metrics.memoryAvailable)
		used := total - available
		if used < 0 {
			used = 0
		}
		result.memoryTotalBytes = intPointer(total)
		result.memoryUsedBytes = intPointer(used)
		result.memoryPercent = floatPointer(float64(used) / float64(total) * 100)
	}

	if metrics.diskTotal > 0 && metrics.hasDiskAvailable {
		total := int64(metrics.diskTotal)
		available := int64(metrics.diskAvailable)
		used := total - available
		if used < 0 {
			used = 0
		}
		result.diskTotalBytes = intPointer(total)
		result.diskUsedBytes = intPointer(used)
		result.diskPercent = floatPointer(float64(used) / float64(total) * 100)
	}

	if metrics.hasNetworkRX {
		result.networkRXBytesTotal = intPointer(int64(metrics.networkRX))
	}
	if metrics.hasNetworkTX {
		result.networkTXBytesTotal = intPointer(int64(metrics.networkTX))
	}
	if metrics.hasLoad1 {
		result.load1 = floatPointer(metrics.load1)
	}
	if metrics.bootTime > 0 {
		uptime := now.Unix() - int64(metrics.bootTime)
		if uptime >= 0 {
			result.uptimeSeconds = intPointer(uptime)
		}
	}
	return result
}

func (h *Handler) saveSnapshot(ctx context.Context, value snapshot) {
	_, err := h.db.Exec(ctx, `
		INSERT INTO monitoring_snapshots (
			server_name, status, observed_at, cpu_percent,
			memory_total_bytes, memory_used_bytes, memory_percent,
			disk_total_bytes, disk_used_bytes, disk_percent,
			network_rx_bytes_total, network_tx_bytes_total,
			load1, uptime_seconds, error_message
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15
		)
	`, value.serverName, value.status, value.observedAt,
		nullableFloat(value.cpuPercent), nullableInt(value.memoryTotalBytes),
		nullableInt(value.memoryUsedBytes), nullableFloat(value.memoryPercent),
		nullableInt(value.diskTotalBytes), nullableInt(value.diskUsedBytes),
		nullableFloat(value.diskPercent), nullableInt(value.networkRXBytesTotal),
		nullableInt(value.networkTXBytesTotal), nullableFloat(value.load1),
		nullableInt(value.uptimeSeconds), emptyToNil(value.errorMessage))
	if err != nil {
		log.Printf("Monitoreo: no se pudo guardar la medición de %s: %v", value.serverName, err)
	}
}

func (h *Handler) listServers(w http.ResponseWriter, r *http.Request) {
	servers := make([]serverStatus, 0, 2)
	for _, name := range []string{"web-16", "bd-16"} {
		if _, configured := h.targets[name]; !configured {
			servers = append(servers, serverStatus{
				Name:   name,
				Status: "not_configured",
				Error:  "Node Exporter todavía no está configurado para este servidor.",
			})
			continue
		}

		var item serverStatus
		var observedAt time.Time
		var lastSeen sql.NullTime
		var cpu, memoryPercent, diskPercent, load1 sql.NullFloat64
		var memoryTotal, memoryUsed, diskTotal, diskUsed, networkRX, networkTX, uptime sql.NullInt64
		var errorMessage sql.NullString

		err := h.db.QueryRow(r.Context(), `
			SELECT s.status, s.observed_at,
				(SELECT MAX(observed_at) FROM monitoring_snapshots
				 WHERE server_name = s.server_name AND status = 'online'),
				s.cpu_percent, s.memory_total_bytes, s.memory_used_bytes,
				s.memory_percent, s.disk_total_bytes, s.disk_used_bytes,
				s.disk_percent, s.network_rx_bytes_total, s.network_tx_bytes_total,
				s.load1, s.uptime_seconds, s.error_message
			FROM monitoring_snapshots s
			WHERE s.server_name = $1
			ORDER BY s.observed_at DESC
			LIMIT 1
		`, name).Scan(&item.Status, &observedAt, &lastSeen,
			&cpu, &memoryTotal, &memoryUsed, &memoryPercent,
			&diskTotal, &diskUsed, &diskPercent, &networkRX,
			&networkTX, &load1, &uptime, &errorMessage)

		if err == sql.ErrNoRows {
			item = serverStatus{Name: name, Status: "pending", Error: "Esperando la primera medición del exporter."}
			servers = append(servers, item)
			continue
		}
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "No se pudo consultar el monitoreo"})
			return
		}

		item.Name = name
		item.ObservedAt = &observedAt
		if lastSeen.Valid {
			item.LastSeen = &lastSeen.Time
		}
		item.CPUPercent = nullFloatPointer(cpu)
		item.MemoryTotalBytes = nullIntPointer(memoryTotal)
		item.MemoryUsedBytes = nullIntPointer(memoryUsed)
		item.MemoryPercent = nullFloatPointer(memoryPercent)
		item.DiskTotalBytes = nullIntPointer(diskTotal)
		item.DiskUsedBytes = nullIntPointer(diskUsed)
		item.DiskPercent = nullFloatPointer(diskPercent)
		item.NetworkRXBytesTotal = nullIntPointer(networkRX)
		item.NetworkTXBytesTotal = nullIntPointer(networkTX)
		item.Load1 = nullFloatPointer(load1)
		item.UptimeSeconds = nullIntPointer(uptime)
		if errorMessage.Valid {
			item.Error = errorMessage.String
		}
		servers = append(servers, item)
	}

	writeJSON(w, http.StatusOK, map[string]any{"servers": servers, "poll_interval_seconds": int(h.pollEvery.Seconds())})
}

func (h *Handler) getHistory(w http.ResponseWriter, r *http.Request) {
	server := r.URL.Query().Get("server")
	if server != "web-16" && server != "bd-16" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "El parámetro server debe ser web-16 o bd-16"})
		return
	}

	hours := 24
	if raw := r.URL.Query().Get("hours"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > 168 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "hours debe estar entre 1 y 168"})
			return
		}
		hours = parsed
	}

	rows, err := h.db.Query(r.Context(), `
		SELECT observed_at, cpu_percent, memory_percent, disk_percent
		FROM monitoring_snapshots
		WHERE server_name = $1
		  AND status = 'online'
		  AND observed_at >= NOW() - ($2 * INTERVAL '1 hour')
		ORDER BY observed_at ASC
		LIMIT 1000
	`, server, hours)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "No se pudo consultar el historial de monitoreo"})
		return
	}
	defer rows.Close()

	points := make([]historyPoint, 0)
	for rows.Next() {
		var point historyPoint
		var cpu, memory, disk sql.NullFloat64
		if err := rows.Scan(&point.ObservedAt, &cpu, &memory, &disk); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "No se pudo leer el historial de monitoreo"})
			return
		}
		point.CPUPercent = nullFloatPointer(cpu)
		point.MemoryPercent = nullFloatPointer(memory)
		point.DiskPercent = nullFloatPointer(disk)
		points = append(points, point)
	}
	if err := rows.Err(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Error recorriendo el historial de monitoreo"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"server": server, "hours": hours, "points": points})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func floatPointer(value float64) *float64 { return &value }
func intPointer(value int64) *int64       { return &value }
func nullableFloat(value *float64) any {
	if value == nil {
		return nil
	}
	return *value
}
func nullableInt(value *int64) any {
	if value == nil {
		return nil
	}
	return *value
}
func emptyToNil(value string) any {
	if value == "" {
		return nil
	}
	return value
}
func nullFloatPointer(value sql.NullFloat64) *float64 {
	if !value.Valid {
		return nil
	}
	return &value.Float64
}
func nullIntPointer(value sql.NullInt64) *int64 {
	if !value.Valid {
		return nil
	}
	return &value.Int64
}
