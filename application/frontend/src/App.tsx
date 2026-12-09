
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react'

import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Eye,
  EyeOff,
  FileClock,
  FileText,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'

import {
  apiRequest,
  ApiError,
  type Incident,
  type IncidentStatus,
  type Priority,
  type IncidentPayload,
  type IncidentListResponse,
  type HistoryEntry,
  type HistoryResponse,
  type LoginResponse,
  type MeResponse,
  type Session,
} from './lib/api'

import MonitoringPage from './pages/MonitoringPage'
import ReportsPage from './pages/ReportsPage'

import './App.css'
import './Dashboard.css'

type Page = 'overview' | 'incidents' | 'monitoring' | 'reports'

interface IncidentFormValues {
  title: string
  description: string
  category: string
  impact: Priority
  urgency: Priority
  priority: Priority
  status: IncidentStatus
  reported_by_name: string
  reported_by_email: string
}

const STATUS_LABELS: Record<IncidentStatus, string> = {
  new: 'Nuevo',
  assigned: 'Asignado',
  in_progress: 'En progreso',
  resolved: 'Resuelto',
  closed: 'Cerrado',
}

const PRIORITY_LABELS: Record<Priority, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
  critical: 'Crítica',
}

function emptyIncidentForm(): IncidentFormValues {
  return {
    title: '',
    description: '',
    category: '',
    impact: 'medium',
    urgency: 'medium',
    priority: 'medium',
    status: 'new',
    reported_by_name: '',
    reported_by_email: '',
  }
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message
  }

  if (
    error instanceof TypeError ||
    (error instanceof Error &&
      error.message.toLowerCase().includes('fetch'))
  ) {
    return 'No se pudo conectar con la API. Comprueba que el servidor Go esté funcionando.'
  }

  return error instanceof Error
    ? error.message
    : 'Ha ocurrido un error inesperado.'
}

function formatDate(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return '—'
  }

  return new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function LoginScreen({
  onLogin,
  initialError,
}: {
  onLogin: (email: string, password: string) => Promise<void>
  initialError: string
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initialError)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')

    try {
      await onLogin(email, password)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-shell">
      <section className="brand-panel">
        <header className="brand-top">
          <div className="brand-mark">
            <Activity size={23} />
          </div>
          <span className="brand-name">CloudOps</span>
          <span className="brand-divider" />
          <span className="brand-caption">
            INCIDENT MANAGEMENT
          </span>
        </header>

        <div className="brand-content">
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            PLATAFORMA DE OPERACIONES TI
          </div>

          <h1>
            Los incidentes,
            <br />
            <span>bajo control.</span>
          </h1>

          <p className="brand-description">
            Centraliza la gestión, coordina la respuesta y
            mantén cada acción trazable en un solo lugar.
          </p>

          <div className="operation-card">
            <div className="operation-card-head">
              <span>GESTIÓN OPERACIONAL</span>
              <span className="internal-label">
                ENTORNO INTERNO
              </span>
            </div>

            <div className="operation-main">
              <div className="operation-icon">
                <ShieldCheck size={25} />
              </div>

              <div className="operation-text">
                <strong>Respuesta coordinada</strong>
                <span>Seguimiento de principio a fin</span>
              </div>

              <ArrowRight className="operation-arrow" size={19} />
            </div>

            <div className="operation-rule" />

            <div className="operation-foot">
              <div className="mini-stat">
                <Server size={19} />
                <div>
                  <strong>Incidentes</strong>
                  <span>Registro y seguimiento</span>
                </div>
              </div>

              <div className="mini-stat">
                <ShieldCheck size={19} />
                <div>
                  <strong>Auditoría</strong>
                  <span>Historial de acciones</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <footer className="brand-footer">
          <span>© 2026 CloudOps</span>
          <span>GESTIÓN DE INCIDENTES TI</span>
        </footer>
      </section>

      <section className="form-panel">
        <div className="form-wrap">
          <div className="mobile-brand">
            <div className="brand-mark">
              <Activity size={22} />
            </div>
            <span className="brand-name">CloudOps</span>
          </div>

          <div className="form-heading">
            <div className="form-icon">
              <LockKeyhole size={23} />
            </div>

            <p className="form-overline">
              ACCESO A LA PLATAFORMA
            </p>

            <h2>Iniciar sesión</h2>

            <p className="form-subtitle">
              Ingresa con tus credenciales para continuar.
            </p>
          </div>

          <form onSubmit={submit}>
            <div className="field-group">
              <label htmlFor="email">
                Correo electrónico
              </label>

              <div className="input-wrap">
                <Mail size={19} />

                <input
                  id="email"
                  type="email"
                  placeholder="usuario@empresa.cl"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    setError('')
                  }}
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="password">
                Contraseña
              </label>

              <div className="input-wrap">
                <LockKeyhole size={19} />

                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Ingresa tu contraseña"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    setError('')
                  }}
                  autoComplete="current-password"
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={
                    showPassword
                      ? 'Ocultar contraseña'
                      : 'Mostrar contraseña'
                  }
                >
                  {showPassword
                    ? <EyeOff size={19} />
                    : <Eye size={19} />}
                </button>
              </div>
            </div>

            <div className="access-note">
              <ShieldCheck size={18} />
              <span>
                Acceso exclusivo para administradores y técnicos TI.
              </span>
            </div>

            <button
              type="submit"
              className="submit-button"
              disabled={busy}
            >
              {busy ? 'Validando acceso...' : 'Ingresar a CloudOps'}
              <ArrowRight size={19} />
            </button>

            {error && (
              <div
                className="form-notice is-error"
                role="alert"
              >
                {error}
              </div>
            )}
          </form>

          <p className="help-copy">
            ¿Problemas para acceder? Solicita asistencia al
            administrador de la plataforma.
          </p>

          <div className="form-bottom">
            <span>
              <LockKeyhole size={13} />
              PORTAL INTERNO
            </span>
            <span>VERSIÓN 0.2</span>
          </div>
        </div>
      </section>
    </main>
  )
}

