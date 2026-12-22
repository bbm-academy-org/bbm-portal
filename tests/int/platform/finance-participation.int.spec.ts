// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import {
  assertFinanceLedgerAccess,
  assertFinanceReferenceAccess,
  changeParticipations,
  createProject,
  deleteReferenceRow,
  eligibleVoters,
  FinanceAccessRefusal,
  FinanceRefusal,
  listParticipations,
  retireReferenceRow,
  type FinanceActor,
} from '@/lib/finance'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { platformTransaction } from '@/lib/platform/db/transaction'

import { listReport, runParticipationFile } from '../../../tools/platform/finance-participation'
import { auditEventsFor, auditWatermark, refusalText } from './audit-helpers'
import {
  ADMIN,
  APPROVER,
  ENTRY,
  FIXTURE_AUDIT_CTX,
  MEMBER,
  fixtureWrite,
  fundProjectId,
  seedMember,
  truncateFinanceTables,
} from './finance-helpers'

/**
 * Participation roles — spec 748 (issue #748), against the really migrated
 * database: the assignment and its history, who may decide it, the supervised
 * command and the question «who may vote on project X on day D». All people are
 * invented (EARS-1128); the cast is the spec's own table of examples.
 */
const db = getPlatformDb()
const DAY = '2027-03-10'
const BASIS = 'решение владельца, 2026-12-15'
const CLI = 'cli:finance-participation' as const

const email = (who: string) => `${who}@example.test`

let x: number
let y: number
let fund: number

beforeEach(async () => {
  await truncateFinanceTables()
  await seedMember(ADMIN.email, 'Admin Person')
  // Not in the order of the names: ids follow this order, so an answer left in the
  // order of ids is seen as wrong (EARS-1130).
  for (const [slug, name] of [
    ['kira', 'Кира'],
    ['egor', 'Егор'],
    ['boris', 'Борис'],
    ['igor', 'Игорь'],
    ['dina', 'Дина'],
    ['gleb', 'Глеб'],
    ['anna', 'Анна'],
    ['zhanna', 'Жанна'],
    ['vera', 'Вера'],
  ]) {
    await seedMember(email(slug), name)
  }
  x = (await createProject(ADMIN, { name: 'Проект X' })).id
  y = (await createProject(ADMIN, { name: 'Проект Y' })).id
  fund = await fundProjectId()
})

afterAll(async () => {
  await closePlatformDb()
})

const add = (who: string, role: string, from: string, to?: string, project = 'Проект X') => ({
  act: 'add',
  member: email(who),
  project,
  role,
  from,
  ...(to === undefined ? {} : { to }),
  basis: BASIS,
})

const change = (changes: unknown[], actor: FinanceActor = ADMIN, apply = true) =>
  changeParticipations(actor, changes, { source: CLI, apply })

const refusalOf = async (promise: Promise<unknown>): Promise<Error> => {
  try {
    await promise
  } catch (error) {
    return error as Error
  }
  throw new Error('expected a refusal')
}

const names = async (projectId: number, day: string) =>
  (await eligibleVoters({ projectId, day })).map((voter) => voter.name)

const rowCount = async () => (await listParticipations()).length

const setStatus = (who: string, status: string) =>
  fixtureWrite((tx) =>
    tx.execute(sql`update core.member set status = ${status} where email = ${email(who)}`),
  )

/** The spec's table of examples, whole: assignments, Zhanna's cancellation, Igor's status. */
async function seedExamples(): Promise<void> {
  const outcomes = await change([
    add('anna', 'co_author', '2027-01-01'),
    add('boris', 'investor', '2027-01-01'),
    add('boris', 'author', '2027-01-01', '2027-06-30'),
    add('vera', 'author', '2027-01-01', '2027-02-28'),
    add('vera', 'contractor', '2027-03-01'),
    add('gleb', 'investor', '2027-01-01', '2027-03-10'),
    add('dina', 'co_author', '2027-03-11'),
    add('egor', 'contractor', '2027-01-01'),
    add('egor', 'investor', '2027-02-01'),
    add('zhanna', 'author', '2027-01-01'),
    add('igor', 'author', '2027-01-01'),
    add('kira', 'author', '2027-01-01', undefined, 'Проект Y'),
  ])
  const zhanna = outcomes.find((o) => o.participation.member.name === 'Жанна')!
  await change([{ act: 'cancel', number: zhanna.participation.id, reason: 'внесено по ошибке' }])
  await setStatus('igor', 'inactive')
}

