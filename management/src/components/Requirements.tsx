import { useEffect, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ClipboardList, Plus, Pencil, Trash2, Save, X, Link2, CheckCircle2 } from 'lucide-react'
import {
  db,
  type AnalysisItem,
  type AnalysisItemCategory,
  type ProjectAnalysis,
  type Requirement,
  type RequirementPriority,
  type RequirementStatus,
  type RequirementType,
  type Task,
} from '../lib/db'
import { field, panel, primary, secondary } from '../lib/constants'

const categories: { id: AnalysisItemCategory; title: string; help: string }[] = [
  { id: 'actor', title: 'Actores involucrados', help: 'Personas o roles que interactúan con la solución.' },
  { id: 'process', title: 'Procesos afectados', help: 'Procesos actuales que necesitan apoyo o mejora.' },
  { id: 'need', title: 'Necesidades críticas', help: 'Necesidades que justifican la solución.' },
  { id: 'characteristic', title: 'Características clave', help: 'Entre 3 y 5 características técnicas que orientan el diseño, según la pauta.' },
  { id: 'dependency', title: 'Dependencias críticas', help: 'Componentes, servicios o condiciones necesarios para operar.' },
  { id: 'limitation', title: 'Limitaciones técnicas y normativas', help: 'Restricciones que condicionan el diseño o la implementación.' },
]
const priorityLabels: Record<RequirementPriority, string> = { high: 'Alta', medium: 'Media', low: 'Baja' }
const statusLabels: Record<RequirementStatus, string> = { draft: 'Borrador', defined: 'Definido', validated: 'Validado' }

function blankItem(projectId: number, category: AnalysisItemCategory): AnalysisItem {
  const now = new Date().toISOString()
  return { projectId, category, title: '', description: '', impact: '', createdAt: now, updatedAt: now }
}
function blankRequirement(projectId: number, type: RequirementType): Requirement {
  const now = new Date().toISOString()
  return {
    projectId, code: '', type, title: '', description: '', rationale: '', acceptanceCriteria: '',
    priority: 'medium', status: 'draft', linkedTaskIds: [], createdAt: now, updatedAt: now,
  }
}

