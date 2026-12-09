import { useEffect } from 'react'
import { seedInitialProject } from './lib/seedProject'
import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ShieldCheck, LayoutDashboard, FolderKanban, FolderPlus, Server, Bot, CalendarDays, Pencil, Trash2, ClipboardList } from 'lucide-react'
import { db, type Project, type Task, type Milestone } from './lib/db'
import Planning from './components/Planning'
import Academic from './components/Academic'
import ProjectDataTools from './components/ProjectDataTools'
import Requirements from './components/Requirements'
import { field, panel, primary, secondary } from './lib/constants'

const modules = [
  { name: 'Dashboard', icon: LayoutDashboard, enabled: true },
  { name: 'Proyectos', icon: FolderKanban, enabled: true },
  { name: 'Planificación', icon: CalendarDays, enabled: true },
  { name: 'Análisis y requerimientos', icon: ClipboardList, enabled: true },
]

function App() {
  const [module, setModule] = useState('Dashboard')
  const [selectedId, setSelectedId] = useState<number | undefined>()
  const [projectForm, setProjectForm] = useState<Project | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { void seedInitialProject().catch(e => setError(String(e))) }, [])
  const projects = useLiveQuery<Project[], Project[]>(() => db.projects.toArray(), [], [])
  const project = projects.find(p => p.id === selectedId) ?? projects[0]
  const projectId = project?.id
  const tasks = useLiveQuery<Task[], Task[]>(async () => projectId === undefined ? [] : await db.tasks.where('projectId').equals(projectId).toArray(), [projectId], [])
  const milestones = useLiveQuery<Milestone[], Milestone[]>(async () => projectId === undefined ? [] : await db.milestones.where('projectId').equals(projectId).toArray(), [projectId], [])
  const completed = tasks.filter(t => t.status === 'completed').length
  const progress = tasks.length ? Math.round(completed / tasks.length * 100) : 0
  const indicators = [
    { title: 'Avance de tareas', value: `${progress}%` },
    { title: 'Tareas registradas', value: tasks.length },
    { title: 'Pendientes', value: tasks.filter(t => t.status === 'pending').length },
    { title: 'En progreso', value: tasks.filter(t => t.status === 'in_progress').length },
    { title: 'Completadas', value: completed },
    { title: 'Hitos registrados', value: milestones.length },
  ]

  async function saveProject(e: FormEvent) {
    e.preventDefault()
    if (!projectForm?.name.trim()) return
    const p = { ...projectForm, name: projectForm.name.trim(), description: projectForm.description.trim() }
    try {
      if (p.id === undefined) setSelectedId(await db.projects.add(p))
      else { await db.projects.update(p.id, p); setSelectedId(p.id) }
      setProjectForm(null); setError('')
    } catch { setError('No se pudo guardar el proyecto.') }
  }

  async function deleteProject(id: number) {
    if (!window.confirm('¿Eliminar el proyecto y toda su información asociada? Esta acción no se puede deshacer.')) return
    try {
      await db.transaction('rw', [
        db.projects,
        db.tasks,
        db.milestones,
        db.projectAnalyses,
        db.analysisItems,
        db.requirements,
        db.academicRecords
      ], async () => {
        await db.tasks.where('projectId').equals(id).delete()
        await db.milestones.where('projectId').equals(id).delete()
        await db.projectAnalyses.where('projectId').equals(id).delete()
        await db.analysisItems.where('projectId').equals(id).delete()
        await db.requirements.where('projectId').equals(id).delete()
        await db.academicRecords.where('projectId').equals(id).delete()
        await db.projects.delete(id)
      })
      if (selectedId === id) setSelectedId(undefined)
      if (projectForm?.id === id) setProjectForm(null)
      setError('')
    } catch { setError('No se pudo eliminar el proyecto.') }
  }

  return <div className="flex min-h-screen flex-col bg-[#080d17] text-slate-200 md:flex-row">
    <aside className="shrink-0 border-b border-slate-800 bg-[#0c1322] p-4 md:w-56 md:border-b-0 md:border-r">
      <div className="mb-6 flex items-center gap-3"><ShieldCheck size={34} className="text-cyan-400" /><div><h1 className="font-bold text-white">CloudOps</h1><p className="text-xs text-slate-500">Security Management</p></div></div>
      <p className="mb-3 text-xs uppercase tracking-widest text-slate-500">Plataforma</p>
      <nav className="grid grid-cols-2 gap-1 md:grid-cols-1 md:gap-2">{modules.map(({ name, icon: Icon, enabled }) => <button key={name} disabled={!enabled} onClick={() => { setModule(name); setError('') }} title={!enabled ? 'Módulo pendiente de desarrollo' : name} className={`flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm ${module === name ? 'bg-cyan-500/10 text-cyan-400' : 'text-slate-400 hover:bg-slate-800'} disabled:cursor-not-allowed disabled:opacity-40`}><Icon size={18} />{name}</button>)}</nav>
      <div className="mt-8 border-t border-slate-800 pt-4"><p className="text-xs text-slate-500">CloudOps Manager</p><p className="mt-1 text-xs text-cyan-400">v0.3.0 · Desarrollo</p></div>
    </aside>
    <main className="min-w-0 flex-1 p-4 md:p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-widest text-cyan-400">Security Operations Center</p><h2 className="mt-2 text-3xl font-bold text-white">{module}</h2><p className="mt-1 text-sm text-slate-400">{project?.name ?? 'Sin proyecto seleccionado'}</p></div><span className="rounded-full border border-emerald-900 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-400">Almacenamiento local</span></header>
      <ProjectDataTools onImported={() => {
        setSelectedId(undefined)
        setProjectForm(null)
        setError('')
        setModule('Dashboard')
      }} />{projects.length > 0 && <label className="mb-5 block max-w-lg text-sm text-slate-400">Proyecto activo<select className={field} value={projectId ?? ''} onChange={e => { setSelectedId(Number(e.target.value)); setProjectForm(null); setError('') }}>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      {error && <p role="alert" className="mb-4 rounded-lg bg-red-950 p-3 text-red-300">{error}</p>}
      {module === 'Dashboard' && <div className="space-y-5">
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{indicators.map(item => <article key={item.title} className={panel}><p className="text-sm text-slate-400">{item.title}</p><p className="mt-3 text-3xl font-bold text-white">{item.value}</p></article>)}</section>
        <section className={panel}><h3 className="font-semibold text-white">Avance de planificación</h3><div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-cyan-400" style={{ width: `${progress}%` }} /></div><p className="mt-3 text-sm text-slate-400">{completed} de {tasks.length} tareas completadas. Este indicador no equivale al cumplimiento de la rúbrica.</p><button className={`${secondary} mt-4`} onClick={() => setModule(projectId === undefined ? 'Proyectos' : 'Planificación')}>{projectId === undefined ? 'Crear proyecto' : 'Abrir planificación'}</button></section>
        <section className="grid gap-4 lg:grid-cols-2"><article className={panel}><Server className="mb-3 text-cyan-400" /><h3>Infraestructura Cloud</h3><p className="mt-2 text-sm text-slate-500">Sin infraestructura conectada.</p></article><article className={panel}><Bot className="mb-3 text-violet-400" /><h3>Sistema multiagente</h3><p className="mt-2 text-sm text-slate-500">Pendiente de integración.</p></article></section>
      </div>}
      {module === 'Proyectos' && <div className="space-y-5">
        <section className={panel}><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">Mis proyectos</h3><button className={primary} onClick={() => setProjectForm({ name: '', description: '', createdAt: new Date().toISOString() })}><FolderPlus size={16} className="mr-1 inline" /> Nuevo proyecto</button></div>
          {projects.length === 0 && <p className="mt-4 text-sm text-slate-500">Todavía no hay proyectos registrados.</p>}
          {projects.map(p => <article key={p.id} className={`mt-3 rounded-lg border p-3 ${projectId === p.id ? 'border-cyan-500 bg-cyan-500/10' : 'border-slate-800 bg-slate-950'}`}><div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-medium">{p.name}</h4><p className="mt-1 text-xs text-slate-400">{p.description}</p></div><div className="flex flex-wrap gap-2"><button className={secondary} onClick={() => { setSelectedId(p.id); setModule('Planificación'); setProjectForm(null) }}>Planificar</button><button aria-label={`Editar ${p.name}`} className={secondary} onClick={() => setProjectForm({ ...p })}><Pencil size={15} /></button><button aria-label={`Eliminar ${p.name}`} className={secondary} onClick={() => { if (p.id !== undefined) void deleteProject(p.id) }}><Trash2 size={15} /></button></div></div></article>)}
        </section>
        {projectForm && <form onSubmit={e => void saveProject(e)} className={`${panel} space-y-3`}><h3 className="font-semibold">{projectForm.id === undefined ? 'Crear proyecto' : 'Editar proyecto'}</h3><label className="block text-sm">Nombre<input required className={field} value={projectForm.name} onChange={e => setProjectForm({ ...projectForm, name: e.target.value })} /></label><label className="block text-sm">Descripción<textarea className={field} value={projectForm.description} onChange={e => setProjectForm({ ...projectForm, description: e.target.value })} /></label><div className="flex gap-2"><button className={primary}>Guardar proyecto</button><button type="button" className={secondary} onClick={() => setProjectForm(null)}>Cancelar</button></div></form>}
      </div>}
      {module === 'Planificación' && (projectId === undefined ? <section className={panel}><p className="mb-4 text-sm text-slate-400">Crea un proyecto para comenzar a planificar.</p><button className={primary} onClick={() => setModule('Proyectos')}>Ir a proyectos</button></section> : <Planning key={projectId} projectId={projectId} />)}
      {module === 'Análisis y requerimientos' && (projectId === undefined ? <section className={panel}><p className="mb-4 text-sm text-slate-400">Crea un proyecto para registrar su problemática y requerimientos.</p><button className={primary} onClick={() => setModule('Proyectos')}>Ir a proyectos</button></section> : <Requirements key={projectId} projectId={projectId} />)}
      {projectId !== undefined && (module === 'Dashboard' || module === 'Análisis y requerimientos') && <Academic key={projectId} projectId={projectId} />}
    </main>
  </div>
}

export default App
