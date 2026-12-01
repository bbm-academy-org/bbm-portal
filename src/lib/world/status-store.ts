/**
 * The game world's status storage door (spec 633 slice 3, #639) — the only file
 * that touches `core.world_work_status`. Writes go through
 * `platformTransaction()` (every write attributed, spec 201); the author
 * (`updated_by`) and the audit journal row are written by the database.
 *
 * It holds no permission logic and no world logic: `./status-service.ts` decides
 * who may write, which statuses exist and which work ids belong to the shown
 * world. What lives here is the order of the two checks inside one locked
 * transaction — an equal status first (EARS-866), then the optimistic version
 * (EARS-865) — so neither can be raced.
 */
import { and, eq, sql } from 'drizzle-orm'

import { getMembersByIds } from '@/lib/member'
import { getPlatformDb } from '@/lib/platform/db/client'
import {
  worldWorkStatus,
  type WorldWorkStatusRow,
} from '@/lib/platform/db/schema/world/world-work-status'
import { platformTransaction, type AuditContext } from '@/lib/platform/db/transaction'

import { WORK_STATUSES, type WorkStatus } from './derive'

/** A work's saved status as members see it; a work with no row is version 0. */
export interface SavedWorkStatus {
  workId: string
  status: WorkStatus
  /** `status_changed_at`; null for a work never changed. */
  changedAt: Date | null
  /** The optimistic-lock version; 0 = no saved status yet. */
  version: number
  /**
   * The author's display name; null when unknown, never changed or the member
   * has no name. Never the e-mail: this value reaches every member's browser
   * (the panels and the conflict line), which shows «участник» for null.
   */
  changedBy: string | null
}

export interface WorkStatusWrite {
  /** The world file label (`WorldLoad.file`). */
  worldKey: string
  workId: string
  status: WorkStatus
  /** The version the member saw when they opened the card. */
  expectedVersion: number
}

/**
 * `saved` — stored, version raised; `unchanged` — equal to the current status,
 * nothing stored or journalled; `conflict` — the version moved on (or a first
 * write lost the insert race). Each carries the status now in storage.
 */
export type WorkStatusWriteOutcome =
  | { kind: 'saved'; current: SavedWorkStatus }
  | { kind: 'unchanged'; current: SavedWorkStatus }
  | { kind: 'conflict'; current: SavedWorkStatus }

/** One of the five statuses — the guard both this door and the service use. */
export function isWorkStatus(value: unknown): value is WorkStatus {
  return typeof value === 'string' && (WORK_STATUSES as readonly string[]).includes(value)
}

type StoredRow = Pick<
  WorldWorkStatusRow,
  'workId' | 'status' | 'statusChangedAt' | 'version' | 'updatedBy'
>

/** A work with no saved row: «не начато», version 0, no author, no time. */
export const NEVER_CHANGED = (workId: string): SavedWorkStatus => ({
  workId,
  status: 'not_started',
  changedAt: null,
  version: 0,
  changedBy: null,
})

async function authorNames(ids: Array<number | null>): Promise<Map<number, string>> {
  const known = [...new Set(ids.filter((id): id is number => id !== null))]
  const members = await getMembersByIds(known)
  // A member without a display name stays unnamed (null → «участник» on the
  // client) — the e-mail is never a fallback, it would leak to every member.
  return new Map(
    members.flatMap((m) => {
      const name = m.name?.trim()
      return name ? [[m.id, name] as const] : []
    }),
  )
}

async function toSaved(rows: StoredRow[]): Promise<SavedWorkStatus[]> {
  const names = await authorNames(rows.map((r) => r.updatedBy))
  return rows.map((row) => ({
    workId: row.workId,
    // The CHECK keeps the column inside the vocabulary; the guard only narrows.
    status: isWorkStatus(row.status) ? row.status : 'not_started',
    changedAt: row.statusChangedAt,
    version: row.version,
    changedBy: row.updatedBy === null ? null : (names.get(row.updatedBy) ?? null),
  }))
}

const COLUMNS = {
  workId: worldWorkStatus.workId,
  status: worldWorkStatus.status,
  statusChangedAt: worldWorkStatus.statusChangedAt,
  version: worldWorkStatus.version,
  updatedBy: worldWorkStatus.updatedBy,
}

/**
 * Every saved status of one world file, keyed by work id — including rows whose
 * work id is not in the current file (EARS-867: kept, left out by the caller).
 */