describe('the assignment (spec 748 §A)', () => {
  it('EARS-1101: a participation names member, project, role, first day, last day or none, and a basis', async () => {
    await change([
      add('anna', 'co_author', '2027-01-01'),
      add('gleb', 'investor', '2027-01-01', '2027-03-10'),
    ])
    const rows = await listParticipations({ projectId: x })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      member: { name: 'Анна', email: email('anna'), active: true },
      project: { id: x, name: 'Проект X' },
      kind: 'co_author',
      startsOn: '2027-01-01',
      endsOn: null,
      basis: BASIS,
      cancelledAt: null,
      cancelReason: null,
    })
    expect(rows[1].endsOn).toBe('2027-03-10')

    for (const broken of [
      { ...add('anna', 'author', '2027-01-01'), basis: '  ' },
      { ...add('anna', 'author', '2027-01-01'), basis: undefined },
      add('anna', 'sponsor', '2027-01-01'),
      add('anna', 'author', '2027-02-30'),
    ]) {
      expect(await refusalOf(change([broken]))).toBeInstanceOf(FinanceRefusal)
    }
    expect(await rowCount()).toBe(2)
  })

  it('EARS-1102: several roles on one project at once are accepted, contractor with a voting role included', async () => {
    await change([
      add('egor', 'contractor', '2027-01-01'),
      add('egor', 'investor', '2027-01-01'),
      add('egor', 'co_author', '2027-01-01', '2027-06-30'),
      add('egor', 'author', '2027-01-01', undefined, 'Проект Y'),
    ])
    expect((await listParticipations({ projectId: x })).map((row) => row.kind).sort()).toEqual([
      'co_author',
      'contractor',
      'investor',
    ])
    expect(await listParticipations({ projectId: y })).toHaveLength(1)
  })

  it('EARS-1103: both days belong to the period; a last day before the first is refused by the module and the database', async () => {
    await change([add('anna', 'author', '2027-03-10', '2027-03-10')])
    expect(await names(x, '2027-03-09')).toEqual([])
    expect(await names(x, '2027-03-10')).toEqual(['Анна'])
    expect(await names(x, '2027-03-11')).toEqual([])

    const refusal = await refusalOf(change([add('boris', 'author', '2027-03-10', '2027-03-09')]))
    expect(refusal).toBeInstanceOf(FinanceRefusal)
    expect(refusal.message).toContain('EARS-1103')
    const raw = await refusalOf(
      fixtureWrite((tx) =>
        tx.execute(sql`
          insert into core.finance_participation (member_id, project_id, kind, starts_on, ends_on, basis)
          select id, ${x}, 'author', '2027-03-10', '2027-03-09', 'b' from core.member limit 1`),
      ),
    )
    expect(refusalText(raw)).toContain('finance_participation_period_ordered')

    // A first day in the past or in the future is allowed.
    await change([add('gleb', 'investor', '2019-01-01'), add('dina', 'investor', '2099-01-01')])
    expect(await rowCount()).toBe(3)
  })

  it('EARS-1104: the same role twice over the same days is accepted, listed twice and gives one vote', async () => {
    await change([
      add('egor', 'co_author', '2027-01-01'),
      add('egor', 'co_author', '2027-02-01', '2027-12-31'),
    ])
    expect(await listParticipations({ projectId: x })).toHaveLength(2)
    const voters = await eligibleVoters({ projectId: x, day: DAY })
    expect(voters).toHaveLength(1)
    expect(voters[0].roles).toEqual([{ kind: 'co_author', projectId: x, projectName: 'Проект X' }])
  })

  it('EARS-1105: a role on the fund row is refused', async () => {
    const refusal = await refusalOf(
      change([add('anna', 'investor', '2027-01-01', undefined, 'Фонд BBM')]),
    )
    expect(refusal).toBeInstanceOf(FinanceRefusal)
    expect(refusal.message).toContain('EARS-1105')
    expect(await rowCount()).toBe(0)
  })

  it('EARS-1106: a participation carries no money and opens no finance act', async () => {
    const { rows } = await db.execute<{ column_name: string }>(sql`
      select column_name from information_schema.columns
       where table_schema = 'core' and table_name = 'finance_participation'`)
    expect(rows.map((row) => row.column_name).sort()).toEqual(
      [
        'id',
        'member_id',
        'project_id',
        'kind',
        'starts_on',
        'ends_on',
        'basis',
        'cancelled_at',
        'cancel_reason',
        'created_at',
        'created_by',
        'updated_at',
        'updated_by',
      ].sort(),
    )

    await seedMember(MEMBER.email, 'Рядовой')
    await change([{ ...add('anna', 'investor', '2027-01-01'), member: MEMBER.email }])
    expect(await names(x, DAY)).toEqual(['Рядовой'])
    expect(() => assertFinanceLedgerAccess(MEMBER)).toThrow(FinanceAccessRefusal)
    expect(() => assertFinanceReferenceAccess(MEMBER)).toThrow(FinanceAccessRefusal)
    expect(await refusalOf(change([add('anna', 'author', '2027-01-01')], MEMBER))).toBeInstanceOf(
      FinanceAccessRefusal,
    )
  })
})

