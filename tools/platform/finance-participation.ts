#!/usr/bin/env node
/**
 * `pnpm platform:finance:participation` — assign, end and cancel participation
 * roles from a file; the screen of #760 does the same one by one (spec 748 §D).
 *
 *   pnpm platform:finance:participation <name>.participation.jsonl           # dry run
 *   pnpm platform:finance:participation <name>.participation.jsonl --apply   # writes
 *   pnpm platform:finance:participation --list                               # what is recorded
 *
 * THE FILE IS NEVER COMMITTED: it holds real addresses and this repository is
 * public (EARS-1128). The command therefore reads only `*.participation.jsonl`,
 * the name `.gitignore` covers.
 *
 * One JSON object per line. The first names the member on whose word the changes
 * are made; every other line is one change. People are named by their sign-in
 * address, projects by name, records by the number `--list` shows:
 *
 *   {"decidedBy": "anna@example.test"}
 *   {"act": "add", "member": "boris@example.test", "project": "Проект X", "role": "investor", "from": "2027-01-01", "basis": "решение владельца, 2026-12-15"}
 *   {"act": "add", "member": "vera@example.test", "project": "Проект X", "role": "author", "from": "2027-01-01", "to": "2027-02-28", "basis": "…"}
 *   {"act": "end", "number": 12, "lastDay": "2027-04-30"}
 *   {"act": "cancel", "number": 13, "reason": "не тот проект"}
 *
 * `role` is investor | author | co_author | contractor; `to` may be left out —
 * until further notice. The whole file is one transaction: one refusal names its
 * line and nothing is written (EARS-1126). Running a file again adds its roles
 * again: look at `--list` first. A role that is already recorded is pointed out.
 *
 * The command cannot check the `platform-admin` role of that member — it lives in
 * the identity provider — so it ASSERTS it, and whoever runs it answers for that
 * (EARS-1127). What it prints holds real names: it is for the terminal, not for an
 * issue or a PR.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  changeParticipations,
  eligibleVoters,
  FINANCE_PARTICIPATION_LABELS,
  FinanceParticipationRefusal,
  listParticipations,
  listProjects,
  type EligibleVoter,
  type ParticipationOutcome,
  type ParticipationView,
} from '@/lib/finance'
import { PLATFORM_ADMIN_ROLE } from '@/lib/platform/authGate'
import { closePlatformDb } from '@/lib/platform/db/client'

import { loadPlatformToolEnv } from './load-env.mjs'

const TAG = 'platform:finance:participation'
const SOURCE = 'cli:finance-participation'
const FILE_SUFFIX = '.participation.jsonl'

/** The file or the arguments are wrong, or one line was refused. */
export class ParticipationFileRefusal extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ParticipationFileRefusal'
  }
}

export type ParticipationArgs = { mode: 'list' } | { mode: 'change'; file: string; apply: boolean }

export function parseArgs(argv: readonly string[]): ParticipationArgs {
  if (argv.length === 1 && argv[0] === '--list') return { mode: 'list' }
  const files = argv.filter((arg) => arg !== '--apply')
  if (files.length !== 1 || files[0].startsWith('--')) {
    throw new ParticipationFileRefusal(
      `usage: pnpm ${TAG} <name>${FILE_SUFFIX} [--apply] | pnpm ${TAG} --list`,
    )
  }
  return { mode: 'change', file: files[0], apply: argv.includes('--apply') }
}

/** Only a name `.gitignore` covers: the file must not reach the public repository (EARS-1128). */
export function assertPrivateFileName(file: string): void {
  if (!file.endsWith(FILE_SUFFIX)) {
    throw new ParticipationFileRefusal(
      `имя файла должно оканчиваться на ${FILE_SUFFIX}: в нём адреса людей, и только такие имена ` +
        'git не берёт в публичный репозиторий (EARS-1128)',
    )
  }
}