export default function Requirements({ projectId }: { projectId: number }) {
  const analysis = useLiveQuery<ProjectAnalysis | undefined, ProjectAnalysis | undefined>(
    () => db.projectAnalyses.where('projectId').equals(projectId).first(), [projectId], undefined,
  )
  const items = useLiveQuery<AnalysisItem[], AnalysisItem[]>(
    () => db.analysisItems.where('projectId').equals(projectId).toArray(), [projectId], [],
  )
  const requirements = useLiveQuery<Requirement[], Requirement[]>(
    () => db.requirements.where('projectId').equals(projectId).toArray(), [projectId], [],
  )
  const tasks = useLiveQuery<Task[], Task[]>(
    () => db.tasks.where('projectId').equals(projectId).toArray(), [projectId], [],
  )

  const [analysisForm, setAnalysisForm] = useState({ context: '', problem: '' })
  const [itemForm, setItemForm] = useState<AnalysisItem | null>(null)
  const [reqForm, setReqForm] = useState<Requirement | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    setAnalysisForm({ context: analysis?.context ?? '', problem: analysis?.problem ?? '' })
  }, [analysis?.id, analysis?.updatedAt, projectId])

  const functional = requirements.filter(r => r.type === 'functional')
  const nonFunctional = requirements.filter(r => r.type === 'non_functional')
  const characteristicCount = items.filter(i => i.category === 'characteristic').length

  async function saveAnalysis(e: FormEvent) {
    e.preventDefault()
    const now = new Date().toISOString()
    try {
      await db.projectAnalyses.put({
        ...(analysis?.id !== undefined ? { id: analysis.id } : {}),
        projectId, context: analysisForm.context.trim(), problem: analysisForm.problem.trim(),
        createdAt: analysis?.createdAt ?? now, updatedAt: now,
      })
      setError(''); setMessage('Contexto y problemática guardados.')
    } catch { setError('No se pudo guardar el análisis.'); setMessage('') }
  }

  function editItem(category: AnalysisItemCategory, item?: AnalysisItem) {
    setItemForm(item ? { ...item } : blankItem(projectId, category))
    setReqForm(null); setError(''); setMessage('')
  }

  async function saveItem(e: FormEvent) {
    e.preventDefault()
    if (!itemForm) return
    const value = { ...itemForm, title: itemForm.title.trim(), description: itemForm.description.trim(), impact: itemForm.impact.trim(), updatedAt: new Date().toISOString() }
    if (!value.title || !value.description) { setError('Completa el título y la descripción.'); return }
    try {
      if (value.id === undefined) await db.analysisItems.add(value)
      else await db.analysisItems.update(value.id, value)
      setItemForm(null); setError(''); setMessage('Elemento guardado.')
    } catch { setError('No se pudo guardar el elemento.'); setMessage('') }
  }

  async function removeItem(id: number) {
    if (!window.confirm('¿Eliminar este elemento del análisis?')) return
    try { await db.analysisItems.delete(id); setError(''); setMessage('Elemento eliminado.') }
    catch { setError('No se pudo eliminar el elemento.'); setMessage('') }
  }

  function editRequirement(type: RequirementType, requirement?: Requirement) {
    setReqForm(requirement ? { ...requirement, linkedTaskIds: [...(requirement.linkedTaskIds ?? [])] } : blankRequirement(projectId, type))
    setItemForm(null); setError(''); setMessage('')
  }

  async function nextCode(type: RequirementType) {
    const all = await db.requirements.where('projectId').equals(projectId).toArray()
    const prefix = type === 'functional' ? 'RF' : 'RNF'
    const highest = all.filter(r => r.type === type).reduce((max, r) => {
      const match = r.code.match(/-(\d+)$/)
      return match ? Math.max(max, Number(match[1])) : max
    }, 0)
    return `${prefix}-${String(highest + 1).padStart(2, '0')}`
  }

  async function saveRequirement(e: FormEvent) {
    e.preventDefault()
    if (!reqForm) return
    const value = {
      ...reqForm,
      title: reqForm.title.trim(), description: reqForm.description.trim(),
      rationale: reqForm.rationale.trim(), acceptanceCriteria: reqForm.acceptanceCriteria.trim(),
      linkedTaskIds: reqForm.linkedTaskIds.filter(id => tasks.some(t => t.id === id)),
      updatedAt: new Date().toISOString(),
    }
    if (!value.title || !value.description) { setError('Completa el título y la descripción del requerimiento.'); return }
    try {
      if (value.id === undefined) {
        value.code = await nextCode(value.type)
        await db.requirements.add(value)
      } else {
        const existing = await db.requirements.get(value.id)
        if (!existing) throw new Error('El requerimiento ya no existe.')
        value.code = existing.type === value.type ? existing.code : await nextCode(value.type)
        await db.requirements.update(value.id, value)
      }
      setReqForm(null); setError(''); setMessage('Requerimiento guardado.')
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar el requerimiento.'); setMessage('') }
  }

  async function removeRequirement(id: number) {
    if (!window.confirm('¿Eliminar este requerimiento?')) return
    try { await db.requirements.delete(id); setError(''); setMessage('Requerimiento eliminado.') }
    catch { setError('No se pudo eliminar el requerimiento.'); setMessage('') }
  }

  function toggleTask(taskId: number, checked: boolean) {
    setReqForm(current => {
      if (!current) return null
      const linkedTaskIds = checked
        ? [...new Set([...current.linkedTaskIds, taskId])]
        : current.linkedTaskIds.filter(id => id !== taskId)
      return { ...current, linkedTaskIds }
    })
  }

  function requirementList(list: Requirement[]) {
    if (!list.length) return <p className="text-sm text-slate-500">Todavía no hay requerimientos registrados.</p>
    return <div className="space-y-3">{list.map(r => {
      const related = tasks.filter(t => r.linkedTaskIds.includes(t.id ?? -1))
      return <article key={r.id} className="rounded-lg border border-slate-800 bg-slate-950 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-cyan-900 bg-cyan-950/50 px-2 py-1 text-xs font-semibold text-cyan-300">{r.code}</span>
              <span className="text-xs text-slate-500">Prioridad {priorityLabels[r.priority]}</span>
              <span className="text-xs text-slate-500">{statusLabels[r.status]}</span>
            </div>
            <h4 className="mt-2 font-semibold text-white">{r.title}</h4>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{r.description}</p>
          </div>
          <div className="flex gap-2">
            <button className={secondary} onClick={() => editRequirement(r.type, r)} aria-label={`Editar ${r.code}`}><Pencil size={15} /></button>
            {r.id !== undefined && <button className={secondary} onClick={() => void removeRequirement(r.id!)} aria-label={`Eliminar ${r.code}`}><Trash2 size={15} /></button>}
          </div>
        </div>
        {r.rationale && <p className="mt-3 text-sm text-slate-400"><strong className="text-slate-300">Justificación:</strong> {r.rationale}</p>}
        {r.acceptanceCriteria && <p className="mt-2 text-sm text-slate-400"><strong className="text-slate-300">Criterio de aceptación:</strong> {r.acceptanceCriteria}</p>}
        <div className="mt-3 border-t border-slate-800 pt-3">
          <p className="flex items-center gap-2 text-xs text-slate-500"><Link2 size={13} /> Trazabilidad con tareas</p>
          {related.length ? <p className="mt-1 text-xs text-slate-300">{related.map(t => t.title).join(' · ')}</p> : <p className="mt-1 text-xs text-amber-300">Sin tareas vinculadas todavía.</p>}
        </div>
      </article>
    })}</div>
  }

  return <div className="space-y-5">
    <section className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><div className="flex items-center gap-2"><ClipboardList className="text-cyan-400" /><h3 className="text-lg font-semibold text-white">Análisis del problema y requerimientos</h3></div>
          <p className="mt-2 max-w-3xl text-sm text-slate-400">Registra la información que fundamenta el diseño de la solución. Los datos quedan asociados al proyecto activo y se guardan en este navegador.</p></div>
        <span className="rounded-full border border-cyan-900 bg-cyan-950/40 px-3 py-1 text-xs text-cyan-300">v0.3.0</span>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3"><p className="text-xs text-slate-500">Requerimientos funcionales</p><p className="mt-1 text-2xl font-bold text-white">{functional.length}<span className="ml-1 text-xs font-normal text-slate-500">/ 4 mínimo pauta</span></p></div>
        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3"><p className="text-xs text-slate-500">No funcionales</p><p className="mt-1 text-2xl font-bold text-white">{nonFunctional.length}<span className="ml-1 text-xs font-normal text-slate-500">/ 4 mínimo pauta</span></p></div>
        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3"><p className="text-xs text-slate-500">Características clave</p><p className="mt-1 text-2xl font-bold text-white">{characteristicCount}<span className="ml-1 text-xs font-normal text-slate-500">/ objetivo 3–5</span></p></div>
        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3"><p className="text-xs text-slate-500">Elementos de análisis</p><p className="mt-1 text-2xl font-bold text-white">{items.length}</p></div>
      </div>
      <p className="mt-3 text-xs text-slate-500">Los valores de referencia orientan el cumplimiento de la pauta; no bloquean registros adicionales.</p>
    </section>

    {error && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{error}</p>}
    {message && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950/40 p-3 text-sm text-emerald-300">{message}</p>}

    <section className={panel}>
      <h3 className="mb-4 font-semibold text-white">1. Contexto y problemática</h3>
      <form onSubmit={e => void saveAnalysis(e)} className="space-y-3">
        <label className="block text-sm text-slate-300">Contexto del proyecto<textarea className={field + ' mt-1 min-h-24'} value={analysisForm.context} onChange={e => setAnalysisForm(v => ({ ...v, context: e.target.value }))} placeholder="Describe el escenario, contexto y usuarios involucrados..." /></label>
        <label className="block text-sm text-slate-300">Descripción de la problemática<textarea className={field + ' mt-1 min-h-28'} value={analysisForm.problem} onChange={e => setAnalysisForm(v => ({ ...v, problem: e.target.value }))} placeholder="Explica el problema que se busca resolver, sus causas y consecuencias..." /></label>
        <button className={primary}><Save size={15} className="mr-1 inline" /> Guardar análisis</button>
      </form>
    </section>

    <section className={panel}>
      <h3 className="font-semibold text-white">2. Elementos del análisis</h3>
      <p className="mb-4 mt-1 text-sm text-slate-400">Agrega, edita o elimina elementos en cada categoría. No hay un límite artificial de registros.</p>
      {itemForm && <form onSubmit={e => void saveItem(e)} className="mb-5 space-y-3 rounded-lg border border-cyan-900 bg-slate-950 p-4">
        <div className="flex items-center justify-between"><h4 className="font-semibold text-white">{itemForm.id === undefined ? 'Nuevo elemento' : 'Editar elemento'}</h4><button type="button" className={secondary} onClick={() => setItemForm(null)}><X size={15} /></button></div>
        <label className="block text-sm">Categoría<select className={field + ' mt-1'} value={itemForm.category} onChange={e => setItemForm(v => v ? { ...v, category: e.target.value as AnalysisItemCategory } : null)}>{categories.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
        <label className="block text-sm">Título<input required className={field + ' mt-1'} value={itemForm.title} onChange={e => setItemForm(v => v ? { ...v, title: e.target.value } : null)} /></label>
        <label className="block text-sm">Descripción<textarea required className={field + ' mt-1 min-h-20'} value={itemForm.description} onChange={e => setItemForm(v => v ? { ...v, description: e.target.value } : null)} /></label>
        <label className="block text-sm">Impacto o relación con el diseño<textarea className={field + ' mt-1 min-h-16'} value={itemForm.impact} onChange={e => setItemForm(v => v ? { ...v, impact: e.target.value } : null)} /></label>
        <div className="flex flex-wrap gap-2"><button className={primary}><Save size={15} className="mr-1 inline" /> Guardar elemento</button><button type="button" className={secondary} onClick={() => setItemForm(null)}>Cancelar</button></div>
      </form>}
      <div className="grid gap-3 lg:grid-cols-2">
        {categories.map(category => {
          const rows = items.filter(item => item.category === category.id)
          return <article key={category.id} className="rounded-lg border border-slate-800 bg-slate-950 p-4">
            <div className="flex items-start justify-between gap-2"><div><h4 className="font-medium text-white">{category.title}</h4><p className="mt-1 text-xs text-slate-500">{category.help}</p></div><span className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-300">{rows.length}</span></div>
            <button className={`${secondary} mt-3 w-full`} onClick={() => editItem(category.id)}><Plus size={14} className="mr-1 inline" /> Agregar</button>
            <div className="mt-3 space-y-2">
              {!rows.length && <p className="text-xs text-slate-600">Sin elementos registrados.</p>}
              {rows.map(item => <div key={item.id} className="rounded-md border border-slate-800 p-3">
                <div className="flex items-start justify-between gap-2"><p className="text-sm font-medium text-slate-200">{item.title}</p><div className="flex gap-1"><button className={secondary} onClick={() => editItem(category.id, item)} aria-label={`Editar ${item.title}`}><Pencil size={13} /></button>{item.id !== undefined && <button className={secondary} onClick={() => void removeItem(item.id!)} aria-label={`Eliminar ${item.title}`}><Trash2 size={13} /></button>}</div></div>
                <p className="mt-1 whitespace-pre-wrap text-xs text-slate-400">{item.description}</p>
                {item.impact && <p className="mt-2 whitespace-pre-wrap text-xs text-cyan-200/80">{item.impact}</p>}
              </div>)}
            </div>
          </article>
        })}
      </div>
    </section>

    <section className={panel}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-white">3. Requerimientos funcionales</h3><p className="mt-1 text-sm text-slate-400">Definen las funciones que debe realizar la aplicación.</p></div><button className={primary} onClick={() => editRequirement('functional')}><Plus size={15} className="mr-1 inline" /> Nuevo RF</button></div>
      {requirementList(functional)}
    </section>

    <section className={panel}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-white">4. Requerimientos no funcionales</h3><p className="mt-1 text-sm text-slate-400">Definen atributos de calidad como seguridad, disponibilidad y rendimiento.</p></div><button className={primary} onClick={() => editRequirement('non_functional')}><Plus size={15} className="mr-1 inline" /> Nuevo RNF</button></div>
      {requirementList(nonFunctional)}
    </section>

    {reqForm && <section className={`${panel} border-cyan-800`}>
      <form onSubmit={e => void saveRequirement(e)} className="space-y-3">
        <div className="flex items-center justify-between"><h3 className="font-semibold text-white">{reqForm.id === undefined ? 'Nuevo requerimiento' : `Editar ${reqForm.code}`}</h3><button type="button" className={secondary} onClick={() => setReqForm(null)}><X size={15} /></button></div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-sm">Tipo<select className={field + ' mt-1'} value={reqForm.type} onChange={e => setReqForm(v => v ? { ...v, type: e.target.value as RequirementType } : null)}><option value="functional">Funcional (RF)</option><option value="non_functional">No funcional (RNF)</option></select></label>
          <label className="block text-sm">Prioridad<select className={field + ' mt-1'} value={reqForm.priority} onChange={e => setReqForm(v => v ? { ...v, priority: e.target.value as RequirementPriority } : null)}><option value="high">Alta</option><option value="medium">Media</option><option value="low">Baja</option></select></label>
          <label className="block text-sm md:col-span-2">Nombre<input required className={field + ' mt-1'} value={reqForm.title} onChange={e => setReqForm(v => v ? { ...v, title: e.target.value } : null)} /></label>
          <label className="block text-sm md:col-span-2">Descripción<textarea required className={field + ' mt-1 min-h-20'} value={reqForm.description} onChange={e => setReqForm(v => v ? { ...v, description: e.target.value } : null)} /></label>
          <label className="block text-sm md:col-span-2">Justificación<textarea className={field + ' mt-1 min-h-16'} value={reqForm.rationale} onChange={e => setReqForm(v => v ? { ...v, rationale: e.target.value } : null)} /></label>
          <label className="block text-sm md:col-span-2">Criterio de aceptación<textarea className={field + ' mt-1 min-h-16'} value={reqForm.acceptanceCriteria} onChange={e => setReqForm(v => v ? { ...v, acceptanceCriteria: e.target.value } : null)} placeholder="¿Cómo comprobaremos que se cumple?" /></label>
          <label className="block text-sm">Estado de definición<select className={field + ' mt-1'} value={reqForm.status} onChange={e => setReqForm(v => v ? { ...v, status: e.target.value as RequirementStatus } : null)}><option value="draft">Borrador</option><option value="defined">Definido</option><option value="validated">Validado</option></select></label>
        </div>
        <fieldset className="rounded-lg border border-slate-700 p-3"><legend className="px-1 text-sm text-slate-300">Vincular con tareas de planificación</legend>
          {!tasks.length && <p className="text-xs text-slate-500">Primero registra tareas en Planificación.</p>}
          <div className="mt-1 grid gap-2 md:grid-cols-2">{tasks.map(task => <label key={task.id} className="flex items-start gap-2 text-sm text-slate-300"><input type="checkbox" className="mt-1" checked={reqForm.linkedTaskIds.includes(task.id ?? -1)} onChange={e => { if (task.id !== undefined) toggleTask(task.id, e.target.checked) }} />{task.title}</label>)}</div>
        </fieldset>
        <div className="flex flex-wrap gap-2"><button className={primary}><Save size={15} className="mr-1 inline" /> Guardar requerimiento</button><button type="button" className={secondary} onClick={() => setReqForm(null)}>Cancelar</button></div>
      </form>
    </section>}

    <section className={panel}>
      <div className="mb-4 flex items-center gap-2"><CheckCircle2 className="text-cyan-400" /><h3 className="font-semibold text-white">5. Matriz de trazabilidad inicial</h3></div>
      <p className="mb-3 text-sm text-slate-400">Relaciona los requerimientos con tareas de planificación. En versiones posteriores se ampliará a controles NIST, pruebas y evidencias.</p>
      {!requirements.length ? <p className="text-sm text-slate-500">Registra requerimientos para comenzar la trazabilidad.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[600px] border-collapse text-left text-sm">
        <thead><tr className="border-b border-slate-700 text-xs uppercase text-slate-500"><th className="p-2">ID</th><th className="p-2">Requerimiento</th><th className="p-2">Tareas relacionadas</th><th className="p-2">Estado</th></tr></thead>
        <tbody>{requirements.map(r => <tr key={r.id} className="border-b border-slate-800 align-top"><td className="p-2 font-semibold text-cyan-300">{r.code}</td><td className="p-2 text-slate-200">{r.title}</td><td className="p-2 text-slate-400">{tasks.filter(t => r.linkedTaskIds.includes(t.id ?? -1)).map(t => t.title).join(', ') || 'Sin vincular'}</td><td className="p-2 text-slate-400">{statusLabels[r.status]}</td></tr>)}</tbody>
      </table></div>}
    </section>
  </div>
}
