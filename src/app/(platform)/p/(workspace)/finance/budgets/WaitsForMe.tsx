import { ChevronRightIcon } from 'lucide-react'
import Link from 'next/link'

import { Panel } from '@/ui/panel'

import type { BudgetRow } from './board-view'
import { articlesText, turnTime, turnTitle, waitingTurns } from './turn-view'

/** What waits for whoever reads, over all the budgets (spec 746 EARS-1045): first on the page. */
export function WaitsForMe({ budgets }: { budgets: readonly BudgetRow[] }) {
  const turns = waitingTurns(budgets)
  if (turns.length === 0) {
    return <p className="text-13 text-ink-2">Сейчас от вас ничего не ждут.</p>
  }
  return (
    <Panel
      title={`Ждёт вас: ${turns.length}`}
      titleId="budgets-waiting"
      bodyClassName="px-2 pt-1 pb-2"
    >
      <ul>
        {turns.map(({ budget, turn }) => {
          const time = turnTime(turn)
          return (
            <li key={`${budget.id}-${turn.kind}`} className="border-t border-line first:border-t-0">
              <Link
                href={`/p/finance/budgets/${budget.id}`}
                className="group/turn grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 rounded-md px-2 py-2.5 hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:bg-sunken lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,1.5fr)_auto]"
              >
                <span className="text-14 font-semibold break-words text-ink-1 max-lg:col-start-1">
                  {turnTitle(turn)}
                </span>
                <span className="text-13 break-words text-ink-2 max-lg:col-start-1">
                  <span className="text-ink-1">{budget.name}</span>
                  {`, ${turn.articles.length === 1 ? 'статья' : 'статьи'} ${articlesText(turn.articles)}`}
                </span>
                <span className="text-13 text-warn tabular-nums max-lg:col-start-1 max-lg:empty:hidden">
                  {time}
                </span>
                <ChevronRightIcon
                  aria-hidden
                  className="size-4 text-ink-3 group-hover/turn:text-ink-1 max-lg:col-start-2 max-lg:row-span-3 max-lg:row-start-1"
                />
              </Link>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
