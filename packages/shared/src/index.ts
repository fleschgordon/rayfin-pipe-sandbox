/**
 * Browser-safe contracts shared by the data registration package and frontend.
 *
 * Keep each record shape aligned with its decorated runtime entity in
 * `@rayfin-app/data`. This package must stay isomorphic, so do not import the
 * decorated classes here.
 */
export interface PipelineRunRecord {
  id: string;
  pipelineId: string;
  jobInstanceId?: string | null;
  approvalText: string;
  status: string;
  isTerminal: boolean;
  startedAt: string | Date;
  lastSyncedAt?: string | Date | null;
  syncError?: string | null;
}

export interface TodoRecord {
  id: string;
  title: string;
  description?: string | null;
  status: 'open' | 'in-progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  dueDate?: string | null;
  completed: boolean;
  completedAt?: string | Date | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  owner_id: string;
}

export type UniversalAppSchema = {
  Pipeline_run_History: PipelineRunRecord;
  Todo: TodoRecord;
};