export type ParticipationFile = {
  decidedBy: string
  changes: { line: number; change: unknown }[]
}

export function parseParticipationFile(text: string): ParticipationFile {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((body, index) => ({ line: index + 1, body }))
    .filter(({ body }) => body.trim() !== '')
    .map(({ line, body }) => {
      try {
        return { line, change: JSON.parse(body) as unknown }
      } catch {
        throw new ParticipationFileRefusal(`строка ${line}: это не объект JSON (EARS-1125)`)
      }
    })
  const [head, ...changes] = lines
  const decidedBy = (head?.change as { decidedBy?: unknown } | null | undefined)?.decidedBy
  if (typeof decidedBy !== 'string' || decidedBy.trim() === '') {
    throw new ParticipationFileRefusal(
      'первая строка файла называет, по чьему слову делаются изменения: ' +
        '{"decidedBy": "<адрес входа>"} (EARS-1127)',
    )
  }
  // A change put into this line would otherwise be dropped without a word.
  const extra = Object.keys(head.change as object).filter((key) => key !== 'decidedBy')
  if (extra.length > 0) {
    throw new ParticipationFileRefusal(
      `строка ${head.line}: в первой строке только decidedBy, а в ней ещё ${extra.join(', ')}; ` +
        'каждое изменение пишется своей строкой (EARS-1126). Ничего не записано.',
    )
  }
  if (changes.length === 0) {
    throw new ParticipationFileRefusal('в файле нет ни одного изменения (EARS-1125)')
  }
  return { decidedBy: decidedBy.trim(), changes }
}

/** Make the changes of a file, or only show them; the text says which. */
export async function runParticipationFile(
  text: string,
  options: { apply: boolean },
): Promise<string> {
  const file = parseParticipationFile(text)
  try {
    const outcomes = await changeParticipations(
      { email: file.decidedBy, roles: [PLATFORM_ADMIN_ROLE] },
      file.changes.map(({ change }) => change),
      { source: SOURCE, apply: options.apply },
    )
    const describeTwin = ({ sameAs }: ParticipationOutcome): string => {
      if (sameAs === null) return ''
      const twin = outcomes.findIndex(
        ({ act, participation }) => act === 'add' && participation.id === sameAs,
      )
      return twin === -1
        ? ` — ВНИМАНИЕ: такая же роль уже записана: №${sameAs}`
        : ` — ВНИМАНИЕ: такая же роль уже есть в строке ${file.changes[twin].line}`
    }
    return [
      `По слову: ${file.decidedBy}`,
      ...outcomes.map(
        (outcome, index) =>
          `  строка ${file.changes[index].line}: ${describeOutcome(outcome, options.apply)}` +
          describeTwin(outcome),
      ),
      options.apply
        ? `Записано изменений: ${outcomes.length}.`
        : `Пробный прогон: ничего не записано. Изменений в файле: ${outcomes.length}; записать — с --apply.`,
    ].join('\n')
  } catch (error) {
    if (error instanceof FinanceParticipationRefusal) {
      throw new ParticipationFileRefusal(
        `строка ${file.changes[error.changeIndex].line}: ${error.message} Ничего не записано.`,
      )
    }
    throw error
  }
}

function describeOutcome({ act, participation }: ParticipationOutcome, applied: boolean): string {
  const row = participation
  // A dry run's number is rolled back with the row, so it would name nothing.
  const number = act === 'add' && !applied ? '' : ` №${row.id}`
  const what = `${personOf(row)} — ${FINANCE_PARTICIPATION_LABELS[row.kind]}, «${row.project.name}», ${periodOf(row)}`
  switch (act) {
    case 'add':
      return `назначить${number}: ${what}; основание: ${row.basis}`
    case 'end':
      return `завершить${number}: ${what}`
    case 'cancel':
      return `отменить${number}: ${what}; причина: ${row.cancelReason}`
  }
}