describe('changes and history (spec 748 §B)', () => {
  it('EARS-1110: a role ends by setting its missing last day, once; a change of role is a second participation', async () => {
    const [{ participation }] = await change([add('egor', 'investor', '2027-02-01')])
    await change([
      { act: 'end', number: participation.id, lastDay: '2027-04-30' },
      add('egor', 'co_author', '2027-05-01'),
    ])
    const rows = await listParticipations({ projectId: x })
    expect(rows.map((row) => [row.kind, row.startsOn, row.endsOn])).toEqual([
      ['investor', '2027-02-01', '2027-04-30'],
      ['co_author', '2027-05-01', null],
    ])

    const again = await refusalOf(
      change([{ act: 'end', number: participation.id, lastDay: '2027-06-30' }]),
    )
    expect(again.message).toContain('EARS-1110')
    const early = await refusalOf(
      change([{ act: 'end', number: rows[1].id, lastDay: '2027-04-30' }]),
    )
    expect(early.message).toContain('EARS-1103')
    const unknown = await refusalOf(change([{ act: 'end', number: 9999, lastDay: '2027-06-30' }]))
    expect(unknown.message).toContain('9999')
  })

  it('EARS-1112: a cancelled participation stays, gives no vote, and is neither undone nor edited', async () => {
    const [{ participation }] = await change([add('zhanna', 'author', '2027-01-01')])
    const missingReason = await refusalOf(
      change([{ act: 'cancel', number: participation.id, reason: ' ' }]),
    )
    expect(missingReason).toBeInstanceOf(FinanceRefusal)
    expect(await names(x, DAY)).toEqual(['Жанна'])

    await change([{ act: 'cancel', number: participation.id, reason: 'не тот проект' }])
    expect(await names(x, DAY)).toEqual([])
    const [row] = await listParticipations({ projectId: x })
    expect(row).toMatchObject({ id: participation.id, cancelReason: 'не тот проект' })
    expect(row.cancelledAt).toBeInstanceOf(Date)

    for (const act of [
      { act: 'cancel', number: participation.id, reason: 'ещё раз' },
      { act: 'end', number: participation.id, lastDay: '2027-06-30' },
    ]) {
      expect((await refusalOf(change([act]))).message).toContain('EARS-1112')
    }
    // Entered again: the mistake and the correction are both in the history.
    await change([add('zhanna', 'author', '2027-01-01', undefined, 'Проект Y')])
    expect(await rowCount()).toBe(2)
  })

  it('EARS-1112: an ended participation whose last day is wrong is cancelled and entered again', async () => {
    const [{ participation }] = await change([add('gleb', 'investor', '2027-01-01', '2027-03-01')])
    expect(await names(x, DAY)).toEqual([])
    await change([
      { act: 'cancel', number: participation.id, reason: 'неверный последний день' },
      add('gleb', 'investor', '2027-01-01', '2027-03-10'),
    ])
    expect(await names(x, DAY)).toEqual(['Глеб'])
    expect((await listParticipations()).map((row) => [row.endsOn, row.cancelReason])).toEqual([
      ['2027-03-01', 'неверный последний день'],
      ['2027-03-10', null],
    ])
  })

  it('EARS-1112: a project with participations is not deleted, even when they are all cancelled', async () => {
    const [{ participation }] = await change([add('anna', 'author', '2027-01-01')])
    await change([{ act: 'cancel', number: participation.id, reason: 'ошибка' }])
    expect(await refusalOf(deleteReferenceRow(ADMIN, 'project', x))).toBeInstanceOf(FinanceRefusal)
    expect(await rowCount()).toBe(1)
  })

  it('EARS-1113: the list carries the ended and the cancelled, each with its basis, who entered it and who changed it last', async () => {
    await seedMember(APPROVER.email, 'Second Admin')
    const second: FinanceActor = { email: APPROVER.email, roles: ['platform-admin'] }
    const entered = await change([
      add('anna', 'author', '2026-01-01', '2026-12-31'),
      add('boris', 'author', '2027-01-01'),
    ])
    await change([{ act: 'cancel', number: entered[1].participation.id, reason: 'ошибка' }], second)
    const [ended, cancelled] = await listParticipations({ projectId: x })
    expect(ended).toMatchObject({
      basis: BASIS,
      endsOn: '2026-12-31',
      enteredBy: 'Admin Person',
      changedBy: 'Admin Person',
    })
    expect(cancelled).toMatchObject({
      basis: BASIS,
      cancelReason: 'ошибка',
      enteredBy: 'Admin Person',
      changedBy: 'Second Admin',
    })
    expect(cancelled.enteredAt).toBeInstanceOf(Date)
    expect(cancelled.changedAt.getTime()).toBeGreaterThan(cancelled.enteredAt.getTime())
  })
})

