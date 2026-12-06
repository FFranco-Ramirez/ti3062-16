import type { TaskStatus } from './db'

export const statuses: { value: TaskStatus; label: string }[] = [
    { value: 'pending', label: 'Pendiente' },
    { value: 'in_progress', label: 'En progreso' },
    { value: 'completed', label: 'Completada' },
]

export const field =
    'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200'

export const panel =
    'rounded-xl border border-slate-800 bg-[#101827] p-5'

export const primary =
    'rounded-lg bg-cyan-700 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-600'

export const secondary =
    'rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800'