/** What is recorded and who may vote on `day`, on each project and for BBM as a whole. */
export async function listReport(day: string): Promise<string> {
  const projects = await listProjects({ includeRetired: true })
  const rows = await listParticipations()
  const blocks: string[] = []
  for (const project of projects.filter((candidate) => !candidate.isFund)) {
    const own = rows.filter((row) => row.project.id === project.id)
    blocks.push(
      [
        `${project.name}${project.retiredAt === null ? '' : ' (выведен из обращения)'}`,
        ...(own.length === 0 ? ['  ролей нет'] : own.map(describeRow)),
        `  Голосуют ${day}: ${describeVoters(await eligibleVoters({ projectId: project.id, day }), false)}`,
      ].join('\n'),
    )
  }
  const fund = projects.find((project) => project.isFund)
  if (fund !== undefined) {
    blocks.push(
      `BBM в целом\n  Голосуют ${day}: ${describeVoters(await eligibleVoters({ projectId: fund.id, day }), true)}`,
    )
  }
  return blocks.join('\n\n')
}

const MOSCOW_TIME = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow',
  dateStyle: 'short',
  timeStyle: 'short',
})

const MOSCOW_DAY = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow',
  dateStyle: 'short',
})

/** The Moscow calendar day `--list` asks about, `YYYY-MM-DD` (EARS-1132). */
export function votingDay(now: Date = new Date()): string {
  return MOSCOW_DAY.format(now)
}

function personOf({ member }: ParticipationView): string {
  return `${member.name} <${member.email}>${member.active ? '' : ' (не действующий участник)'}`
}

function periodOf({ startsOn, endsOn }: ParticipationView): string {
  return `с ${startsOn} ${endsOn === null ? 'без последнего дня' : `по ${endsOn}`}`
}

function describeRow(row: ParticipationView): string {
  const stamp = (by: string | null, at: Date) =>
    `${by ?? 'неизвестно кто'}, ${MOSCOW_TIME.format(at)} МСК`
  return [
    `  №${row.id} ${personOf(row)} — ${FINANCE_PARTICIPATION_LABELS[row.kind]}, ${periodOf(row)}` +
      (row.cancelledAt === null ? '' : ` — ОТМЕНЕНА: ${row.cancelReason}`),
    `      основание: ${row.basis}`,
    `      внесено: ${stamp(row.enteredBy, row.enteredAt)}; последнее изменение: ${stamp(row.changedBy, row.changedAt)}`,
  ].join('\n')
}

function describeVoters(voters: EligibleVoter[], withProjects: boolean): string {
  if (voters.length === 0) return 'никто'
  return voters
    .map(({ name, roles }) => {
      const held = roles.map(
        ({ kind, projectName }) =>
          `${FINANCE_PARTICIPATION_LABELS[kind]}${withProjects ? ` «${projectName}»` : ''}`,
      )
      return `${name} (${held.join(', ')})`
    })
    .join('; ')
}

async function main(): Promise<void> {
  loadPlatformToolEnv()
  const args = parseArgs(process.argv.slice(2))
  if (args.mode === 'list') {
    console.log(`\n▶ ${TAG} --list\n\n${await listReport(votingDay())}\n`)
    return
  }
  assertPrivateFileName(args.file)
  const text = readFileSync(resolve(args.file), 'utf8')
  console.log(`\n▶ ${TAG}\n${await runParticipationFile(text, { apply: args.apply })}\n`)
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : ''
const selfPath = resolve(fileURLToPath(import.meta.url))
if (
  invokedPath &&
  invokedPath === selfPath &&
  import.meta.url === pathToFileURL(invokedPath).href
) {
  main()
    .then(() => closePlatformDb())
    .catch(async (error: unknown) => {
      console.error(`\n✗ ${TAG} FAILED: ${(error as Error)?.message ?? String(error)}`)
      await closePlatformDb().catch(() => undefined)
      process.exit(1)
    })
}
