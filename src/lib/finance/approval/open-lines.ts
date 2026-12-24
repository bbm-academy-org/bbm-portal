/**
 * The article an act of the vote is about, and the refusal when it takes none any more —
 * spec 746 EARS-1020, 1022, 1029 (issues #788 and #770). Answers, replies and new amounts
 * all name a line row, which is one version of an article.
 */
import { asc, eq } from 'drizzle-orm'

import {
  financeBudgetLine,
  type FinanceBudgetLineRow,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { FinanceRefusal } from '../core/errors'
import { formatMinorUnits } from '../intake/account-placement'
import { lineKey } from './facts'
import type { ItemResult } from './result'
import type { RoundAtMoment } from './round-view'

/** Every version of every article of the vote. */
export const linesOf = (tx: PlatformTx, { round }: RoundAtMoment) =>
  tx
    .select()
    .from(financeBudgetLine)
    .where(eq(financeBudgetLine.roundId, round.id))
    .orderBy(asc(financeBudgetLine.id))

export const itemOf = ({ result }: RoundAtMoment, { categoryId }: FinanceBudgetLineRow) =>
  result.items.find(({ key }) => key === lineKey(categoryId))

/** The article of a line, if it is open and the line is the amount voted on (EARS-1020, 1029). */
export function requireOpenLine(
  held: RoundAtMoment,
  lines: readonly FinanceBudgetLineRow[],
  lineId: number,
  refused: string,
): ItemResult {
  const line = lines.find(({ id }) => id === lineId)
  const item = line && itemOf(held, line)
  if (line === undefined || item === undefined) {
    throw new FinanceRefusal(`${refused}: строки #${lineId} в этом голосовании нет (EARS-1018).`)
  }
  if (item.status === 'removed') {
    throw new FinanceRefusal(
      `${refused}: статью «${line.articleName}» автор снял с голосования (EARS-1022).`,
    )
  }
  if (item.status !== 'open') {
    throw new FinanceRefusal(
      `${refused}: статья «${line.articleName}» уже согласована, и по ней ничего не изменится ` +
        '(EARS-1020, EARS-1029).',
    )
  }
  if (item.lineId !== line.id) throw changedAmount(held, line, refused)
  return item
}

/** Whoever acts read an earlier amount: refused with the one voted on now. */
export function changedAmount(
  held: RoundAtMoment,
  line: FinanceBudgetLineRow,
  refused: string,
): FinanceRefusal {
  const amount = formatMinorUnits(itemOf(held, line)!.amount!, held.budget.currency)
  return new FinanceRefusal(
    `${refused}: сумму статьи «${line.articleName}» изменили после того, как вы открыли ` +
      `страницу. Теперь это ${amount}: посмотрите её и решите заново (EARS-1020).`,
  )
}
