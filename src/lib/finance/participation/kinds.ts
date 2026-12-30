/** The four roles in the owner's words, and which of them vote (spec 748). */
import type { FinanceParticipationKind } from '@/lib/platform/db/schema/finance/finance-participation'

export const FINANCE_PARTICIPATION_LABELS: Record<FinanceParticipationKind, string> = {
  investor: 'Инвестор',
  author: 'Автор',
  co_author: 'Соавтор',
  contractor: 'Исполнитель',
}

/** Far wider than any real role; a year outside it is a slip of the keyboard (EARS-1103). */
export const EARLIEST_DAY = '2000-01-01'
export const LATEST_DAY = '2100-12-31'

/** A contractor has no vote; the other three have (owner, 2026-12-15; EARS-1130/1131). */
export const FINANCE_VOTING_KINDS = [
  'investor',
  'author',
  'co_author',
] as const satisfies readonly FinanceParticipationKind[]
