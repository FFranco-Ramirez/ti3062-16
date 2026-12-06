import Dexie, { type EntityTable } from 'dexie'

export interface Project {
    id?: number
    name: string
    description: string
    createdAt: string
}

export type TaskStatus =
    | 'pending'
    | 'in_progress'
    | 'completed'

export interface Task {
    id?: number
    projectId: number
    title: string
    description: string
    status: TaskStatus
    responsible: string
    role: string
    startDate: string
    endDate: string
    createdAt: string
}

const db = new Dexie('CloudOpsDatabase') as Dexie & {
    projects: EntityTable<Project, 'id'>
    tasks: EntityTable<Task, 'id'>
}

db.version(1).stores({
    projects: '++id, name, createdAt',
    tasks: '++id, projectId, status, role, endDate',
})

export { db }
