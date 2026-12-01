/**
 * `core.world_work_status` — the saved status of one work of the game world
 * (spec 633 slice 3, #639; Requirements G).
 *
 * Statuses are state, not meaning: the work itself lives in `world.yaml` in the
 * maps repo, its status lives here, and the portal is the only writer. A row is
 * keyed by the world file (`world_key`, the `repo@branch · path` label the
 * loader reports) and the work id, and appears on the first change — a work with
 * no row is «не начато» at version 0 (EARS-859, EARS-865). Rows are never
 * deleted: a work id that leaves the file keeps its row and uses it again when
 * it returns (EARS-867).
 *
 * `version` is the optimistic-lock counter (EARS-865) and `status_changed_at`
 * the domain change time shown to members; the author is `updated_by`, stamped
 * by the database from the write's audit context (`auditColumns()`), and every
 * change is journalled by value in `core.audit_event` (EARS-864, spec 201).
 *
 * The CHECK names the five statuses of `src/lib/world/derive.ts`
 * (`WORK_STATUSES`) literally: a schema file does not import a module's library.
 * `tests/unit/world-status-schema.spec.ts` pins the two lists together.
 */
import { sql } from 'drizzle-orm'
import { check, integer, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

import { auditColumns } from '../audit-columns'
import { core } from '../core'

export const WORLD_WORK_STATUS_VALUES = [
  'not_started',
  'in_progress',
  'delivering',
  'waiting',
  'done',
] as const

export const worldWorkStatus = core.table(
  'world_work_status',
  {
    id: serial('id').primaryKey(),
    worldKey: text('world_key').notNull(),
    workId: text('work_id').notNull(),
    status: text('status').notNull(),
    statusChangedAt: timestamp('status_changed_at', { withTimezone: true }).notNull().defaultNow(),
    version: integer('version').notNull(),
    ...auditColumns(),
  },
  (table) => [
    check(
      'world_work_status_status_allowed',
      sql`${table.status} in ('not_started', 'in_progress', 'delivering', 'waiting', 'done')`,
    ),
    check('world_work_status_version_positive', sql`${table.version} > 0`),
    check('world_work_status_world_key_present', sql`btrim(${table.worldKey}) <> ''`),
    check('world_work_status_work_id_present', sql`btrim(${table.workId}) <> ''`),
    uniqueIndex('world_work_status_world_work_unique').on(table.worldKey, table.workId),
  ],
)

export type WorldWorkStatusRow = typeof worldWorkStatus.$inferSelect
