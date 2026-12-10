
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
    Activity,
    ArrowLeft,
    BadgeCheck,
    CircleAlert,
    CirclePlus,
    LogOut,
    Pencil,
    RefreshCw,
    Search,
    ShieldCheck,
    UserRound,
    UserX,
    Users,
    X,
} from 'lucide-react'
import '../index.css'

type Role = 'admin' | 'technician'

type AuthUser = {
    id: number
    full_name: string
    email: string
    role: Role
}

type User = AuthUser & {
    is_active: boolean
    created_at: string
    updated_at: string
}

type SessionPayload = {
    user: AuthUser
    csrf_token: string
}

type UsersPayload = {
    count: number
    items: User[]
}

type UserForm = {
    id?: number
    full_name: string
    email: string
    password: string
    role: Role
    is_active: boolean
}

type Screen = 'loading' | 'login' | 'ready' | 'forbidden' | 'error'

async function apiRequest<T>(
    path: string,
    init: RequestInit = {},
    csrfToken?: string,
): Promise<T> {
    const method = (init.method ?? 'GET').toUpperCase()
    const headers = new Headers(init.headers)

    headers.set('Accept', 'application/json')

    if (init.body) {
        headers.set('Content-Type', 'application/json')
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
        headers.set('X-CSRF-Token', csrfToken)
    }

    const response = await fetch(path, {
        ...init,
        headers,
        credentials: 'same-origin',
    })

    const raw = await response.text()
    let payload: unknown = null

    if (raw) {
        try {
            payload = JSON.parse(raw)
        } catch {
            payload = raw
        }
    }

    if (!response.ok) {
        const message =
            payload &&
                typeof payload === 'object' &&
                'error' in payload
                ? String((payload as { error: unknown }).error)
                : `Solicitud fallida (${response.status})`

        throw new Error(`${response.status}|${message}`)
    }

    return payload as T
}

function errorStatus(error: unknown): number | null {
    if (!(error instanceof Error)) return null
    const match = /^(\d{3})\|/.exec(error.message)
    return match ? Number(match[1]) : null
}

function errorMessage(error: unknown): string {
    if (!(error instanceof Error)) return 'Ocurrió un error inesperado.'
    return error.message.replace(/^\d{3}\|/, '')
}

const inputClass =
    'mt-1 w-full rounded-xl border border-slate-700 bg-[#091321] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20'