export async function readSavedStatuses(worldKey: string): Promise<Map<string, SavedWorkStatus>> {
  const rows = await getPlatformDb()
    .select(COLUMNS)
    .from(worldWorkStatus)
    .where(eq(worldWorkStatus.worldKey, worldKey))
  return new Map((await toSaved(rows)).map((s) => [s.workId, s]))
}

/** One status a stand seed puts in place, with the change time it should carry. */
export interface SeededWorkStatus {
  workId: string
  status: WorkStatus
  statusChangedAt: Date
}

/**
 * The acceptance-stand seed's door (#644, `tools/platform/world-acceptance-seed.ts`):
 * puts each given status in place with its OWN `status_changed_at` — the one
 * thing a member's write cannot do, and the reason staleness is a domain column
 * (spec 633: `updated_at` cannot be seeded). One attributed transaction; an
 * existing row's version is raised, so a card a tester left open is refused
 * rather than silently overwritten (EARS-865). Never called by the portal: the
 * seed's own locks keep it off production and off every file but the stand's.
 */
export async function overwriteWorkStatuses(
  ctx: AuditContext,
  worldKey: string,
  rows: readonly SeededWorkStatus[],
): Promise<void> {
  if (rows.length === 0) return
  await platformTransaction(ctx, async (tx) => {
    for (const row of rows) {
      await tx
        .insert(worldWorkStatus)
        .values({
          worldKey,
          workId: row.workId,
          status: row.status,
          statusChangedAt: row.statusChangedAt,
          version: 1,
        })
        .onConflictDoUpdate({
          target: [worldWorkStatus.worldKey, worldWorkStatus.workId],
          set: {
            status: row.status,
            statusChangedAt: row.statusChangedAt,
            version: sql`${worldWorkStatus.version} + 1`,
          },
        })
    }
  })
}

type RawOutcome = { kind: WorkStatusWriteOutcome['kind']; row: StoredRow | null }

/**
 * One status change. The row is locked for the decision; a work with no row is
 * «не начато» at version 0, and its first write is an insert that loses to a
 * concurrent first write through the (world_key, work_id) unique index — the
 * loser is re-decided against the winner's row, so it is `unchanged` when it
 * picked the same status and `conflict` otherwise.
 */
export async function writeWorkStatus(
  ctx: AuditContext,
  write: WorkStatusWrite,
): Promise<WorkStatusWriteOutcome> {
  const key = and(
    eq(worldWorkStatus.worldKey, write.worldKey),
    eq(worldWorkStatus.workId, write.workId),
  )

  const raw = await platformTransaction(ctx, async (tx): Promise<RawOutcome> => {
    const decide = (row: StoredRow | null): RawOutcome['kind'] | null => {
      const status = row?.status ?? 'not_started'
      const version = row?.version ?? 0
      if (status === write.status) return 'unchanged' // EARS-866, before the version
      if (version !== write.expectedVersion) return 'conflict' // EARS-865
      return null
    }

    const [row] = await tx.select(COLUMNS).from(worldWorkStatus).where(key).for('update')
    const early = decide(row ?? null)
    if (early) return { kind: early, row: row ?? null }

    if (row) {
      const [updated] = await tx
        .update(worldWorkStatus)
        .set({
          status: write.status,
          statusChangedAt: sql`now()`,
          version: row.version + 1,
        })
        .where(and(key, eq(worldWorkStatus.version, row.version)))
        .returning(COLUMNS)
      return { kind: 'saved', row: updated }
    }

    const [inserted] = await tx
      .insert(worldWorkStatus)
      .values({
        worldKey: write.worldKey,
        workId: write.workId,
        status: write.status,
        statusChangedAt: sql`now()`,
        version: 1,
      })
      .onConflictDoNothing({ target: [worldWorkStatus.worldKey, worldWorkStatus.workId] })
      .returning(COLUMNS)
    if (inserted) return { kind: 'saved', row: inserted }

    // Lost the insert race: a new statement sees the winner's committed row.
    const [winner] = await tx.select(COLUMNS).from(worldWorkStatus).where(key)
    return { kind: decide(winner ?? null) ?? 'conflict', row: winner ?? null }
  })

  const current = raw.row ? (await toSaved([raw.row]))[0] : NEVER_CHANGED(write.workId)
  return { kind: raw.kind, current }
}
