import type React from 'react'

import { LEFT } from '@/lib/finance/approval/words'
import { Panel } from '@/ui/panel'

import type { BudgetBoardBody } from '../../api/budgets/budget-contract'
import { refusalText } from '../board-view'
import {
  initialsOf,
  momentText,
  rolesText,
  type answeredIn,
  type ownDays,
  type SettingLine,
  type VoterWire,
} from '../vote-view'

/** Who votes, with the roles that give the vote (EARS-1041, 1043). */
export function VotersPanel({
  voters,
  ofOneProject,
  sub,
  answered = null,
  children,
}: {
  /** Before a vote opens the list is of today, and nobody on it has left. */
  voters: readonly (Omit<VoterWire, 'left'> & Partial<Pick<VoterWire, 'left'>>)[]
  ofOneProject: boolean
  /** Once votes are closed: whoever gave an answer, and to what. Only they «voted». */
  answered?: ReturnType<typeof answeredIn> | null
  sub: string
  children?: React.ReactNode
}) {
  const gone = voters.filter(({ left }) => left).length
  return (
    <Panel
      title={
        answered === null
          ? `Кто голосует: ${voters.length}`
          : `Кто голосовал: ${answered.size} из ${voters.length}`
      }
      titleId="budget-voters"
      sub={sub}
    >
      {ofOneProject && voters.length > 0 && (
        <p className="mb-3 text-12 text-ink-2">
          Под именем роль в проекте. «Автор» здесь автор проекта, а не бюджета.
        </p>
      )}
      {voters.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-x-4 gap-y-3">
          {voters.map(({ memberId, name, left, roles }) => (
            <li key={memberId} className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-11 font-medium text-ink-2"
              >
                {initialsOf(name)}
              </span>
              <span className="min-w-0">
                <span className="block text-13 break-words text-ink-1">{name}</span>
                {left && <span className="block text-12 text-ink-2">{LEFT}</span>}
                <span className="block text-12 break-words text-ink-3">
                  {rolesText(roles, ofOneProject)}
                  {answered?.has(memberId) === false && ', нет ответа'}
                  {answered?.get(memberId) === 'former' && ', ответ только на прежнюю сумму'}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-col gap-1 text-12 text-ink-2 first:mt-0">
        {answered === null && gone > 0 && (
          <p>
            {gone === 1
              ? `Голос того, кто ${LEFT}, всё равно считается.`
              : `Голоса тех, кто ${LEFT}, всё равно считаются.`}
          </p>
        )}
        {children}
      </div>
    </Panel>
  )
}

/** The times of the vote: in force today for a draft, the kept ones for a round (EARS-1048). */
export function TimesPanel({
  lines,
  own = [],
  over = false,
  sub,
}: {
  lines: readonly SettingLine[]
  /** The days of the vote itself; none before it opens. */
  own?: ReturnType<typeof ownDays>
  over?: boolean
  sub?: string
}) {
  const earlier = lines.some(({ today }) => today !== null)
  return (
    <Panel title="Правила этого голосования" titleId="budget-times" sub={sub}>
      {own.length > 0 && (
        <>
          <dl className="text-13">
            {own.map(({ label, value }) => (
              <div
                key={label}
                className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-line py-1.5 first:border-t-0 first:pt-0"
              >
                <dt className="text-ink-2">{label}</dt>
                <dd className="text-right font-medium text-ink-1 tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-3 mb-1.5 text-12 font-medium text-ink-2">
            Общие настройки, закреплены при открытии
          </h3>
        </>
      )}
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
          Настройки поменяли после открытия. Это голосование {over ? 'шло' : 'идёт'} по прежним
          значениям.
        </p>
      )}
    </Panel>
  )
}

/** A reason ends as its author left it, and a name comes after it. */
const closedSentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)

/** What happened to the votes, the latest first; what passed by time names nobody (EARS-1031). */
export function HistoryPanel({ history }: { history: BudgetBoardBody['history'] }) {
  if (history.length === 0) return null
  return (
    <Panel title="История" titleId="budget-history">
      <ol className="text-13">
        {[...history].reverse().map(({ kind, at, version, person, articles, title, detail }) => (
          <li
            key={`${version}-${kind}-${at}-${articles.join()}`}
            className="border-t border-line py-2 first:border-t-0 first:pt-0 last:pb-0"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-medium text-ink-1">{title}</span>
              <time dateTime={at} className="text-12 text-ink-3 tabular-nums">
                {momentText(at)}
              </time>
            </div>
            <p className="text-12 text-ink-2">
              {closedSentence(refusalText(detail))}
              {/* The words about a passed article name whose act it was themselves. */}
              {person !== null && kind !== 'passed' && ` ${person}.`}
            </p>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
