import Dexie, { type EntityTable } from 'dexie'

export interface Project {
  id?: number
  name: string
  description: string
  createdAt: string
}
export type TaskStatus = 'pending' | 'in_progress' | 'completed'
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
  milestoneId?: number
  dependencyIds: number[]
}
export interface Milestone {
  id?: number
  projectId: number
  title: string
  description: string
  dueDate: string
  createdAt: string
}

const db = new Dexie('CloudOpsDatabase') as Dexie & {
  projects: EntityTable<Project, 'id'>
  tasks: EntityTable<Task, 'id'>
  milestones: EntityTable<Milestone, 'id'>
}

db.version(1).stores({
  projects: '++id, name, createdAt',
  tasks: '++id, projectId, status, role, endDate',
})
db.version(2).stores({
  projects: '++id, name, createdAt',
  tasks: '++id, projectId, status, role, endDate, milestoneId',
  milestones: '++id, projectId, dueDate',
}).upgrade(tx => tx.table('tasks').toCollection().modify(task => {
  if (!Array.isArray(task.dependencyIds)) task.dependencyIds = []
}))

export { db }
