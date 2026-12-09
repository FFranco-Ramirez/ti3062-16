import { useRef, useState, type ChangeEvent } from 'react'
import { Download, Upload } from 'lucide-react'
import { db } from '../lib/db'
import { secondary } from '../lib/constants'
type Row = Record<string, unknown>
async function snapshot() {
  await db.open()
  return db.transaction('r', db.tables, async () => ({
    format: 'cloudops-manager',
    schemaVersion: db.verno,
    exportedAt: new Date().toISOString(),
    tables: Object.fromEntries(
      await Promise.all(
        db.tables.map(async table => [
          table.name,
          await table.toArray()
        ])
      )
    )
  }))
}
function downloadJson(data: unknown, filename: string) {
  const blob = new Blob(
    [JSON.stringify(data, null, 2)],
    { type: 'application/json;charset=utf-8' }
  )
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export default function ProjectDataTools({
  onImported
}: {
  onImported: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  async function exportData() {
    setBusy(true)
    setFailed(false)
    try {
      const data = await snapshot()
      downloadJson(data, 'proyecto-16.json')
      setMessage(
        `Exportado: ${data.tables.projects.length} proyectos, ` +
        `${data.tables.milestones.length} hitos y ` +
        `${data.tables.tasks.length} tareas.`
      )
    } catch {
      setFailed(true)
      setMessage('No fue posible exportar los datos.')
    } finally {
      setBusy(false)
    }
  }
  async function importData(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    setBusy(true)
    setFailed(false)
    setMessage('')
    try {
      await db.open()
      const data = JSON.parse(await file.text())
      if (
        !data ||
        data.format !== 'cloudops-manager' ||
        (data.schemaVersion !== db.verno && data.schemaVersion !== 3) ||
        !data.tables ||
        typeof data.tables !== 'object'
      ) {
        throw new Error('Formato o version JSON incompatible.')
      }
      const tables = data.tables as Record<string, Row[]>
      if (data.schemaVersion === 3 && db.verno === 4) tables.academicRecords = []
      if (Object.keys(tables).length !== db.tables.length) {
        throw new Error('Cantidad de tablas incompatible.')
      }
      for (const table of db.tables) {
        const rows = tables[table.name]
        if (!Array.isArray(rows)) {
          throw new Error(`Falta la tabla ${table.name}.`)
        }
        const keys = new Set<string>()
        const path = table.schema.primKey.keyPath
        if (!path) {
          throw new Error(`Clave no compatible: ${table.name}`)
        }
        for (const row of rows) {
          if (!row || typeof row !== 'object' || Array.isArray(row)) {
            throw new Error(`Registro invalido: ${table.name}`)
          }
          const fields = Array.isArray(path) ? path : [path]
          const values = fields.map(field => row[field])
          if (values.some(value =>
            typeof value !== 'number' &&
            typeof value !== 'string'
          )) {
            throw new Error(`Clave invalida: ${table.name}`)
          }
          const key = JSON.stringify(values)
          if (keys.has(key)) {
            throw new Error(`Clave duplicada: ${table.name}`)
          }
          keys.add(key)
        }
      }
      const projectIds = new Set(
        tables.projects.map(project => project.id)
      )
      for (const table of db.tables) {
        if (table.name === 'projects') continue
        for (const row of tables[table.name]) {
          if (!projectIds.has(row.projectId)) {
            throw new Error(`Proyecto asociado inexistente: ${table.name}`)
          }
        }
      }
      const confirmed = window.confirm(
        `Se importaran ${tables.projects.length} proyectos, ` +
        `${tables.milestones.length} hitos y ` +
        `${tables.tasks.length} tareas.\n\n` +
        'Los datos actuales seran reemplazados. ' +
        'Se descargara primero una copia de respaldo.\n\n' +
        'Continuar?'
      )
      if (!confirmed) return
      downloadJson(
        await snapshot(),
        `cloudops-respaldo-${Date.now()}.json`
      )
      await db.transaction('rw', db.tables, async () => {
        for (const table of db.tables) {
          await table.clear()
        }
        for (const table of db.tables) {
          await table.bulkAdd(tables[table.name])
        }
      })
      onImported()
      setMessage('Proyecto restaurado correctamente desde JSON.')
    } catch (error) {
      setFailed(true)
      setMessage(
        error instanceof Error
          ? error.message
          : 'No fue posible importar los datos.'
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="mb-5 rounded-lg border border-slate-800 bg-slate-900/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Datos del proyecto
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Respaldo y restauracion de proyectos, hitos y tareas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={secondary}
            disabled={busy}
            onClick={() => void exportData()}
          >
            <Download size={15} className="mr-2 inline" />
            Exportar JSON
          </button>
          <button
            type="button"
            className={secondary}
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <Upload size={15} className="mr-2 inline" />
            Importar JSON
          </button>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={e => void importData(e)}
          />
        </div>
      </div>
      {message && (
        <p
          role="status"
          className={`mt-3 text-sm ${
            failed ? 'text-red-400' : 'text-emerald-400'
          }`}
        >
          {message}
        </p>
      )}
    </section>
  )
}