function StatusBadge({ status }: { status: IncidentStatus }) {
  return (
    <span className={`status-badge status-${status}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}

function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`priority-badge priority-${priority}`}>
      {PRIORITY_LABELS[priority]}
    </span>
  )
}

function IncidentTable({
  items,
  compact = false,
  canDelete,
  onEdit,
  onHistory,
  onDelete,
}: {
  items: Incident[]
  compact?: boolean
  canDelete: boolean
  onEdit: (incident: Incident) => void
  onHistory: (incident: Incident) => void
  onDelete: (incident: Incident) => void
}) {
  if (items.length === 0) {
    return (
      <div className="empty-state">
        <ClipboardList size={30} />
        <strong>No hay incidentes para mostrar</strong>
        <span>
          Cuando se registren incidentes aparecerán en esta sección.
        </span>
      </div>
    )
  }

  return (
    <div className="table-scroll">
      <table className="incident-table">
        <thead>
          <tr>
            <th>Incidente</th>
            <th>Prioridad</th>
            <th>Estado</th>
            <th>Reportado por</th>
            <th>Asignación</th>
            <th>Fecha</th>
            <th>Acciones</th>
          </tr>
        </thead>

        <tbody>
          {items.map((incident) => (
            <tr key={incident.id}>
              <td>
                <div className="incident-title-cell">
                  <strong>#{incident.id} · {incident.title}</strong>
                  <span>{incident.category}</span>
                </div>
              </td>

              <td>
                <PriorityBadge priority={incident.priority} />
              </td>

              <td>
                <StatusBadge status={incident.status} />
              </td>

              <td>{incident.reported_by_name}</td>

              <td>
                {incident.assigned_to_user_id
                  ? `Usuario #${incident.assigned_to_user_id}`
                  : 'Sin asignar'}
              </td>

              <td className="date-cell">
                {formatDate(incident.created_at)}
              </td>

              <td>
                <div className="table-actions">
                  <button
                    type="button"
                    className="icon-button"
                    title="Ver historial"
                    onClick={() => onHistory(incident)}
                  >
                    <FileClock size={17} />
                  </button>

                  {!compact && (
                    <button
                      type="button"
                      className="icon-button"
                      title="Editar incidente"
                      onClick={() => onEdit(incident)}
                    >
                      <Pencil size={16} />
                    </button>
                  )}

                  {!compact && canDelete && (
                    <button
                      type="button"
                      className="icon-button danger-icon"
                      title="Eliminar incidente"
                      onClick={() => onDelete(incident)}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [connectionError, setConnectionError] = useState('')

  const [page, setPage] = useState<Page>(() => new URLSearchParams(window.location.search).get('view') === 'monitoring' ? 'monitoring' : 'overview')

  const [incidents, setIncidents] = useState<Incident[]>([])
  const [loadingIncidents, setLoadingIncidents] = useState(false)
  const [incidentError, setIncidentError] = useState('')
  const [incidentNotice, setIncidentNotice] = useState('')

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editingIncident, setEditingIncident] =
    useState<Incident | null>(null)
  const [form, setForm] =
    useState<IncidentFormValues>(emptyIncidentForm())
  const [saving, setSaving] = useState(false)

  const [historyIncident, setHistoryIncident] =
    useState<Incident | null>(null)
  const [historyEntries, setHistoryEntries] =
    useState<HistoryEntry[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)

  const [logoutLoading, setLogoutLoading] = useState(false)

  // Recuperar una sesión existente al abrir la aplicación.
  useEffect(() => {
    let active = true

    async function restoreSession() {
      try {
        const response = await apiRequest<MeResponse>(
          '/api/auth/me',
        )

        if (active) {
          setSession({
            user: response.user,
            csrfToken: response.csrf_token,
          })
        }
      } catch (error) {
        if (
          active &&
          !(error instanceof ApiError && error.status === 401)
        ) {
          setConnectionError(getErrorMessage(error))
        }
      } finally {
        if (active) {
          setCheckingSession(false)
        }
      }
    }

    void restoreSession()

    return () => {
      active = false
    }
  }, [])

  async function handleLogin(email: string, password: string) {
    const response = await apiRequest<LoginResponse>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      },
    )

    setSession({
      user: response.user,
      csrfToken: response.csrf_token,
    })

    setConnectionError('')
    setIncidentError('')
  }

  // Consultar los últimos 100 incidentes.
  const loadIncidents = useCallback(async () => {
    if (!session) return

    setLoadingIncidents(true)
    setIncidentError('')

    try {
      const response = await apiRequest<IncidentListResponse>(
        '/api/incidents?limit=100',
      )

      setIncidents(response.items ?? [])
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSession(null)
      } else {
        setIncidentError(getErrorMessage(error))
      }
    } finally {
      setLoadingIncidents(false)
    }
  }, [session])

  useEffect(() => {
    if (!session) return

    const timer = window.setTimeout(() => {
      void loadIncidents()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [session, loadIncidents])

  function openCreateForm() {
    setPage('incidents')
    setEditingIncident(null)
    setForm(emptyIncidentForm())
    setFormOpen(true)
    setIncidentError('')
    setIncidentNotice('')
  }

  function openEditForm(incident: Incident) {
    setPage('incidents')
    setEditingIncident(incident)

    setForm({
      title: incident.title,
      description: incident.description,
      category: incident.category,
      impact: incident.impact,
      urgency: incident.urgency,
      priority: incident.priority,
      status: incident.status,
      reported_by_name: incident.reported_by_name,
      reported_by_email: incident.reported_by_email ?? '',
    })

    setFormOpen(true)
    setIncidentError('')
    setIncidentNotice('')
  }

  function updateForm<K extends keyof IncidentFormValues>(
    key: K,
    value: IncidentFormValues[K],
  ) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }))
  }

  async function handleSaveIncident(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (!session) return

    setSaving(true)
    setIncidentError('')
    setIncidentNotice('')

    const payload: IncidentPayload = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category.trim(),
      impact: form.impact,
      urgency: form.urgency,
      priority: form.priority,
      reported_by_name: form.reported_by_name.trim(),
      reported_by_email: form.reported_by_email.trim(),
    }

    if (editingIncident) {
      payload.status = form.status
    }

    try {
      await apiRequest<Incident>(
        editingIncident
          ? `/api/incidents/${editingIncident.id}`
          : '/api/incidents',
        {
          method: editingIncident ? 'PUT' : 'POST',
          headers: {
            'X-CSRF-Token': session.csrfToken,
          },
          body: JSON.stringify(payload),
        },
      )

      setFormOpen(false)
      setEditingIncident(null)

      setIncidentNotice(
        editingIncident
          ? 'El incidente se actualizó correctamente.'
          : 'El incidente se registró correctamente.',
      )

      await loadIncidents()
    } catch (error) {
      setIncidentError(getErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteIncident(incident: Incident) {
    if (!session || session.user.role !== 'admin') return

    const confirmed = window.confirm(
      `¿Deseas eliminar el incidente #${incident.id}?\n\nLa eliminación será lógica y quedará registrada en el historial.`,
    )

    if (!confirmed) return

    setIncidentError('')
    setIncidentNotice('')

    try {
      await apiRequest<void>(
        `/api/incidents/${incident.id}`,
        {
          method: 'DELETE',
          headers: {
            'X-CSRF-Token': session.csrfToken,
          },
        },
      )

      if (historyIncident?.id === incident.id) {
        setHistoryIncident(null)
      }

      setIncidentNotice('Incidente eliminado correctamente.')
      await loadIncidents()
    } catch (error) {
      setIncidentError(getErrorMessage(error))
    }
  }

  async function openHistory(incident: Incident) {
    setHistoryIncident(incident)
    setHistoryEntries([])
    setHistoryLoading(true)
    setIncidentError('')

    try {
      const response = await apiRequest<HistoryResponse>(
        `/api/incidents/${incident.id}/history`,
      )

      setHistoryEntries(response.items ?? [])
    } catch (error) {
      setIncidentError(getErrorMessage(error))
    } finally {
      setHistoryLoading(false)
    }
  }

  async function handleLogout() {
    if (!session) return

    setLogoutLoading(true)

    try {
      await apiRequest<void>('/api/auth/logout', {
        method: 'POST',
        headers: {
          'X-CSRF-Token': session.csrfToken,
        },
      })

      setSession(null)
      setIncidents([])
      setHistoryIncident(null)
      setPage('overview')
    } catch (error) {
      setIncidentError(getErrorMessage(error))
    } finally {
      setLogoutLoading(false)
    }
  }

  const filteredIncidents = useMemo(() => {
    const term = search.trim().toLowerCase()

    return incidents.filter((incident) => {
      const matchesStatus =
        !statusFilter || incident.status === statusFilter

      const matchesSearch =
        !term ||
        incident.title.toLowerCase().includes(term) ||
        incident.description.toLowerCase().includes(term) ||
        incident.category.toLowerCase().includes(term) ||
        incident.reported_by_name.toLowerCase().includes(term) ||
        String(incident.id).includes(term)

      return matchesStatus && matchesSearch
    })
  }, [incidents, search, statusFilter])

  const metrics = useMemo(() => ({
    total: incidents.length,
    new: incidents.filter((i) => i.status === 'new').length,
    assigned: incidents.filter((i) => i.status === 'assigned').length,
    inProgress: incidents.filter(
      (i) => i.status === 'in_progress',
    ).length,
    critical: incidents.filter(
      (i) => i.priority === 'critical',
    ).length,
    resolved: incidents.filter(
      (i) => i.status === 'resolved' || i.status === 'closed',
    ).length,
  }), [incidents])

  const priorityCounts: { value: Priority; count: number }[] = [
    {
      value: 'critical',
      count: incidents.filter((i) => i.priority === 'critical').length,
    },
    {
      value: 'high',
      count: incidents.filter((i) => i.priority === 'high').length,
    },
    {
      value: 'medium',
      count: incidents.filter((i) => i.priority === 'medium').length,
    },
    {
      value: 'low',
      count: incidents.filter((i) => i.priority === 'low').length,
    },
  ]

  if (checkingSession) {
    return (
      <div className="session-loading">
        <div className="loading-mark">
          <Activity size={28} />
        </div>
        <strong>CloudOps</strong>
        <span>Verificando sesión segura...</span>
      </div>
    )
  }

  if (!session) {
    return (
      <LoginScreen
        key={connectionError}
        onLogin={handleLogin}
        initialError={connectionError}
      />
    )
  }

  const isAdmin = session.user.role === 'admin'
  const roleName = isAdmin ? 'Administrador' : 'Técnico TI'

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark">
            <Activity size={22} />
          </div>
          <div>
            <strong>CloudOps</strong>
            <span>INCIDENT MANAGEMENT</span>
          </div>
        </div>

        <div className="sidebar-section-label">
          PLATAFORMA
        </div>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`nav-item ${page === 'overview' ? 'active' : ''}`}
            onClick={() => setPage('overview')}
          >
            <LayoutDashboard size={19} />
            Resumen operativo
          </button>

          <button
            type="button"
            className={`nav-item ${page === 'monitoring' ? 'active' : ''}`}
            onClick={() => setPage('monitoring')}
          >
            <Activity size={19} />
            Monitoreo de infraestructura
          </button>

          <button
            type="button"
            className={`nav-item ${page === 'reports' ? 'active' : ''}`}
            onClick={() => setPage('reports')}
          >
            <FileText size={19} />
            Informes con IA
          </button>
          <button
            type="button"
            className={`nav-item ${page === 'incidents' ? 'active' : ''}`}
            onClick={() => setPage('incidents')}
          >
            <ClipboardList size={19} />
            Incidentes
            <span className="nav-count">{incidents.length}</span>
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-secure">
            <span />
            SESIÓN AUTENTICADA
          </div>
          <p>CloudOps · Gestión de incidentes TI</p>
          <small>Versión 0.2 · Desarrollo</small>
        </div>
      </aside>

      <main className="app-main">
        <header className="topbar">
          <div className="breadcrumb">
            CloudOps <span>/</span>
            {page === 'overview'
              ? 'Resumen operativo'
              : page === 'monitoring'
                ? 'Monitoreo de infraestructura'
                : page === 'reports'
                  ? 'Informes con IA'
                  : 'Gestión de incidentes'}
          </div>

          <div className="topbar-user">
            <div className="user-avatar">
              {initials(session.user.full_name)}
            </div>

            <div className="user-meta">
              <strong>{session.user.full_name}</strong>
              <span>{roleName}</span>
            </div>

            <button
              type="button"
              className="logout-button"
              onClick={() => void handleLogout()}
              disabled={logoutLoading}
              title="Cerrar sesión"
            >
              <LogOut size={17} />
              <span>{logoutLoading ? 'Saliendo...' : 'Salir'}</span>
            </button>
          </div>
        </header>

        <div className="workspace">
          {page === 'monitoring' ? (
            <MonitoringPage />
          ) : page === 'reports' ? (
            <ReportsPage session={session} />
          ) : page === 'overview' ? (
            <>
              <div className="workspace-header">
                <div>
                  <h1>Resumen operativo</h1>
                  <p>
                    Estado general de la gestión de incidentes.
                  </p>
                </div>

                <div className="header-actions">
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={() => void loadIncidents()}
                    disabled={loadingIncidents}
                  >
                    <RefreshCw
                      size={16}
                      className={loadingIncidents ? 'spin' : ''}
                    />
                    Actualizar
                  </button>

                  <button
                    type="button"
                    className="button-primary"
                    onClick={openCreateForm}
                  >
                    <Plus size={17} />
                    Nuevo incidente
                  </button>
                </div>
              </div>

              {incidentError && (
                <div className="alert-message error-message" role="alert">
                  <AlertTriangle size={18} />
                  {incidentError}
                </div>
              )}

              <section className="metrics-strip">
                <div className="metric-item">
                  <span>Registros consultados</span>
                  <strong>{loadingIncidents ? '—' : metrics.total}</strong>
                </div>

                <div className="metric-item">
                  <span>Nuevos</span>
                  <strong>{metrics.new}</strong>
                </div>

                <div className="metric-item">
                  <span>Asignados</span>
                  <strong>{metrics.assigned}</strong>
                </div>

                <div className="metric-item">
                  <span>En progreso</span>
                  <strong>{metrics.inProgress}</strong>
                </div>

                <div className="metric-item">
                  <span>Críticos</span>
                  <strong className="critical-number">
                    {metrics.critical}
                  </strong>
                </div>

                <div className="metric-item">
                  <span>Resueltos / cerrados</span>
                  <strong>{metrics.resolved}</strong>
                </div>
              </section>

              <p className="data-note">
                Indicadores calculados sobre los últimos 100 registros
                devueltos por la API, no sobre un total histórico.
              </p>

              <div className="dashboard-grid">
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Incidentes recientes</h2>
                      <p>Últimos registros ingresados al sistema</p>
                    </div>

                    <button
                      type="button"
                      className="button-link"
                      onClick={() => setPage('incidents')}
                    >
                      Ver todos
                      <ArrowRight size={16} />
                    </button>
                  </div>

                  {loadingIncidents ? (
                    <div className="table-loading">
                      <div />
                      <div />
                      <div />
                    </div>
                  ) : (
                    <IncidentTable
                      items={incidents.slice(0, 5)}
                      compact
                      canDelete={false}
                      onEdit={openEditForm}
                      onHistory={openHistory}
                      onDelete={handleDeleteIncident}
                    />
                  )}
                </section>

                <section className="panel priority-panel">
                  <div className="panel-header">
                    <div>
                      <h2>Prioridades</h2>
                      <p>Distribución de los registros consultados</p>
                    </div>
                  </div>

                  <div className="priority-list">
                    {priorityCounts.map(({ value, count }) => (
                      <div className="priority-line" key={value}>
                        <div className="priority-line-head">
                          <span>{PRIORITY_LABELS[value]}</span>
                          <strong>{count}</strong>
                        </div>

                        <div className="priority-track">
                          <span
                            className={`priority-fill fill-${value}`}
                            style={{
                              width: `${metrics.total
                                ? (count / metrics.total) * 100
                                : 0
                                }%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="priority-foot">
                    <Clock3 size={16} />
                    Datos actualizados desde PostgreSQL.
                  </div>
                </section>
              </div>
            </>
          ) : (
            <>
              <div className="workspace-header">
                <div>
                  <h1>Gestión de incidentes</h1>
                  <p>
                    Registra, consulta, actualiza y realiza seguimiento.
                  </p>
                </div>

                <div className="header-actions">
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={() => void loadIncidents()}
                    disabled={loadingIncidents}
                  >
                    <RefreshCw size={16} />
                    Actualizar
                  </button>

                  <button
                    type="button"
                    className="button-primary"
                    onClick={openCreateForm}
                  >
                    <Plus size={17} />
                    Nuevo incidente
                  </button>
                </div>
              </div>

              {incidentError && (
                <div className="alert-message error-message" role="alert">
                  <AlertTriangle size={18} />
                  {incidentError}
                </div>
              )}

              {incidentNotice && (
                <div className="alert-message success-message" role="status">
                  <CheckCircle2 size={18} />
                  {incidentNotice}
                </div>
              )}

              {formOpen && (
                <section className="editor-panel">
                  <div className="panel-header editor-heading">
                    <div>
                      <h2>
                        {editingIncident
                          ? `Editar incidente #${editingIncident.id}`
                          : 'Registrar nuevo incidente'}
                      </h2>
                      <p>
                        Completa la información para guardar el registro.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => {
                        setFormOpen(false)
                        setEditingIncident(null)
                      }}
                      aria-label="Cerrar formulario"
                    >
                      <X size={19} />
                    </button>
                  </div>

                  <form onSubmit={handleSaveIncident}>
                    <div className="form-grid">
                      <label className="form-field wide-field">
                        <span>Título del incidente *</span>
                        <input
                          value={form.title}
                          onChange={(e) =>
                            updateForm('title', e.target.value)
                          }
                          maxLength={160}
                          required
                          placeholder="Ej. Interrupción del servidor principal"
                        />
                      </label>

                      <label className="form-field wide-field">
                        <span>Descripción *</span>
                        <textarea
                          value={form.description}
                          onChange={(e) =>
                            updateForm('description', e.target.value)
                          }
                          rows={3}
                          required
                          placeholder="Describe el problema y sus efectos..."
                        />
                      </label>

                      <label className="form-field">
                        <span>Categoría *</span>
                        <input
                          value={form.category}
                          onChange={(e) =>
                            updateForm('category', e.target.value)
                          }
                          maxLength={60}
                          required
                          placeholder="Ej. Hardware, software, red"
                        />
                      </label>

                      <label className="form-field">
                        <span>Prioridad *</span>
                        <select
                          value={form.priority}
                          onChange={(e) =>
                            updateForm(
                              'priority',
                              e.target.value as Priority,
                            )
                          }
                        >
                          <option value="low">Baja</option>
                          <option value="medium">Media</option>
                          <option value="high">Alta</option>
                          <option value="critical">Crítica</option>
                        </select>
                      </label>

                      <label className="form-field">
                        <span>Impacto *</span>
                        <select
                          value={form.impact}
                          onChange={(e) =>
                            updateForm(
                              'impact',
                              e.target.value as Priority,
                            )
                          }
                        >
                          <option value="low">Bajo</option>
                          <option value="medium">Medio</option>
                          <option value="high">Alto</option>
                          <option value="critical">Crítico</option>
                        </select>
                      </label>

                      <label className="form-field">
                        <span>Urgencia *</span>
                        <select
                          value={form.urgency}
                          onChange={(e) =>
                            updateForm(
                              'urgency',
                              e.target.value as Priority,
                            )
                          }
                        >
                          <option value="low">Baja</option>
                          <option value="medium">Media</option>
                          <option value="high">Alta</option>
                          <option value="critical">Crítica</option>
                        </select>
                      </label>

                      {editingIncident && (
                        <label className="form-field">
                          <span>Estado *</span>
                          <select
                            value={form.status}
                            onChange={(e) =>
                              updateForm(
                                'status',
                                e.target.value as IncidentStatus,
                              )
                            }
                          >
                            <option value="new">Nuevo</option>
                            <option value="assigned">Asignado</option>
                            <option value="in_progress">En progreso</option>
                            <option value="resolved">Resuelto</option>
                            <option value="closed">Cerrado</option>
                          </select>
                        </label>
                      )}

                      <label className="form-field">
                        <span>Nombre del informante *</span>
                        <input
                          value={form.reported_by_name}
                          onChange={(e) =>
                            updateForm('reported_by_name', e.target.value)
                          }
                          maxLength={120}
                          required
                          placeholder="Nombre completo"
                        />
                      </label>

                      <label className="form-field">
                        <span>Correo del informante</span>
                        <input
                          type="email"
                          value={form.reported_by_email}
                          onChange={(e) =>
                            updateForm('reported_by_email', e.target.value)
                          }
                          maxLength={255}
                          placeholder="correo@empresa.cl"
                        />
                      </label>
                    </div>

                    <div className="form-actions">
                      <button
                        type="button"
                        className="button-secondary"
                        onClick={() => {
                          setFormOpen(false)
                          setEditingIncident(null)
                        }}
                      >
                        Cancelar
                      </button>

                      <button
                        type="submit"
                        className="button-primary"
                        disabled={saving}
                      >
                        {saving
                          ? 'Guardando...'
                          : editingIncident
                            ? 'Guardar cambios'
                            : 'Registrar incidente'}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              <section className="panel table-panel">
                <div className="table-toolbar">
                  <div className="search-control">
                    <Search size={18} />
                    <input
                      type="search"
                      placeholder="Buscar por título, ID, categoría o informante..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>

                  <select
                    className="filter-select"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filtrar por estado"
                  >
                    <option value="">Todos los estados</option>
                    <option value="new">Nuevos</option>
                    <option value="assigned">Asignados</option>
                    <option value="in_progress">En progreso</option>
                    <option value="resolved">Resueltos</option>
                    <option value="closed">Cerrados</option>
                  </select>

                  <span className="result-count">
                    {filteredIncidents.length} resultados
                  </span>
                </div>

                {loadingIncidents ? (
                  <div className="table-loading">
                    <div />
                    <div />
                    <div />
                  </div>
                ) : (
                  <IncidentTable
                    items={filteredIncidents}
                    canDelete={isAdmin}
                    onEdit={openEditForm}
                    onHistory={openHistory}
                    onDelete={handleDeleteIncident}
                  />
                )}
              </section>

              {historyIncident && (
                <section className="panel history-panel">
                  <div className="panel-header">
                    <div>
                      <h2>
                        Historial del incidente #{historyIncident.id}
                      </h2>
                      <p>{historyIncident.title}</p>
                    </div>

                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setHistoryIncident(null)}
                      aria-label="Cerrar historial"
                    >
                      <X size={19} />
                    </button>
                  </div>

                  {historyLoading ? (
                    <div className="table-loading">
                      <div />
                      <div />
                    </div>
                  ) : historyEntries.length === 0 ? (
                    <div className="empty-state">
                      <FileClock size={28} />
                      <strong>Sin eventos disponibles</strong>
                      <span>
                        No hay registros de historial para mostrar.
                      </span>
                    </div>
                  ) : (
                    <div className="history-list">
                      {historyEntries.map((entry) => (
                        <article
                          className="history-entry"
                          key={entry.id}
                        >
                          <span className="history-dot" />

                          <div>
                            <strong>
                              {entry.event_type === 'created'
                                ? 'Incidente creado'
                                : entry.event_type === 'updated'
                                  ? 'Incidente actualizado'
                                  : entry.event_type === 'deleted'
                                    ? 'Incidente eliminado'
                                    : entry.event_type}
                            </strong>

                            {entry.summary && (
                              <p>{entry.summary}</p>
                            )}

                            <span>
                              {formatDate(entry.created_at)}
                              {' · '}
                              {entry.actor_user_id
                                ? `Usuario #${entry.actor_user_id}`
                                : 'Sistema'}
                            </span>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}

export default App
