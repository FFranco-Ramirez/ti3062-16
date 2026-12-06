import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarDays, Flag, Pencil, Plus, Trash2 } from 'lucide-react'
import { db, type Milestone, type Task, type TaskStatus } from '../lib/db'
import { statuses, field, panel, primary, secondary } from '../lib/constants'

const roles = ['Administración', 'Desarrollo', 'Auditoría']

function blankTask(projectId: number): Task {
  return { projectId, title: '', description: '', status: 'pending', responsible: '', role: '', startDate: '', endDate: '', createdAt: new Date().toISOString(), dependencyIds: [] }
}
function blankMilestone(projectId: number): Milestone {
  return { projectId, title: '', description: '', dueDate: '', createdAt: new Date().toISOString() }
}
function percent(tasks: Task[]) {
  return tasks.length ? Math.round(tasks.filter(t => t.status === 'completed').length / tasks.length * 100) : 0
}
function dateValue(value: string) { return Date.parse(`${value}T00:00:00Z`) }

// Reject direct and indirect dependency cycles.
function hasCycle(taskId: number, deps: number[], tasks: Task[]) {
  const byId = new Map(tasks.map(t => [t.id, t.dependencyIds]))
  const seen = new Set<number>()
  function reaches(id: number): boolean {
    if (id === taskId) return true
    if (seen.has(id)) return false
    seen.add(id)
    return (byId.get(id) ?? []).some(reaches)
  }
  return deps.some(reaches)
}

