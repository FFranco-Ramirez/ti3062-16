import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock3,
  Cpu,
  HardDrive,
  Network,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react'
import {
  apiRequest,
  type MonitoringHistoryResponse,
  type MonitoringServer,
  type MonitoringServersResponse,
} from '../lib/api'
import './Monitoring.css'

function formatBytes(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  if (value < 1024) return `${value} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let size = value / 1024
  let unit = units[0]
  for (let index = 0; index < units.length - 1 && size >= 1024; index += 1) {
    size /= 1024
    unit = units[index + 1]
  }
  return `${size.toFixed(1)} ${unit}`
}

function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value.toFixed(1)}%`
}

function formatUptime(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  const days = Math.floor(value / 86400)
  const hours = Math.floor((value % 86400) / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  return days > 0 ? `${days} d ${hours} h` : `${hours} h ${minutes} min`
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Sin mediciones'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date)
}

function statusLabel(status: MonitoringServer['status']): string {
  switch (status) {
    case 'online': return 'En línea'
    case 'offline': return 'Sin conexión'
    case 'pending': return 'Esperando medición'
    default: return 'Sin configurar'
  }
}

function StatusIcon({ status }: { status: MonitoringServer['status'] }) {
  if (status === 'online') return <CheckCircle2 size={17} />
  if (status === 'offline') return <XCircle size={17} />
  return <AlertCircle size={17} />
}

function MetricBar({
  label,
  value,
  detail,
}: {
  label: string
  value: number | null | undefined
  detail: string
}) {
  const width = value === null || value === undefined
    ? 0
    : Math.max(0, Math.min(100, value))

  return (
    <div className="monitor-metric">
      <div className="monitor-metric-head">
        <span>{label}</span>
        <strong>{formatPercent(value)}</strong>
      </div>
      <div className="monitor-meter">
        <span style={{ width: `${width}%` }} />
      </div>
      <small>{detail}</small>
    </div>
  )
}

function CpuHistoryChart({ points }: { points: MonitoringHistoryResponse['points'] }) {
  const values = points
    .filter((point) => point.cpu_percent !== null)
    .map((point) => point.cpu_percent as number)

  if (values.length < 2) {
    return (
      <div className="monitor-chart-empty">
        <Activity size={22} />
        <strong>Aún no hay historial suficiente</strong>
        <span>El gráfico aparecerá cuando existan al menos dos mediciones reales de CPU.</span>
      </div>
    )
  }

  const coordinates = values.map((value, index) => {
    const x = 12 + (index / Math.max(values.length - 1, 1)) * 576
    const y = 112 - (Math.max(0, Math.min(100, value)) / 100) * 96
    return `${x},${y}`
  }).join(' ')

  return (
    <div className="monitor-chart-wrap">
      <svg className="monitor-chart-svg" viewBox="0 0 600 130" role="img" aria-label="Historial de uso de CPU">
        <line x1="12" y1="16" x2="588" y2="16" />
        <line x1="12" y1="64" x2="588" y2="64" />
        <line x1="12" y1="112" x2="588" y2="112" />
        <polyline points={coordinates} />
      </svg>
      <div className="monitor-chart-labels">
        <span>{formatDate(points[0]?.observed_at)}</span>
        <span>{formatDate(points[points.length - 1]?.observed_at)}</span>
      </div>
    </div>
  )
}

function ServerCard({
  server,
  selected,
  onSelect,
}: {
  server: MonitoringServer
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      className={`monitor-server-card ${selected ? 'selected' : ''}`}
      onClick={onSelect}
    >
      <div className="monitor-server-card-head">
        <div className="monitor-server-icon"><Server size={21} /></div>
        <span className={`monitor-status status-${server.status}`}>
          <StatusIcon status={server.status} />
          {statusLabel(server.status)}
        </span>
      </div>
      <strong className="monitor-server-name">{server.name}</strong>
      <span className="monitor-server-caption">
        {server.name === 'web-16' ? 'Servidor de aplicación' : 'Servidor de base de datos'}
      </span>
      <div className="monitor-server-summary">
        <span>CPU</span><strong>{formatPercent(server.cpu_percent)}</strong>
        <span>RAM</span><strong>{formatPercent(server.memory_percent)}</strong>
        <span>Disco</span><strong>{formatPercent(server.disk_percent)}</strong>
      </div>
      {server.error && <small className="monitor-server-error">{server.error}</small>}
    </button>
  )
}

export default function MonitoringPage() {
  const [servers, setServers] = useState<MonitoringServer[]>([])
  const [selectedServer, setSelectedServer] = useState('web-16')
  const [history, setHistory] = useState<MonitoringHistoryResponse['points']>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [historyLoading, setHistoryLoading] = useState(false)

  const loadServers = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    setRefreshing(true)
    try {
      const response = await apiRequest<MonitoringServersResponse>('/api/monitoring/servers')
      setServers(response.servers ?? [])
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo consultar el monitoreo.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true)
    try {
      const response = await apiRequest<MonitoringHistoryResponse>(
        `/api/monitoring/history?server=${encodeURIComponent(selectedServer)}&hours=24`,
      )
      setHistory(response.points ?? [])
    } catch {
      setHistory([])
    } finally {
      setHistoryLoading(false)
    }
  }, [selectedServer])

  useEffect(() => {
    void loadServers()
    const timer = window.setInterval(() => void loadServers(true), 15000)
    return () => window.clearInterval(timer)
  }, [loadServers])

  useEffect(() => {
    void loadHistory()
    const timer = window.setInterval(() => void loadHistory(), 30000)
    return () => window.clearInterval(timer)
  }, [loadHistory])

  const selected = servers.find((server) => server.name === selectedServer)
  const onlineCount = servers.filter((server) => server.status === 'online').length
  const configuredCount = servers.filter((server) => server.status !== 'not_configured').length

  return (
    <section className="monitor-page">
      <div className="workspace-header monitor-workspace-header">
        <div>
          <h1>Monitoreo de infraestructura</h1>
          <p>Estado y métricas obtenidas desde los servidores configurados.</p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="button-secondary"
            onClick={() => void loadServers()}
            disabled={refreshing}
          >
            <RefreshCw size={16} className={refreshing ? 'spin' : ''} />
            Actualizar
          </button>
        </div>
      </div>

      {error && <div className="monitor-alert"><AlertCircle size={18} />{error}</div>}

      <div className="monitor-source-note">
        <Activity size={17} />
        <span>Datos en vivo mediante Node Exporter. Si un servidor no está configurado o no responde, sus métricas se muestran como no disponibles.</span>
      </div>

      <div className="monitor-overview-strip">
        <div><span>Servidores definidos</span><strong>2</strong></div>
        <div><span>En línea</span><strong className="monitor-online-number">{onlineCount}</strong></div>
        <div><span>Con destino configurado</span><strong>{configuredCount} / 2</strong></div>
        <div><span>Actualización de pantalla</span><strong>15 s</strong></div>
      </div>

      {loading ? (
        <div className="monitor-loading">Consultando estado de los servidores…</div>
      ) : (
        <div className="monitor-server-grid">
          {servers.map((server) => (
            <ServerCard
              key={server.name}
              server={server}
              selected={selectedServer === server.name}
              onSelect={() => setSelectedServer(server.name)}
            />
          ))}
        </div>
      )}

      {selected && (
        <>
          <section className="panel monitor-detail-panel">
            <div className="panel-header">
              <div>
                <h2>Detalle de {selected.name}</h2>
                <p>Última lectura: {formatDate(selected.observed_at)}</p>
              </div>
              <span className={`monitor-status status-${selected.status}`}>
                <StatusIcon status={selected.status} />
                {statusLabel(selected.status)}
              </span>
            </div>

            {selected.status === 'online' ? (
              <div className="monitor-detail-grid">
                <MetricBar
                  label="Procesador (CPU)"
                  value={selected.cpu_percent}
                  detail="Uso calculado entre dos lecturas consecutivas del contador de CPU."
                />
                <MetricBar
                  label="Memoria RAM"
                  value={selected.memory_percent}
                  detail={`${formatBytes(selected.memory_used_bytes)} usados de ${formatBytes(selected.memory_total_bytes)}.`}
                />
                <MetricBar
                  label="Almacenamiento raíz"
                  value={selected.disk_percent}
                  detail={`${formatBytes(selected.disk_used_bytes)} usados de ${formatBytes(selected.disk_total_bytes)}.`}
                />
                <div className="monitor-metric monitor-metric-plain">
                  <div className="monitor-metric-head"><span>Tiempo activo</span><strong>{formatUptime(selected.uptime_seconds)}</strong></div>
                  <small>Desde el último arranque del sistema operativo.</small>
                </div>
                <div className="monitor-metric monitor-metric-plain">
                  <div className="monitor-metric-head"><span>Carga promedio (1 min)</span><strong>{selected.load1?.toFixed(2) ?? '—'}</strong></div>
                  <small>Promedio de carga reportado por Linux.</small>
                </div>
                <div className="monitor-metric monitor-metric-plain">
                  <div className="monitor-metric-head"><span>Red recibida / enviada</span><strong>{formatBytes(selected.network_rx_bytes_total)} / {formatBytes(selected.network_tx_bytes_total)}</strong></div>
                  <small>Contadores acumulados desde el último arranque.</small>
                </div>
              </div>
            ) : (
              <div className="monitor-not-configured">
                <AlertCircle size={24} />
                <strong>{statusLabel(selected.status)}</strong>
                <span>{selected.error || 'Todavía no hay una lectura válida para este servidor.'}</span>
                <small>Las métricas aparecerán cuando Node Exporter esté instalado y la URL del servidor esté configurada en el backend.</small>
              </div>
            )}
          </section>

          <section className="panel monitor-history-panel">
            <div className="panel-header">
              <div>
                <h2>Historial de CPU · últimas 24 horas</h2>
                <p>{selectedServer} · mediciones persistidas en PostgreSQL</p>
              </div>
              <span className="monitor-history-count">{history.length} lecturas</span>
            </div>
            {historyLoading ? (
              <div className="monitor-loading">Cargando historial…</div>
            ) : (
              <CpuHistoryChart points={history} />
            )}
          </section>
        </>
      )}
    </section>
  )
}
