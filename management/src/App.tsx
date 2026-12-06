import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ShieldCheck,
  LayoutDashboard,
  FolderKanban,
  FolderPlus,
  Server,
  Database,
  Activity,
  Bot,
  FileText,
  Settings,
  Plus,
  Trash2,
} from 'lucide-react'

import { db, type TaskStatus, type Task } from './lib/db'

const modules = [
  { name: 'Dashboard', icon: LayoutDashboard, enabled: true },
  { name: 'Proyectos', icon: FolderKanban, enabled: true },
  { name: 'Infraestructura', icon: Server, enabled: false },
  { name: 'Seguridad', icon: ShieldCheck, enabled: false },
  { name: 'Base de datos', icon: Database, enabled: false },
  { name: 'Monitoreo', icon: Activity, enabled: false },
  { name: 'Agentes IA', icon: Bot, enabled: false },
  { name: 'Informes', icon: FileText, enabled: false },
  { name: 'Configuración', icon: Settings, enabled: false },
]

const statuses: { value: TaskStatus; label: string }[] = [
  { value: 'pending', label: 'Pendiente' },
  { value: 'in_progress', label: 'En progreso' },
  { value: 'completed', label: 'Completada' },
]

const fieldClass =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200'

function App() {
  const [module, setModule] = useState('Dashboard')
  const [projectName, setProjectName] = useState('')
  const [description, setDescription] = useState('')
  const [selectedId, setSelectedId] = useState<number | undefined>()
  const [taskTitle, setTaskTitle] = useState('')
  const [error, setError] = useState('')

  const projects = useLiveQuery(
    () => db.projects.toArray(),
    [],
    []
  )

  const project =
    projects.find(p => p.id === selectedId) ?? projects[0]

  const tasks = useLiveQuery<Task[], Task[]>(
    async () => {
      if (project?.id === undefined) {
        return []
      }

      return await db.tasks
        .where('projectId')
        .equals(project.id)
        .toArray()
    },
    [project?.id],
    []
  )

  const completed = tasks.filter(
    t => t.status === 'completed'
  ).length

  const progress = tasks.length
    ? Math.round(completed / tasks.length * 100)
    : 0

  async function createProject() {
    if (!projectName.trim()) return

    try {
      const id = await db.projects.add({
        name: projectName.trim(),
        description: description.trim(),
        createdAt: new Date().toISOString(),
      })

      setSelectedId(id)
      setProjectName('')
      setDescription('')
      setError('')
    } catch {
      setError('No se pudo guardar el proyecto.')
    }
  }

  async function createTask() {
    if (!taskTitle.trim() || project?.id === undefined) return

    try {
      await db.tasks.add({
        projectId: project.id,
        title: taskTitle.trim(),
        description: '',
        status: 'pending',
        responsible: '',
        role: '',
        startDate: '',
        endDate: '',
        createdAt: new Date().toISOString(),
      })

      setTaskTitle('')
      setError('')
    } catch {
      setError('No se pudo guardar la tarea.')
    }
  }

  async function updateTaskStatus(
    id: number,
    status: TaskStatus
  ) {
    try {
      await db.tasks.update(id, { status })
      setError('')
    } catch {
      setError('No se pudo actualizar la tarea.')
    }
  }

  async function deleteTask(id: number) {
    if (!window.confirm('¿Eliminar esta tarea?')) return

    try {
      await db.tasks.delete(id)
      setError('')
    } catch {
      setError('No se pudo eliminar la tarea.')
    }
  }

  const indicators = [
    { title: 'Avance del proyecto', value: `${progress}%` },
    { title: 'Tareas registradas', value: tasks.length },
    {
      title: 'En progreso',
      value: tasks.filter(t => t.status === 'in_progress').length,
    },
    { title: 'Completadas', value: completed },
  ]

  return (
    <div className="flex min-h-screen bg-[#080d17] text-slate-200">

      <aside className="w-56 shrink-0 border-r border-slate-800 bg-[#0c1322] p-4">

        <div className="mb-10 flex items-center gap-3">
          <ShieldCheck size={34} className="text-cyan-400" />

          <div>
            <h1 className="font-bold text-white">CloudOps</h1>
            <p className="text-xs text-slate-500">
              Security Management
            </p>
          </div>
        </div>

        <p className="mb-3 text-xs uppercase tracking-widest text-slate-500">
          Plataforma
        </p>

        <nav className="space-y-2">
          {modules.map(({ name, icon: Icon, enabled }) => (
            <button
              key={name}
              disabled={!enabled}
              onClick={() => setModule(name)}
              title={!enabled ? 'Módulo pendiente de desarrollo' : name}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm ${module === name
                ? 'bg-cyan-500/10 text-cyan-400'
                : 'text-slate-400 hover:bg-slate-800'
                }`}
            >
              <Icon size={18} />
              {name}
            </button>
          ))}
        </nav>

        <div className="mt-10 border-t border-slate-800 pt-4">
          <p className="text-xs text-slate-500">
            CloudOps Manager
          </p>
          <p className="mt-1 text-xs text-cyan-400">
            v0.1.0 - Desarrollo
          </p>
        </div>

      </aside>

      <main className="min-w-0 flex-1 p-6">

        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-cyan-400">
              Security Operations Center
            </p>

            <h2 className="mt-2 text-3xl font-bold text-white">
              {module}
            </h2>

            <p className="mt-1 text-sm text-slate-400">
              {project?.name ?? 'Sin proyecto seleccionado'}
            </p>
          </div>

          <span className="rounded-full border border-emerald-900 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-400">
            Almacenamiento local
          </span>
        </header>

        {error && (
          <p role="alert" className="mb-4 rounded-lg bg-red-950 p-3 text-red-300">
            {error}
          </p>
        )}

        {module === 'Dashboard' && (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {indicators.map(item => (
                <article
                  key={item.title}
                  className="rounded-xl border border-slate-800 bg-[#101827] p-5"
                >
                  <p className="text-sm text-slate-400">
                    {item.title}
                  </p>

                  <p className="mt-3 text-3xl font-bold text-white">
                    {item.value}
                  </p>
                </article>
              ))}
            </section>

            <section className="mt-6 rounded-xl border border-slate-800 bg-[#101827] p-6">
              <h3 className="font-semibold text-white">
                Avance general
              </h3>

              <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-cyan-400"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <p className="mt-3 text-sm text-slate-400">
                {completed} de {tasks.length} tareas completadas.
              </p>
            </section>

            <section className="mt-6 grid gap-4 lg:grid-cols-2">
              <article className="rounded-xl border border-slate-800 bg-[#101827] p-5">
                <Server className="mb-3 text-cyan-400" />
                <h3>Infraestructura Cloud</h3>
                <p className="mt-2 text-sm text-slate-500">
                  Sin infraestructura conectada.
                </p>
              </article>

              <article className="rounded-xl border border-slate-800 bg-[#101827] p-5">
                <Bot className="mb-3 text-violet-400" />
                <h3>Sistema multiagente</h3>
                <p className="mt-2 text-sm text-slate-500">
                  Pendiente de integración.
                </p>
              </article>
            </section>
          </>
        )}

        {module === 'Proyectos' && (
          <div className="space-y-6">

            <section className="rounded-xl border border-slate-800 bg-[#101827] p-6">
              <h3 className="mb-4 flex items-center gap-2 font-semibold">
                <FolderPlus size={20} className="text-cyan-400" />
                Crear proyecto
              </h3>

              <form
                className="space-y-3"
                onSubmit={e => {
                  e.preventDefault()
                  void createProject()
                }}
              >
                <input
                  className={fieldClass}
                  placeholder="Nombre del proyecto"
                  value={projectName}
                  onChange={e => setProjectName(e.target.value)}
                  required
                />

                <textarea
                  className={fieldClass}
                  placeholder="Descripción del proyecto"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                />

                <button className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-700">
                  Crear proyecto
                </button>
              </form>
            </section>

            <section className="rounded-xl border border-slate-800 bg-[#101827] p-6">
              <h3 className="mb-4 font-semibold">
                Mis proyectos
              </h3>

              {projects.length === 0 && (
                <p className="text-sm text-slate-500">
                  Todavía no hay proyectos registrados.
                </p>
              )}

              {projects.map(p => (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={`mb-2 block w-full rounded-lg border p-3 text-left ${project?.id === p.id
                    ? 'border-cyan-500 bg-cyan-500/10'
                    : 'border-slate-800 bg-slate-950'
                    }`}
                >
                  <p className="font-medium">{p.name}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {p.description}
                  </p>
                </button>
              ))}
            </section>

            {project && (
              <section className="rounded-xl border border-slate-800 bg-[#101827] p-6">
                <h3 className="mb-4 font-semibold">
                  Tareas de {project.name}
                </h3>

                <form
                  className="mb-6 flex gap-2"
                  onSubmit={e => {
                    e.preventDefault()
                    void createTask()
                  }}
                >
                  <input
                    className={fieldClass}
                    placeholder="Nombre de la tarea"
                    value={taskTitle}
                    onChange={e => setTaskTitle(e.target.value)}
                    required
                  />

                  <button className="rounded-lg bg-cyan-600 px-4 hover:bg-cyan-700">
                    <Plus size={18} />
                  </button>
                </form>

                <div className="grid gap-3 lg:grid-cols-3">
                  {statuses.map(status => (
                    <div
                      key={status.value}
                      className="rounded-lg border border-slate-800 bg-slate-950 p-3"
                    >
                      <h4 className="mb-4 text-sm font-medium text-slate-400">
                        {status.label}
                      </h4>

                      {tasks
                        .filter(task => task.status === status.value)
                        .map(task => (
                          <article
                            key={task.id}
                            className="mb-3 rounded-lg border border-slate-800 bg-[#101827] p-3"
                          >
                            <p className="mb-3 text-sm">
                              {task.title}
                            </p>

                            <select
                              className={fieldClass}
                              value={task.status}
                              onChange={e => {
                                if (task.id !== undefined) {
                                  void updateTaskStatus(
                                    task.id,
                                    e.target.value as TaskStatus
                                  )
                                }
                              }}
                            >
                              {statuses.map(s => (
                                <option key={s.value} value={s.value}>
                                  {s.label}
                                </option>
                              ))}
                            </select>

                            <button
                              aria-label="Eliminar tarea"
                              className="mt-3 text-slate-500 hover:text-red-400"
                              onClick={() => {
                                if (task.id !== undefined) {
                                  void deleteTask(task.id)
                                }
                              }}
                            >
                              <Trash2 size={16} />
                            </button>
                          </article>
                        ))}
                    </div>
                  ))}
                </div>
              </section>
            )}

          </div>
        )}

      </main>
    </div>
  )
}

export default App