describe('who may decide (spec 748 §C)', () => {
  it('EARS-1120: only platform-admin adds, ends or cancels; finance-approve and finance-entry do not', async () => {
    const [{ participation }] = await change([add('anna', 'author', '2027-01-01')])
    for (const actor of [APPROVER, ENTRY, MEMBER]) {
      for (const act of [
        add('boris', 'author', '2027-01-01'),
        { act: 'end', number: participation.id, lastDay: '2027-02-01' },
        { act: 'cancel', number: participation.id, reason: 'ошибка' },
      ]) {
        expect(await refusalOf(change([act], actor))).toBeInstanceOf(FinanceAccessRefusal)
      }
    }
    const rows = await listParticipations()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ endsOn: null, cancelledAt: null })
  })
})

const file = (...lines: unknown[]) =>
  [{ decidedBy: ADMIN.email }, ...lines].map((line) => JSON.stringify(line)).join('\n')

describe('the supervised command (spec 748 §D)', () => {
  it('EARS-1125: the file adds, ends and cancels, naming people by address, projects by name and records by number', async () => {
    await runParticipationFile(
      file(add('anna', 'author', '2027-01-01'), add('boris', 'author', '2027-01-01')),
      { apply: true },
    )
    const [anna, boris] = await listParticipations({ projectId: x })
    await runParticipationFile(
      file(
        { act: 'end', number: anna.id, lastDay: '2027-02-01' },
        { act: 'cancel', number: boris.id, reason: 'ошибка' },
        add('vera', 'investor', '2027-01-01'),
      ),
      { apply: true },
    )
    const rows = await listParticipations({ projectId: x })
    expect(rows[0].endsOn).toBe('2027-02-01')
    expect(rows[1].cancelReason).toBe('ошибка')
    expect(rows[2].member.name).toBe('Вера')
  })

  it('EARS-1125: a project name that fits none or two, and an unknown address, refuse the line', async () => {
    await createProject(ADMIN, { name: 'Двойник' })
    await createProject(ADMIN, { name: 'Двойник' })
    for (const [line, named] of [
      [add('anna', 'author', '2027-01-01', undefined, 'Нет такого'), 'Нет такого'],
      [add('anna', 'author', '2027-01-01', undefined, 'Двойник'), 'Двойник'],
      [add('nobody', 'author', '2027-01-01'), email('nobody')],
    ] as const) {
      const refusal = await refusalOf(runParticipationFile(file(line), { apply: true }))
      expect(refusal.message).toContain('строка 2')
      expect(refusal.message).toContain(named)
    }
    expect(await rowCount()).toBe(0)
  })

  it('EARS-1125: the list prints what is recorded and who may vote that day, on each project and for BBM, and writes nothing', async () => {
    await seedExamples()
    const mark = await auditWatermark(db)
    const text = await listReport(DAY)
    expect(text).toContain(BASIS)
    expect(text).toContain('внесено по ошибке')
    expect(text).toContain('Admin Person')
    expect(text.split('\n').filter((row) => row.includes('Голосуют 2027-03-10'))).toHaveLength(3)
    const bbm = text.slice(text.indexOf('BBM в целом'))
    for (const name of ['Анна', 'Борис', 'Глеб', 'Егор', 'Кира']) expect(bbm).toContain(name)
    for (const name of ['Вера', 'Дина', 'Жанна', 'Игорь']) expect(bbm).not.toContain(name)
    expect(await auditEventsFor(db, mark, 'finance_participation')).toEqual([])
  })

  it('EARS-1125: the list keeps a retired project, whose roles still vote', async () => {
    await change([add('anna', 'author', '2027-01-01')])
    await retireReferenceRow(ADMIN, 'project', x)
    const text = await listReport(DAY)
    const block = text.split('\n\n').find((part) => part.startsWith('Проект X'))
    expect(block).toContain('Проект X (выведен из обращения)')
    expect(block).toContain(`Анна <${email('anna')}> — Автор`)
    expect(block).toContain(`Голосуют ${DAY}: Анна (Автор)`)
  })

  it('EARS-1104: a role that is already recorded is pointed out, and still accepted', async () => {
    const anna = add('anna', 'author', '2027-01-01')
    const [{ participation }] = await change([anna])
    const mark = `такая же роль уже записана: №${participation.id}`

    const dry = await runParticipationFile(
      file(
        anna,
        { ...anna, to: '2027-12-31' },
        add('boris', 'investor', '2027-01-01'),
        add('boris', 'investor', '2027-01-01'),
      ),
      { apply: false },
    )
    const lineOf = (number: number) =>
      dry.split('\n').find((row) => row.includes(`строка ${number}:`))
    expect(lineOf(2)).toContain(mark)
    expect(lineOf(3)).not.toContain('такая же роль')
    expect(lineOf(4)).not.toContain('такая же роль')
    // A dry run's numbers are rolled back, so the twin in the file is named by its line.
    expect(lineOf(5)).toContain('такая же роль уже есть в строке 4')
    expect(await rowCount()).toBe(1)

    expect(await runParticipationFile(file(anna), { apply: true })).toContain(mark)
    expect(await rowCount()).toBe(2)
    expect(await names(x, DAY)).toEqual(['Анна'])

    // A cancelled twin is no twin: entering it again is how a mistake is corrected.
    await change(
      (await listParticipations()).map(({ id }) => ({
        act: 'cancel',
        number: id,
        reason: 'ошибка',
      })),
    )
    expect(await runParticipationFile(file(anna), { apply: false })).not.toContain('такая же роль')
  })

  it('EARS-1126: a number or a day the database cannot hold refuses its line, and nothing is written', async () => {
    const anna = add('anna', 'author', '2027-01-01')
    for (const [line, named] of [
      [{ act: 'cancel', number: 99999999999, reason: 'ошибка' }, 'number'],
      [{ act: 'end', number: 2147483648, lastDay: '2027-02-01' }, 'number'],
      [{ act: 'end', number: 1, lastDay: '0000-01-01' }, 'lastDay'],
      [add('boris', 'author', '0000-01-01'), 'from'],
      [add('boris', 'author', '0227-01-01'), 'from'],
      [add('boris', 'author', '2027-02-30'), 'from'],
      [add('boris', 'author', '2027-01-01', '9999-12-31'), 'to'],
    ] as const) {
      const refusal = await refusalOf(runParticipationFile(file(anna, line), { apply: true }))
      expect(refusal.message).toContain('строка 3')
      expect(refusal.message).toContain(`«${named}»`)
      expect(await rowCount()).toBe(0)
    }
    // The largest number the column holds is an ordinary unknown record.
    const unknown = await refusalOf(
      runParticipationFile(file({ act: 'cancel', number: 2147483647, reason: 'ошибка' }), {
        apply: true,
      }),
    )
    expect(unknown.message).toContain('Записи №2147483647 нет')
  })

  it('EARS-1126: a change written into the first line refuses the whole file', async () => {
    const text = [
      { decidedBy: ADMIN.email, ...add('anna', 'author', '2027-01-01') },
      add('boris', 'author', '2027-01-01'),
    ]
      .map((line) => JSON.stringify(line))
      .join('\n')
    const refusal = await refusalOf(runParticipationFile(text, { apply: true }))
    expect(refusal.message).toContain('строка 1')
    expect(await rowCount()).toBe(0)
  })

  it('EARS-1126: without --apply the changes are described and nothing is written', async () => {
    const mark = await auditWatermark(db)
    const text = await runParticipationFile(file(add('anna', 'author', '2027-01-01')), {
      apply: false,
    })
    expect(text).toContain('Анна')
    expect(text).toContain('Автор')
    expect(text).toContain('Проект X')
    expect(await rowCount()).toBe(0)
    expect(await auditEventsFor(db, mark, 'finance_participation')).toEqual([])
  })

  it('EARS-1126: one bad line names itself and leaves everything as it was', async () => {
    const [{ participation }] = await change([add('vera', 'author', '2027-01-01')])
    for (const apply of [true, false]) {
      const refusal = await refusalOf(
        runParticipationFile(
          file(
            { act: 'end', number: participation.id, lastDay: '2027-02-28' },
            add('anna', 'author', '2027-01-01'),
            add('boris', 'investor', '2027-01-01', undefined, 'Фонд BBM'),
          ),
          { apply },
        ),
      )
      expect(refusal.message).toContain('строка 4')
      const rows = await listParticipations()
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ id: participation.id, endsOn: null })
    }
  })

  it('EARS-1127: the journal names the member on whose word it was done and the command as the way in', async () => {
    const mark = await auditWatermark(db)
    await runParticipationFile(file(add('anna', 'author', '2027-01-01')), { apply: true })
    const [event] = await auditEventsFor(db, mark, 'finance_participation')
    expect(event).toMatchObject({ actor_email: ADMIN.email, source: CLI })
    // Free text may carry personal details: the journal says only that it changed.
    expect(event.diff.basis).toEqual({ changed: true })
    expect(event.diff.kind).toMatchObject({ new: 'author' })

    const [row] = await listParticipations()
    const before = await auditWatermark(db)
    await runParticipationFile(file({ act: 'cancel', number: row.id, reason: 'ошибка' }), {
      apply: true,
    })
    const [cancelled] = await auditEventsFor(db, before, 'finance_participation')
    expect(cancelled.diff.cancel_reason).toEqual({ changed: true })
    expect(cancelled.diff.cancelled_at).toHaveProperty('new')
  })

  it('EARS-1127: an unknown or inactive decider is refused, as are a missing basis and a missing reason', async () => {
    await setStatus('igor', 'inactive')
    for (const decidedBy of [email('igor'), email('nobody')]) {
      const text = [{ decidedBy }, add('anna', 'author', '2027-01-01')]
        .map((line) => JSON.stringify(line))
        .join('\n')
      const refusal = await refusalOf(runParticipationFile(text, { apply: true }))
      expect(refusal.message).toContain('EARS-1127')
    }
    const noBasis: Record<string, unknown> = add('anna', 'author', '2027-01-01')
    delete noBasis.basis
    for (const line of [noBasis, { act: 'cancel', number: 1 }]) {
      const refusal = await refusalOf(runParticipationFile(file(line), { apply: true }))
      expect(refusal.message).toContain('строка 2')
    }
    expect(await rowCount()).toBe(0)
  })
})

