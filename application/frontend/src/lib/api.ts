
export type UserRole = 'admin' | 'technician'

export type IncidentStatus =
    | 'new'
    | 'assigned'
    | 'in_progress'
    | 'resolved'
    | 'closed'

export type Priority = 'low' | 'medium' | 'high' | 'critical'

export interface AuthUser {
    id: number
    full_name: string
    email: string
    role: UserRole
}

export interface Session {
    user: AuthUser
    csrfToken: string
}

export interface LoginResponse {
    message: string
    user: AuthUser
    csrf_token: string
}

export interface MeResponse {
    user: AuthUser
    csrf_token: string
}

export interface Incident {
    id: number
    title: string
    description: string
    category: string
    impact: Priority
    urgency: Priority
    priority: Priority
    status: IncidentStatus
    reported_by_name: string
    reported_by_email?: string
    assigned_to_user_id?: number
    created_at: string
    updated_at: string
    resolved_at?: string
}

export interface IncidentPayload {
    title: string
    description: string
    category: string
    impact: Priority
    urgency: Priority
    priority: Priority
    status?: IncidentStatus
    reported_by_name: string
    reported_by_email: string
}

export interface IncidentListResponse {
    items: Incident[]
    count: number
}

export interface HistoryEntry {
    id: number
    actor_user_id?: number
    event_type: string
    summary?: string
    previous_values?: unknown
    new_values?: unknown
    created_at: string
}

export interface HistoryResponse {
    items: HistoryEntry[]
    count: number
}


export class ApiError extends Error {
    public status: number

    constructor(message: string, status: number) {
        super(message)
        this.name = 'ApiError'
        this.status = status
    }
}


export async function apiRequest<T>(
    path: string,
    options: RequestInit = {},
): Promise<T> {
    const headers = new Headers(options.headers)

    if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json')
    }

    const response = await fetch(path, {
        ...options,
        headers,
        credentials: 'include',
    })

    const raw = await response.text()

    let data: unknown = null

    if (raw) {
        try {
            data = JSON.parse(raw)
        } catch {
            data = raw
        }
    }

    if (!response.ok) {
        const message =
            data &&
                typeof data === 'object' &&
                'error' in data
                ? String((data as { error: unknown }).error)
                : `Error de comunicación: ${response.status}`

        throw new ApiError(message, response.status)
    }

    return data as T
}
export interface MonitoringServer {
    name: 'web-16' | 'bd-16'
    status: 'online' | 'offline' | 'pending' | 'not_configured'
    observed_at?: string | null
    last_seen?: string | null
    cpu_percent: number | null
    memory_total_bytes: number | null
    memory_used_bytes: number | null
    memory_percent: number | null
    disk_total_bytes: number | null
    disk_used_bytes: number | null
    disk_percent: number | null
    network_rx_bytes_total: number | null
    network_tx_bytes_total: number | null
    load1: number | null
    uptime_seconds: number | null
    error?: string
}

export interface MonitoringServersResponse {
    servers: MonitoringServer[]
    poll_interval_seconds: number
}

export interface MonitoringHistoryPoint {
    observed_at: string
    cpu_percent: number | null
    memory_percent: number | null
    disk_percent: number | null
}

export interface MonitoringHistoryResponse {
    server: 'web-16' | 'bd-16'
    hours: number
    points: MonitoringHistoryPoint[]
}

