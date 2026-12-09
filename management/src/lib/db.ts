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

export type AnalysisItemCategory = 'actor' | 'process' | 'need' | 'characteristic' | 'dependency' | 'limitation'
export interface ProjectAnalysis {
  id?: number
  projectId: number
  context: string
  problem: string
  createdAt: string
  updatedAt: string
}
export interface AnalysisItem {
  id?: number
  projectId: number
  category: AnalysisItemCategory
  title: string
  description: string
  impact: string
  createdAt: string
  updatedAt: string
}
export type RequirementType = 'functional' | 'non_functional'
export type RequirementPriority = 'high' | 'medium' | 'low'
export type RequirementStatus = 'draft' | 'defined' | 'validated'
export interface Requirement {
  id?: number
  projectId: number
  code: string
  type: RequirementType
  title: string
  description: string
  rationale: string
  acceptanceCriteria: string
  priority: RequirementPriority
  status: RequirementStatus
  linkedTaskIds: number[]
  createdAt: string
  updatedAt: string
}

export interface AcademicRecord { id?: number; projectId: number; section: string; code: string; title: string; detail: string; expected: string; observed: string; status: string; control: string; requirement: string; taskIds: number[]; source: string; evidence: {label:string; data:string}[] }

const db = new Dexie('CloudOpsDatabase') as Dexie & {
  projects: EntityTable<Project, 'id'>
  tasks: EntityTable<Task, 'id'>
  milestones: EntityTable<Milestone, 'id'>
  projectAnalyses: EntityTable<ProjectAnalysis, 'id'>
  analysisItems: EntityTable<AnalysisItem, 'id'>
  requirements: EntityTable<Requirement, 'id'>
  academicRecords: EntityTable<AcademicRecord, 'id'>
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
// v3 adds new tables and preserves existing project, task and milestone records.
db.version(3).stores({
  projects: '++id, name, createdAt',
  tasks: '++id, projectId, status, role, endDate, milestoneId',
  milestones: '++id, projectId, dueDate',
  projectAnalyses: '++id, &projectId, updatedAt',
  analysisItems: '++id, projectId, category, createdAt',
  requirements: '++id, projectId, type, code, createdAt',
})

db.version(4).stores({academicRecords: '++id, projectId, section, code'})

export { db }
