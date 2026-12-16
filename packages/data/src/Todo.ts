import {
  boolean,
  date,
  entity,
  role,
  set,
  text,
  uuid,
} from '@microsoft/rayfin-core';

@entity()
@role('authenticated', '*', {
  policy: (claims, item) => claims.sub.eq(item.owner_id),
})
export class Todo {
  @uuid() id!: string;
  @text({ min: 1, max: 200 }) title!: string;
  @text({ optional: true, max: 2000 }) description?: string;
  @set('open', 'in-progress', 'done') status!: 'open' | 'in-progress' | 'done';
  @set('low', 'medium', 'high') priority!: 'low' | 'medium' | 'high';
  @text({ optional: true, max: 10 }) dueDate?: string;
  @boolean({ default: false }) completed!: boolean;
  @date({ optional: true }) completedAt?: Date;
  @date() createdAt!: Date;
  @date() updatedAt!: Date;
  @text({ max: 200 }) owner_id!: string;
}