const primaryButton =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-[#08202b] transition hover:bg-cyan-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-50'

const secondaryButton =
    'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#132238] px-3 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-[#1b3049] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50'

function AdminUsers() {
    const [screen, setScreen] = useState<Screen>('loading')
    const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
    const [csrfToken, setCsrfToken] = useState('')

    const [users, setUsers] = useState<User[]>([])
    const [loadingUsers, setLoadingUsers] = useState(false)
    const [saving, setSaving] = useState(false)

    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [authError, setAuthError] = useState('')

    const [form, setForm] = useState<UserForm | null>(null)
    const [search, setSearch] = useState('')
    const [roleFilter, setRoleFilter] = useState<
        'all' | 'admin' | 'technician'
    >('all')
    const [statusFilter, setStatusFilter] = useState<
        'all' | 'active' | 'inactive'
    >('all')

    const [pageError, setPageError] = useState('')
    const [notice, setNotice] = useState('')

    useEffect(() => {
        let alive = true

        async function initialize() {
            try {
                const session = await apiRequest<SessionPayload>('/api/auth/me')

                if (!alive) return

                setCurrentUser(session.user)
                setCsrfToken(session.csrf_token)

                if (session.user.role !== 'admin') {
                    setScreen('forbidden')
                    return
                }

                const result = await apiRequest<UsersPayload>('/api/admin/users')

                if (!alive) return

                setUsers(result.items)
                setScreen('ready')
            } catch (error) {
                if (!alive) return

                if (errorStatus(error) === 401) {
                    setScreen('login')
                } else {
                    setPageError(errorMessage(error))
                    setScreen(errorStatus(error) === 403 ? 'forbidden' : 'error')
                }
            }
        }

        void initialize()

        return () => {
            alive = false
        }
    }, [])

    async function loadUsers() {
        const result = await apiRequest<UsersPayload>('/api/admin/users')
        setUsers(result.items)
    }

    async function refreshUsers() {
        setLoadingUsers(true)

        try {
            await loadUsers()
            setPageError('')
        } catch (error) {
            setPageError(errorMessage(error))
        } finally {
            setLoadingUsers(false)
        }
    }

    async function handleLogin(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setSaving(true)
        setAuthError('')

        try {
            const session = await apiRequest<SessionPayload>(
                '/api/auth/login',
                {
                    method: 'POST',
                    body: JSON.stringify({ email, password }),
                },
            )

            setCurrentUser(session.user)
            setCsrfToken(session.csrf_token)

            if (session.user.role !== 'admin') {
                setScreen('forbidden')
                return
            }

            await loadUsers()
            setPassword('')
            setScreen('ready')
        } catch (error) {
            setAuthError(errorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    async function saveUser(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()

        if (!form || !csrfToken) return

        const fullName = form.full_name.trim()
        const userEmail = form.email.trim().toLowerCase()

        if (!fullName || !userEmail) {
            setPageError('Completa el nombre y el correo electrónico.')
            return
        }

        if ((!form.id || form.password) && form.password.length < 12) {
            setPageError('La contraseña debe tener al menos 12 caracteres.')
            return
        }

        setSaving(true)
        setPageError('')
        setNotice('')

        try {
            const editing = form.id !== undefined

            await apiRequest(
                editing ? `/api/admin/users/${form.id}` : '/api/admin/users',
                {
                    method: editing ? 'PUT' : 'POST',
                    body: JSON.stringify({
                        full_name: fullName,
                        email: userEmail,
                        password: form.password,
                        role: form.role,
                        ...(editing ? { is_active: form.is_active } : {}),
                    }),
                },
                csrfToken,
            )

            setForm(null)
            await refreshUsers()

            setNotice(
                editing
                    ? 'Los datos del usuario fueron actualizados.'
                    : 'El usuario fue creado correctamente.',
            )
        } catch (error) {
            setPageError(errorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    function editUser(user: User) {
        setPageError('')
        setNotice('')

        setForm({
            id: user.id,
            full_name: user.full_name,
            email: user.email,
            password: '',
            role: user.role,
            is_active: user.is_active,
        })
    }

    async function changeStatus(user: User) {
        if (!csrfToken) return

        if (user.id === currentUser?.id && user.is_active) {
            setPageError('No puedes desactivar tu propia cuenta.')
            return
        }

        const action = user.is_active ? 'desactivar' : 'reactivar'

        if (!window.confirm(`¿Deseas ${action} la cuenta de ${user.full_name}?`)) {
            return
        }

        setPageError('')
        setNotice('')

        try {
            if (user.is_active) {
                await apiRequest(
                    `/api/admin/users/${user.id}`,
                    { method: 'DELETE' },
                    csrfToken,
                )
            } else {
                await apiRequest(
                    `/api/admin/users/${user.id}`,
                    {
                        method: 'PUT',
                        body: JSON.stringify({ is_active: true }),
                    },
                    csrfToken,
                )
            }

            await refreshUsers()
            setNotice(
                user.is_active
                    ? 'La cuenta fue desactivada.'
                    : 'La cuenta fue reactivada.',
            )
        } catch (error) {
            setPageError(errorMessage(error))
        }
    }

    async function handleLogout() {
        try {
            await apiRequest(
                '/api/auth/logout',
                { method: 'POST' },
                csrfToken,
            )
        } catch (error) {
            setPageError(errorMessage(error))
        }

        setCurrentUser(null)
        setCsrfToken('')
        setScreen('login')
    }

    const filteredUsers = useMemo(() => {
        const term = search.trim().toLowerCase()

        return users.filter((user) => {
            const matchesSearch =
                !term ||
                user.full_name.toLowerCase().includes(term) ||
                user.email.toLowerCase().includes(term)

            const matchesRole =
                roleFilter === 'all' || user.role === roleFilter

            const matchesStatus =
                statusFilter === 'all' ||
                (statusFilter === 'active' && user.is_active) ||
                (statusFilter === 'inactive' && !user.is_active)

            return matchesSearch && matchesRole && matchesStatus
        })
    }, [users, search, roleFilter, statusFilter])

    if (screen === 'loading') {
        return (
            <main className="grid min-h-screen place-items-center bg-[#07111f] p-6 text-slate-200">
                <div className="w-full max-w-md animate-pulse space-y-4">
                    <div className="h-8 w-48 rounded bg-slate-800" />
                    <div className="h-4 w-72 rounded bg-slate-800" />
                    <div className="h-32 rounded-xl bg-slate-800" />
                </div>
            </main>
        )
    }

    if (screen === 'login') {
        return (
            <main className="grid min-h-screen place-items-center bg-[#07111f] px-5 py-10 text-slate-100">
                <form
                    onSubmit={(event) => void handleLogin(event)}
                    className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0e1a2b] p-7 shadow-2xl shadow-black/20"
                >
                    <div className="mb-6 flex items-center gap-3">
                        <div className="grid size-12 place-items-center rounded-xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-300">
                            <ShieldCheck size={25} />
                        </div>
                        <div>
                            <h1 className="text-xl font-bold">CloudOps</h1>
                            <p className="text-xs text-slate-400">Incident Management</p>
                        </div>
                    </div>

                    <h2 className="text-2xl font-semibold">Acceso administrativo</h2>
                    <p className="mt-2 text-sm text-slate-400">
                        Ingresa con tu cuenta de administrador.
                    </p>

                    <label className="mt-6 block text-sm font-medium">
                        Correo electrónico
                        <input
                            className={inputClass}
                            type="email"
                            autoComplete="username"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder="admin@empresa.cl"
                            required
                        />
                    </label>

                    <label className="mt-4 block text-sm font-medium">
                        Contraseña
                        <input
                            className={inputClass}
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            required
                        />
                    </label>

                    {authError && (
                        <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
                            {authError}
                        </p>
                    )}

                    <button className={`${primaryButton} mt-6 w-full`} disabled={saving}>
                        {saving ? 'Ingresando...' : 'Ingresar'}
                    </button>

                    <a href="/" className="mt-5 flex items-center justify-center gap-2 text-sm text-slate-400 hover:text-cyan-300">
                        <ArrowLeft size={16} />
                        Volver a CloudOps
                    </a>
                </form>
            </main>
        )
    }

    if (screen === 'forbidden' || screen === 'error') {
        return (
            <main className="grid min-h-screen place-items-center bg-[#07111f] p-6 text-slate-100">
                <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0e1a2b] p-7">
                    <CircleAlert className="mb-4 text-amber-400" size={32} />
                    <h1 className="text-xl font-semibold">
                        {screen === 'forbidden' ? 'Acceso restringido' : 'No se pudo cargar la administración'}
                    </h1>
                    <p className="mt-2 text-sm text-slate-400">
                        {screen === 'forbidden'
                            ? 'Esta sección está reservada para administradores. Tu rol no tiene permisos para acceder.'
                            : pageError}
                    </p>
                    <div className="mt-6 flex flex-wrap gap-3">
                        <button className={primaryButton} onClick={() => window.location.reload()}>
                            Reintentar
                        </button>
                        <a href="/" className={secondaryButton}>
                            Volver al inicio
                        </a>
                    </div>
                </section>
            </main>
        )
    }

    const activeCount = users.filter((user) => user.is_active).length
    const inactiveCount = users.length - activeCount

    return (
        <div className="min-h-screen bg-[#07111f] text-slate-100">
            <header className="border-b border-slate-800 bg-[#0b1727]">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
                    <div className="flex items-center gap-3">
                        <div className="grid size-11 place-items-center rounded-xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-300">
                            <Activity size={24} />
                        </div>
                        <div>
                            <h1 className="text-lg font-bold tracking-tight">CloudOps</h1>
                            <p className="text-xs text-slate-400">Incident Management</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="hidden text-right sm:block">
                            <p className="text-sm font-medium">{currentUser?.full_name}</p>
                            <p className="text-xs text-cyan-300">Administrador</p>
                        </div>
                        <button onClick={() => void handleLogout()} className={secondaryButton}>
                            <LogOut size={16} />
                            Cerrar sesión
                        </button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-7xl px-5 py-8">
                <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <a href="/" className="mb-4 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-cyan-300">
                            <ArrowLeft size={16} />
                            Volver al panel
                        </a>
                        <h2 className="text-2xl font-semibold tracking-tight">Usuarios y permisos</h2>
                        <p className="mt-2 max-w-xl text-sm text-slate-400">
                            Administra las cuentas, los roles y el acceso a la plataforma.
                        </p>
                    </div>

                    <button
                        className={primaryButton}
                        onClick={() => {
                            setPageError('')
                            setNotice('')
                            setForm({
                                full_name: '',
                                email: '',
                                password: '',
                                role: 'technician',
                                is_active: true,
                            })
                        }}
                    >
                        <CirclePlus size={18} />
                        Nuevo usuario
                    </button>
                </div>

                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-slate-400">
                        <span className="inline-flex items-center gap-2">
                            <Users size={16} className="text-cyan-300" />
                            {users.length} usuarios registrados
                        </span>
                        <span className="text-emerald-300">{activeCount} activos</span>
                        <span className="text-slate-500">{inactiveCount} inactivos</span>
                    </div>
                    <button
                        className={secondaryButton}
                        onClick={() => void refreshUsers()}
                        disabled={loadingUsers}
                    >
                        <RefreshCw size={16} className={loadingUsers ? 'animate-spin' : ''} />
                        Actualizar lista
                    </button>
                </div>

                {pageError && (
                    <div role="alert" className="mb-4 flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
                        <CircleAlert size={19} className="mt-0.5 shrink-0" />
                        <p>{pageError}</p>
                    </div>
                )}

                {notice && (
                    <div role="status" className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
                        <BadgeCheck size={19} />
                        {notice}
                    </div>
                )}

                {form && (
                    <section className="mb-6 rounded-2xl border border-slate-700 bg-[#0e1a2b] p-5">
                        <div className="mb-5 flex items-center justify-between gap-3">
                            <div>
                                <h3 className="font-semibold">
                                    {form.id === undefined ? 'Crear usuario' : 'Editar usuario'}
                                </h3>
                                <p className="mt-1 text-xs text-slate-400">
                                    Los permisos se aplican desde el backend según el rol asignado.
                                </p>
                            </div>
                            <button
                                type="button"
                                className={secondaryButton}
                                aria-label="Cerrar formulario"
                                onClick={() => setForm(null)}
                            >
                                <X size={17} />
                            </button>
                        </div>

                        <form onSubmit={(event) => void saveUser(event)} className="grid gap-4 md:grid-cols-2">
                            <label className="text-sm font-medium">
                                Nombre completo
                                <input
                                    className={inputClass}
                                    value={form.full_name}
                                    onChange={(event) => setForm((current) => current ? { ...current, full_name: event.target.value } : null)}
                                    maxLength={120}
                                    required
                                />
                            </label>

                            <label className="text-sm font-medium">
                                Correo electrónico
                                <input
                                    className={inputClass}
                                    type="email"
                                    value={form.email}
                                    onChange={(event) => setForm((current) => current ? { ...current, email: event.target.value } : null)}
                                    maxLength={255}
                                    required
                                />
                            </label>

                            <label className="text-sm font-medium">
                                Rol
                                <select
                                    className={inputClass}
                                    value={form.role}
                                    onChange={(event) => setForm((current) => current ? { ...current, role: event.target.value as Role } : null)}
                                >
                                    <option value="technician">Técnico TI</option>
                                    <option value="admin">Administrador</option>
                                </select>
                            </label>

                            <label className="text-sm font-medium">
                                {form.id === undefined ? 'Contraseña inicial' : 'Nueva contraseña (opcional)'}
                                <input
                                    className={inputClass}
                                    type="password"
                                    autoComplete="new-password"
                                    value={form.password}
                                    onChange={(event) => setForm((current) => current ? { ...current, password: event.target.value } : null)}
                                    minLength={form.id === undefined ? 12 : undefined}
                                    maxLength={72}
                                    required={form.id === undefined}
                                    placeholder={form.id === undefined ? 'Mínimo 12 caracteres' : 'Dejar vacío para conservar'}
                                />
                            </label>

                            <div className="flex flex-wrap items-center justify-between gap-4 md:col-span-2">
                                <label className="inline-flex items-center gap-2 text-sm text-slate-300">
                                    <input
                                        type="checkbox"
                                        checked={form.is_active}
                                        onChange={(event) => setForm((current) => current ? { ...current, is_active: event.target.checked } : null)}
                                        className="size-4 accent-cyan-400"
                                    />
                                    Cuenta activa
                                </label>

                                <div className="flex flex-wrap gap-2">
                                    <button type="button" className={secondaryButton} onClick={() => setForm(null)}>
                                        Cancelar
                                    </button>
                                    <button className={primaryButton} disabled={saving}>
                                        {saving ? 'Guardando...' : form.id === undefined ? 'Crear usuario' : 'Guardar cambios'}
                                    </button>
                                </div>
                            </div>
                        </form>
                    </section>
                )}

                <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1a2b]">
                    <div className="flex flex-wrap items-center gap-3 border-b border-slate-800 p-4">
                        <div className="relative min-w-52 flex-1">
                            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                            <input
                                className="w-full rounded-xl border border-slate-700 bg-[#091321] py-2.5 pl-10 pr-3 text-sm text-slate-100 outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20"
                                placeholder="Buscar por nombre o correo..."
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                            />
                        </div>

                        <select
                            aria-label="Filtrar por rol"
                            className="rounded-xl border border-slate-700 bg-[#091321] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400"
                            value={roleFilter}
                            onChange={(event) => setRoleFilter(event.target.value as typeof roleFilter)}
                        >
                            <option value="all">Todos los roles</option>
                            <option value="admin">Administradores</option>
                            <option value="technician">Técnicos TI</option>
                        </select>

                        <select
                            aria-label="Filtrar por estado"
                            className="rounded-xl border border-slate-700 bg-[#091321] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400"
                            value={statusFilter}
                            onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
                        >
                            <option value="all">Todos los estados</option>
                            <option value="active">Activos</option>
                            <option value="inactive">Inactivos</option>
                        </select>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] text-left text-sm">
                            <thead className="bg-[#111f32] text-xs uppercase tracking-wide text-slate-400">
                                <tr>
                                    <th className="px-5 py-4 font-medium">Usuario</th>
                                    <th className="px-4 py-4 font-medium">Rol</th>
                                    <th className="px-4 py-4 font-medium">Estado</th>
                                    <th className="px-4 py-4 font-medium">Creación</th>
                                    <th className="px-5 py-4 text-right font-medium">Acciones</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-slate-800">
                                {loadingUsers ? (
                                    <tr>
                                        <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                                            Actualizando usuarios...
                                        </td>
                                    </tr>
                                ) : filteredUsers.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="px-5 py-12 text-center">
                                            <UserRound size={28} className="mx-auto mb-3 text-slate-500" />
                                            <p className="font-medium text-slate-300">No hay usuarios para mostrar</p>
                                            <p className="mt-1 text-xs text-slate-500">
                                                Prueba otros filtros o registra un nuevo usuario.
                                            </p>
                                        </td>
                                    </tr>
                                ) : (
                                    filteredUsers.map((user) => (
                                        <tr key={user.id} className="transition hover:bg-slate-800/40">
                                            <td className="px-5 py-4">
                                                <div className="flex items-center gap-3">
                                                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-cyan-400/10 font-semibold text-cyan-300">
                                                        {user.full_name.charAt(0).toUpperCase()}
                                                    </div>
                                                    <div>
                                                        <p className="font-medium text-slate-100">{user.full_name}</p>
                                                        <p className="mt-1 text-xs text-slate-400">{user.email}</p>
                                                        {user.id === currentUser?.id && (
                                                            <span className="mt-1 inline-block text-[10px] text-cyan-300">Tu cuenta</span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>

                                            <td className="px-4 py-4">
                                                <span className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${user.role === 'admin'
                                                        ? 'border-violet-400/30 bg-violet-400/10 text-violet-300'
                                                        : 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300'
                                                    }`}>
                                                    {user.role === 'admin' ? 'Administrador' : 'Técnico TI'}
                                                </span>
                                            </td>

                                            <td className="px-4 py-4">
                                                <span className={`inline-flex items-center gap-2 text-xs ${user.is_active ? 'text-emerald-300' : 'text-slate-500'
                                                    }`}>
                                                    <span className={`size-2 rounded-full ${user.is_active ? 'bg-emerald-400' : 'bg-slate-500'
                                                        }`} />
                                                    {user.is_active ? 'Activa' : 'Inactiva'}
                                                </span>
                                            </td>

                                            <td className="px-4 py-4 text-xs text-slate-400">
                                                {new Date(user.created_at).toLocaleDateString('es-CL')}
                                            </td>

                                            <td className="px-5 py-4">
                                                <div className="flex justify-end gap-2">
                                                    <button
                                                        className={secondaryButton}
                                                        onClick={() => editUser(user)}
                                                        title="Editar usuario"
                                                        aria-label={`Editar ${user.full_name}`}
                                                    >
                                                        <Pencil size={15} />
                                                    </button>

                                                    <button
                                                        className={secondaryButton}
                                                        onClick={() => void changeStatus(user)}
                                                        disabled={user.id === currentUser?.id && user.is_active}
                                                        title={user.is_active ? 'Desactivar usuario' : 'Reactivar usuario'}
                                                        aria-label={`${user.is_active ? 'Desactivar' : 'Reactivar'} ${user.full_name}`}
                                                    >
                                                        <UserX size={15} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-4 text-xs text-slate-500">
                        <span>Mostrando {filteredUsers.length} de {users.length} usuarios</span>
                        <span>CloudOps · Control de acceso</span>
                    </footer>
                </section>
            </main>
        </div>
    )
}

export default AdminUsers