describe('what the vote asks (spec 748 §E)', () => {
  it('EARS-1130: the table of examples — each voter once, with their roles, ordered by name', async () => {
    await seedExamples()
    const voters = await eligibleVoters({ projectId: x, day: DAY })
    expect(voters.map((v) => [v.name, v.roles.map((role) => role.kind)])).toEqual([
      ['Анна', ['co_author']],
      ['Борис', ['investor', 'author']],
      ['Глеб', ['investor']],
      ['Егор', ['investor']],
    ])
    expect(await names(x, '2027-03-11')).toEqual(['Анна', 'Борис', 'Дина', 'Егор'])
    expect(await names(y, DAY)).toEqual(['Кира'])
  })

  it('EARS-1131: contractor alone gives no vote and takes none away', async () => {
    await change([
      add('vera', 'contractor', '2027-01-01'),
      add('egor', 'contractor', '2027-01-01'),
      add('egor', 'investor', '2027-01-01'),
    ])
    const voters = await eligibleVoters({ projectId: x, day: DAY })
    expect(voters.map((v) => v.name)).toEqual(['Егор'])
    expect(voters[0].roles.map((role) => role.kind)).toEqual(['investor'])
  })

  it('EARS-1132: the caller names a real day, nobody is an empty list, and a returning member votes again', async () => {
    expect(await eligibleVoters({ projectId: x, day: DAY })).toEqual([])
    expect(await eligibleVoters({ projectId: fund, day: DAY })).toEqual([])
    for (const day of ['', '2027-02-30', '10.03.2027']) {
      expect(await refusalOf(eligibleVoters({ projectId: x, day }))).toBeInstanceOf(FinanceRefusal)
    }
    expect(await refusalOf(eligibleVoters({ projectId: 9999, day: DAY }))).toBeInstanceOf(
      FinanceRefusal,
    )

    await change([add('igor', 'author', '2027-01-01')])
    await setStatus('igor', 'inactive')
    expect(await names(x, DAY)).toEqual([])
    expect((await listParticipations())[0]).toMatchObject({ endsOn: null, cancelledAt: null })
    await setStatus('igor', 'active')
    expect(await names(x, DAY)).toEqual(['Игорь'])

    // Retiring the project changes no participation and takes no vote.
    await retireReferenceRow(ADMIN, 'project', x)
    expect(await names(x, DAY)).toEqual(['Игорь'])
    expect(await names(fund, DAY)).toEqual(['Игорь'])
  })

  it('EARS-1133: for BBM as a whole everyone with a vote on any project, once, with the roles and their projects', async () => {
    await seedExamples()
    expect(await names(fund, DAY)).toEqual(['Анна', 'Борис', 'Глеб', 'Егор', 'Кира'])
    await change([
      add('anna', 'investor', '2027-01-01', undefined, 'Проект Y'),
      add('egor', 'contractor', '2027-01-01', undefined, 'Проект Y'),
    ])
    const voters = await eligibleVoters({ projectId: fund, day: DAY })
    expect(voters.map((v) => v.name)).toEqual(['Анна', 'Борис', 'Глеб', 'Егор', 'Кира'])
    expect(voters[0].roles).toEqual([
      { kind: 'co_author', projectId: x, projectName: 'Проект X' },
      { kind: 'investor', projectId: y, projectName: 'Проект Y' },
    ])
    expect(voters[3].roles.map((role) => role.projectName)).toEqual(['Проект X'])
  })

  // The half an open vote owns — the stored list, which no later change of a role alters — is #747's.
  it('EARS-1134: the question runs inside the transaction that opens the vote', async () => {
    await change([add('anna', 'author', '2027-01-01')])
    const seen = await platformTransaction(FIXTURE_AUDIT_CTX, async (tx) => {
      await tx.execute(
        sql`update core.member set status = 'inactive' where email = ${email('anna')}`,
      )
      const inside = await eligibleVoters({ projectId: x, day: DAY }, { db: tx })
      const outside = await eligibleVoters({ projectId: x, day: DAY })
      return { inside, outside }
    })
    expect(seen.inside).toEqual([])
    expect(seen.outside.map((v) => v.name)).toEqual(['Анна'])
  })
})