export default function Planning({ projectId }: { projectId: number }) {
  const tasks = useLiveQuery<Task[], Task[]>(() => db.tasks.where('projectId').equals(projectId).toArray(), [projectId], [])
  const milestones = useLiveQuery<Milestone[], Milestone[]>(() => db.milestones.where('projectId').equals(projectId).toArray(), [projectId], [])
  const [view, setView] = useState<'kanban' | 'milestones' | 'timeline'>('kanban')
  const [taskForm, setTaskForm] = useState<Task | null>(null)
  const [milestoneForm, setMilestoneForm] = useState<Milestone | null>(null)
  const [error, setError] = useState('')

  function startTask(t: Task) { setTaskForm({ ...t, dependencyIds: [...(t.dependencyIds ?? [])] }); setMilestoneForm(null); setError('') }
  function startMilestone(m: Milestone) { setMilestoneForm({ ...m }); setTaskForm(null); setError('') }
  function patchTask(patch: Partial<Task>) { setTaskForm(old => old ? { ...old, ...patch } : null) }
  function patchMilestone(patch: Partial<Milestone>) { setMilestoneForm(old => old ? { ...old, ...patch } : null) }

  async function saveTask(e: FormEvent) {
    e.preventDefault()
    if (!taskForm) return
    const t = { ...taskForm, title: taskForm.title.trim(), responsible: taskForm.responsible.trim(), description: taskForm.description.trim() }
    if (!t.title || !t.responsible || !roles.includes(t.role) || !t.startDate || !t.endDate) { setError('Completa título, responsable, rol y ambas fechas.'); return }
    if (t.startDate > t.endDate) { setError('La fecha de término no puede ser anterior al inicio.'); return }
    try {
      await db.transaction('rw', db.tasks, db.milestones, async () => {
        const current = await db.tasks.where('projectId').equals(projectId).toArray()
        if (t.dependencyIds.some(id => !current.some(x => x.id === id))) throw new Error('Hay una dependencia que ya no existe.')
        if (t.id !== undefined && hasCycle(t.id, t.dependencyIds, current)) throw new Error('La dependencia crearía un ciclo entre tareas.')
        if (t.milestoneId !== undefined && (await db.milestones.get(t.milestoneId))?.projectId !== projectId) throw new Error('El hito seleccionado ya no existe.')
        if (t.id === undefined) await db.tasks.add(t)
        else if (!(await db.tasks.update(t.id, t))) throw new Error('La tarea ya no existe.')
      })
      setTaskForm(null); setError('')
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar la tarea.') }
  }
  async function saveMilestone(e: FormEvent) {
    e.preventDefault()
    if (!milestoneForm) return
    const m = { ...milestoneForm, title: milestoneForm.title.trim(), description: milestoneForm.description.trim() }
    if (!m.title || !m.dueDate) { setError('Completa el nombre y la fecha objetivo del hito.'); return }
    try {
      if (m.id === undefined) await db.milestones.add(m)
      else if (!(await db.milestones.update(m.id, m))) throw new Error('El hito ya no existe.')
      setMilestoneForm(null); setError('')
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar el hito.') }
  }
  async function changeStatus(id: number, status: TaskStatus) {
    try { await db.tasks.update(id, { status }); setError('') } catch { setError('No se pudo cambiar el estado.') }
  }
  async function deleteTask(id: number) {
    if (!window.confirm('¿Eliminar la tarea? También se quitará de las dependencias de otras tareas.')) return
    try {
      await db.transaction('rw', db.tasks, async () => {
        await db.tasks.where('projectId').equals(projectId).modify(t => { t.dependencyIds = (t.dependencyIds ?? []).filter(d => d !== id) })
        await db.tasks.delete(id)
      })
      if (taskForm?.id === id) setTaskForm(null)
      setError('')
    } catch { setError('No se pudo eliminar la tarea.') }
  }
  async function deleteMilestone(id: number) {
    if (!window.confirm('¿Eliminar este hito? Sus tareas se conservarán sin hito asignado.')) return
    try {
      await db.transaction('rw', db.tasks, db.milestones, async () => {
        await db.tasks.where('milestoneId').equals(id).modify(t => { delete t.milestoneId })
        await db.milestones.delete(id)
      })
      if (milestoneForm?.id === id) setMilestoneForm(null)
      if (taskForm?.milestoneId === id) patchTask({ milestoneId: undefined })
      setError('')
    } catch { setError('No se pudo eliminar el hito.') }
  }
  const taskName = (id: number) => tasks.find(t => t.id === id)?.title ?? `Tarea ${id}`
  const dated = tasks.filter(t => Number.isFinite(dateValue(t.startDate)) && Number.isFinite(dateValue(t.endDate)) && t.startDate <= t.endDate)
  const min = dated.length ? Math.min(...dated.map(t => dateValue(t.startDate))) : 0
  const max = dated.length ? Math.max(...dated.map(t => dateValue(t.endDate))) : 0
  const span = max - min + 86400000

  return <div className="space-y-5">
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-lg font-semibold text-white">Planificación del proyecto</h3><p className="mt-1 text-sm text-slate-400">{milestones.length} hitos · {tasks.length} tareas · {percent(tasks)}% de tareas completadas</p></div>
        <div className="flex flex-wrap gap-2">
          <button className={secondary} onClick={() => { setView('milestones'); startMilestone(blankMilestone(projectId)) }}><Flag size={15} className="mr-1 inline" /> Nuevo hito</button>
          <button className={primary} onClick={() => { setView('kanban'); startTask(blankTask(projectId)) }}><Plus size={15} className="mr-1 inline" /> Nueva tarea</button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {([{ id: 'kanban', label: 'Kanban' }, { id: 'milestones', label: 'Hitos' }, { id: 'timeline', label: 'Cronograma' }] as const).map(v => <button key={v.id} onClick={() => setView(v.id)} className={`${secondary} ${view === v.id ? 'border-cyan-500 text-cyan-300' : 'text-slate-400'}`}>{v.label}</button>)}
      </div>
    </section>
    {error && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{error}</p>}
    {milestoneForm && <form className={`${panel} space-y-3`} onSubmit={e => void saveMilestone(e)}>
      <h3 className="font-semibold">{milestoneForm.id === undefined ? 'Crear hito' : 'Editar hito'}</h3>
      <label className="block text-sm">Nombre<input required className={field} value={milestoneForm.title} onChange={e => patchMilestone({ title: e.target.value })} /></label>
      <label className="block text-sm">Descripción<textarea className={field} value={milestoneForm.description} onChange={e => patchMilestone({ description: e.target.value })} /></label>
      <label className="block text-sm">Fecha objetivo<input required type="date" className={field} value={milestoneForm.dueDate} onChange={e => patchMilestone({ dueDate: e.target.value })} /></label>
      <div className="flex gap-2"><button className={primary}>Guardar hito</button><button type="button" className={secondary} onClick={() => { setMilestoneForm(null); setError('') }}>Cancelar</button></div>
    </form>}
    {taskForm && <form className={`${panel} space-y-3`} onSubmit={e => void saveTask(e)}>
      <h3 className="font-semibold">{taskForm.id === undefined ? 'Crear tarea' : 'Editar tarea'}</h3>
      <label className="block text-sm">Título<input required className={field} value={taskForm.title} onChange={e => patchTask({ title: e.target.value })} /></label>
      <label className="block text-sm">Descripción<textarea className={field} value={taskForm.description} onChange={e => patchTask({ description: e.target.value })} /></label>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">Responsable<input required className={field} value={taskForm.responsible} onChange={e => patchTask({ responsible: e.target.value })} /></label>
        <label className="text-sm">Rol<select required className={field} value={taskForm.role} onChange={e => patchTask({ role: e.target.value })}><option value="">Seleccionar</option>{roles.map(r => <option key={r}>{r}</option>)}</select></label>
        <label className="text-sm">Inicio<input required type="date" className={field} value={taskForm.startDate} onChange={e => patchTask({ startDate: e.target.value })} /></label>
        <label className="text-sm">Término<input required type="date" min={taskForm.startDate || undefined} className={field} value={taskForm.endDate} onChange={e => patchTask({ endDate: e.target.value })} /></label>
        <label className="text-sm">Hito<select className={field} value={taskForm.milestoneId ?? ''} onChange={e => patchTask({ milestoneId: e.target.value ? Number(e.target.value) : undefined })}><option value="">Sin hito</option>{milestones.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
        <label className="text-sm">Estado<select className={field} value={taskForm.status} onChange={e => patchTask({ status: e.target.value as TaskStatus })}>{statuses.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
      </div>
      <fieldset className="rounded-lg border border-slate-700 p-3"><legend className="px-1 text-sm">Depende de (tareas previas)</legend>
        {tasks.filter(t => t.id !== undefined && t.id !== taskForm.id).length === 0 && <p className="text-xs text-slate-400">No hay otras tareas.</p>}
        {tasks.filter(t => t.id !== undefined && t.id !== taskForm.id).map(t => <label key={t.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={taskForm.dependencyIds.includes(t.id!)} onChange={e => { const id = t.id!; patchTask({ dependencyIds: e.target.checked ? [...taskForm.dependencyIds, id] : taskForm.dependencyIds.filter(d => d !== id) }) }} />{t.title}</label>)}
      </fieldset>
      <div className="flex gap-2"><button className={primary}>Guardar tarea</button><button type="button" className={secondary} onClick={() => { setTaskForm(null); setError('') }}>Cancelar</button></div>
    </form>}
    {view === 'kanban' && <div className="grid gap-3 lg:grid-cols-3">{statuses.map(s => <section key={s.value} className="min-h-48 rounded-xl border border-slate-800 bg-slate-950 p-3" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const id = Number(e.dataTransfer.getData('text/plain')); if (tasks.some(t => t.id === id)) void changeStatus(id, s.value) }}>
      <h3 className="mb-3 flex items-center justify-between text-sm font-medium text-slate-300">{s.label}<span className="text-slate-500">{tasks.filter(t => t.status === s.value).length}</span></h3>
      {tasks.filter(t => t.status === s.value).map(t => <article key={t.id} draggable onDragStart={e => { e.dataTransfer.setData('text/plain', String(t.id)); e.dataTransfer.effectAllowed = 'move' }} className="mb-3 cursor-grab space-y-2 rounded-lg border border-slate-800 bg-[#101827] p-3">
        <p className="break-words font-medium text-white">{t.title}</p><p className="text-xs text-slate-400">{t.responsible || 'Sin responsable'} · {t.role || 'Sin rol'}</p><p className="text-xs text-slate-400">{t.startDate || 'Sin inicio'} → {t.endDate || 'Sin término'}</p>
        {t.milestoneId !== undefined && <p className="text-xs text-cyan-300">Hito: {milestones.find(m => m.id === t.milestoneId)?.title ?? 'Sin asignar'}</p>}
        {t.dependencyIds.length > 0 && <p className="text-xs text-slate-400">Depende de: {t.dependencyIds.map(taskName).join(', ')}</p>}
        {t.dependencyIds.some(id => tasks.find(x => x.id === id)?.status !== 'completed') && <p className="text-xs text-amber-300">Dependencias pendientes</p>}
        <select aria-label={`Estado de ${t.title}`} className={field} value={t.status} onChange={e => { if (t.id !== undefined) void changeStatus(t.id, e.target.value as TaskStatus) }}>{statuses.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
        <div className="flex gap-2"><button className={secondary} onClick={() => startTask(t)} aria-label={`Editar ${t.title}`}><Pencil size={15} /></button><button className={secondary} onClick={() => { if (t.id !== undefined) void deleteTask(t.id) }} aria-label={`Eliminar ${t.title}`}><Trash2 size={15} /></button></div>
      </article>)}
    </section>)}</div>}
    {view === 'milestones' && <div className="grid gap-3 lg:grid-cols-2">{milestones.length === 0 && <p className="text-sm text-slate-400">Todavía no hay hitos. Crea el primero.</p>}{milestones.map(m => { const related = tasks.filter(t => t.milestoneId === m.id); const p = percent(related); return <article key={m.id} className={`${panel} space-y-3`}><div className="flex justify-between gap-2"><h3 className="font-semibold text-white">{m.title}</h3><div className="flex gap-1"><button className={secondary} aria-label={`Editar ${m.title}`} onClick={() => startMilestone(m)}><Pencil size={15} /></button><button className={secondary} aria-label={`Eliminar ${m.title}`} onClick={() => { if (m.id !== undefined) void deleteMilestone(m.id) }}><Trash2 size={15} /></button></div></div><p className="text-sm text-slate-400">{m.description}</p><p className="text-xs text-slate-400"><CalendarDays className="mr-1 inline" size={14} />{m.dueDate} · {related.length} tareas · {p}%</p><div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-cyan-400" style={{ width: `${p}%` }} /></div><p className="text-xs text-slate-400">{related.length ? related.map(t => t.title).join(' · ') : 'Sin tareas asignadas'}</p></article> })}</div>}
    {view === 'timeline' && <section className={panel}><h3 className="mb-4 font-semibold">Cronograma de tareas</h3>{dated.length === 0 ? <p className="text-sm text-slate-400">Asigna fechas de inicio y término para visualizar el cronograma.</p> : <><div className="mb-4 flex justify-between text-xs text-slate-400"><span>{new Date(min).toISOString().slice(0, 10)}</span><span>{new Date(max).toISOString().slice(0, 10)}</span></div>{[...dated].sort((a, b) => a.startDate.localeCompare(b.startDate)).map(t => <div key={t.id} className="mb-4 grid gap-2 md:grid-cols-[minmax(0,1fr)_2fr]"><div><p className="text-sm">{t.title}</p><p className="text-xs text-slate-400">{t.startDate} → {t.endDate}</p></div><div className="relative h-7 rounded bg-slate-950"><div title={t.title} className={`absolute top-1 h-5 rounded ${t.status === 'completed' ? 'bg-emerald-500' : t.status === 'in_progress' ? 'bg-cyan-500' : 'bg-slate-600'}`} style={{ left: `${(dateValue(t.startDate) - min) / span * 100}%`, width: `${(dateValue(t.endDate) - dateValue(t.startDate) + 86400000) / span * 100}%` }} /></div></div>)}</>}<p className="mt-4 text-xs text-slate-400">Tareas sin fechas válidas: {tasks.length - dated.length}. El cronograma no calcula una ruta crítica.</p></section>}
  </div>
}
