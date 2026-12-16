import { authenticated, boolean, date, entity, text, uuid } from '@microsoft/rayfin-core';

@entity()
@authenticated(['create', 'read', 'update'])
export class Pipeline_run_History {
  @uuid() id!: string;
  @text({ max: 36 }) pipelineId!: string;
  @text({ max: 36, optional: true }) jobInstanceId?: string;
  @text({ max: 100 }) approvalText!: string;
  @text({ max: 64 }) status!: string;
  @boolean({ default: false }) isTerminal!: boolean;
  @date() startedAt!: Date;
  @date({ optional: true }) lastSyncedAt?: Date;
  @text({ max: 500, optional: true }) syncError?: string;
}
