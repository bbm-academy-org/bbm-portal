import type React from 'react'

import { Panel } from '@/ui/panel'

import type { BudgetBoardBody } from '../../api/budgets/budget-contract'
import { initialsOf, momentText, rolesText, type SettingLine, type VoterWire } from '../vote-view'

/** Who votes, with the roles that give the vote (EARS-1041, 1043). */
export function VotersPanel({
  voters,
  ofOneProject,
  sub,
  over = false,
  children,
}: {
  voters: readonly VoterWire[]
  ofOneProject: boolean
  over?: boolean
  sub: string
  children?: React.ReactNode
}) {
  return (
    <Panel
      title={`${over ? 'Кто голосовал' : 'Кто голосует'}: ${voters.length}`}
      titleId="budget-voters"
      sub={sub}
    >
      {voters.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-x-4 gap-y-3">
          {voters.map(({ memberId, name, roles }) => (
            <li key={memberId} className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-11 font-medium text-ink-2"
              >
                {initialsOf(name)}
              </span>
              <span className="min-w-0">
                <span className="block text-13 break-words text-ink-1">{name}</span>
                <span className="block text-12 break-words text-ink-3">
                  {rolesText(roles, ofOneProject)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-col gap-1 text-12 text-ink-2 first:mt-0">{children}</div>
    </Panel>
  )
}

/** The times of the vote: in force today for a draft, the kept ones for a round (EARS-1048). */
export function TimesPanel({ lines, sub }: { lines: readonly SettingLine[]; sub: string }) {
  const earlier = lines.some(({ today }) => today !== null)
  return (
    <Panel title="Правила этого голосования" titleId="budget-times" sub={sub}>
      <dl className="text-13">
        {lines.map(({ name, label, value, today }) => (
          <div
            key={name}
            className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-line py-1.5 first:border-t-0 first:pt-0 last:pb-0"
          >
            <dt className="text-ink-2">{label}</dt>
            <dd className="text-right text-ink-1 tabular-nums">
              {value}
              {today !== null && (
                <span className="block text-12 text-warn">прежнее значение, сейчас {today}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {earlier && (
        <p className="mt-3 text-12 text-ink-2">
          Настройки поменяли после открытия. Это голосование идёт по прежним значениям.
        </p>
      )}
    </Panel>
  )
}

/** What happened to the rounds, the latest first; a result by time names nobody (EARS-1031). */
export function HistoryPanel({ history }: { history: BudgetBoardBody['history'] }) {
  if (history.length === 0) return null
  return (
    <Panel title="История" titleId="budget-history">
      <ol className="text-13">
        {[...history].reverse().map(({ kind, at, version, person, title, detail }) => (
          <li
            key={`${version}-${kind}-${at}`}
            className="border-t border-line py-2 first:border-t-0 first:pt-0 last:pb-0"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-medium text-ink-1">{title}</span>
              <time dateTime={at} className="text-12 text-ink-3 tabular-nums">
                {momentText(at)}
              </time>
            </div>
            <p className="text-12 text-ink-2">
              {detail}
              {person !== null && kind !== 'result' && ` ${person}.`}
            </p>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
