import type {
  BudgetFigure,
  CurrentMoneyAccount,
  ExpenseRequestStage,
  RegisterEntry,
} from '@/lib/finance'

/**
 * The pure shaping of the finance overview's blocks (#703, option A of
 * `design-source/finance/visual-language/option-a.html?page=overview`). Every
 * row comes from the ledger; nothing here invents a fact the ledger does not
 * hold (a request has no due date, so «Платежи впереди» is the approved-unpaid
 * queue, not a 30-day window).
 */

export type AccountRow = CurrentMoneyAccount & {
  /** The account in the reporting currency, at recorded cost; null when not valued. */
  reported: bigint | null
  /** Whole percent of the total; null when the total or the account is not valued. */
  share: number | null
}

export function accountRows(valuation: {
  accounts: CurrentMoneyAccount[]
  valued: { accountId: number; amount: bigint | null }[]
  total: bigint | null
}): AccountRow[] {
  const reported = new Map(valuation.valued.map((entry) => [entry.accountId, entry.amount]))
  return valuation.accounts.map((account) => {
    const value = reported.get(account.accountId) ?? null
    const share =
      value === null || valuation.total === null || valuation.total <= 0n
        ? null
        : Math.round((Number(value) / Number(valuation.total)) * 100)
    return { ...account, reported: value, share }
  })
}

export type AheadRequest = {
  id: number
  stage: ExpenseRequestStage
  note: string | null
  purposeId: number | null
  amount: bigint
  currency: string
  createdAt: Date
  decidedAt: Date | null
}

export type AheadRow = {
  id: number
  title: string
  amount: bigint
  currency: string
  /** Awaiting a decision («на согласовании»), not yet approved. */
  pending: boolean
  /** The approval date for an approved request, the filing date otherwise. */
  since: Date
}

/** The same naming rule as the requests queue: the note's first line, else the purpose. */
function requestTitle(request: AheadRequest, purposeName: (id: number | null) => string | null) {
  const written = request.note
    ?.split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '')
  return written ?? purposeName(request.purposeId) ?? `Заявка №${request.id}`
}

/**
 * «Платежи впереди» — what is still to be paid: approved and unpaid (stage
 * `pay`), oldest decision first, then the requests awaiting a decision.
 */
export function paymentsAhead(
  requests: AheadRequest[],
  purposeName: (id: number | null) => string | null,
): { rows: AheadRow[]; approved: number; pending: number } {
  const row = (request: AheadRequest, pending: boolean): AheadRow => ({
    id: request.id,
    title: requestTitle(request, purposeName),
    amount: request.amount,
    currency: request.currency,
    pending,
    since: pending ? request.createdAt : (request.decidedAt ?? request.createdAt),
  })
  const byDate = (a: AheadRow, b: AheadRow) => a.since.getTime() - b.since.getTime() || a.id - b.id
  const approved = requests
    .filter((request) => request.stage === 'pay')
    .map((request) => row(request, false))
    .sort(byDate)
  const pending = requests
    .filter((request) => request.stage === 'decide')
    .map((request) => row(request, true))
    .sort(byDate)
  return { rows: [...approved, ...pending], approved: approved.length, pending: pending.length }
}

export type OperationRow = {
  id: number
  date: string
  title: string
  project: string | null
  /** The net movement on the money accounts, per currency; empty for a transfer. */
  amounts: { amount: bigint; currency: string }[]
  /** Money moved between the organisation's own accounts and nets to zero. */
  transfer: boolean
}

/**
 * «Последние операции» — the latest operations that touched a money account,
 * newest first (the register's own order), each with its net per currency.
 */
export function recentOperations(
  entries: RegisterEntry[],
  moneyAccountIds: ReadonlySet<number>,
  projectName: (id: number) => string | null,
  limit: number,
): OperationRow[] {
  const rows: OperationRow[] = []
  for (const entry of entries) {
    if (rows.length >= limit) break
    const moving = entry.postings.filter((posting) => moneyAccountIds.has(posting.accountId))
    if (moving.length === 0) continue
    const net = new Map<string, bigint>()
    for (const posting of moving) {
      net.set(posting.currency, (net.get(posting.currency) ?? 0n) + posting.amount)
    }
    const amounts = [...net.entries()]
      .filter(([, amount]) => amount !== 0n)
      .map(([currency, amount]) => ({ amount, currency }))
    const projectId = entry.postings.find((posting) => posting.projectId !== null)?.projectId
    rows.push({
      id: entry.operationId,
      date: entry.occurredOn,
      title: entry.purposeName ?? `Операция №${entry.operationId}`,
      project: projectId === undefined || projectId === null ? null : projectName(projectId),
      amounts,
      transfer: amounts.length === 0,
    })
  }
  return rows
}

type SpendMonth = { month: string; gross: BudgetFigure }

/** This month (the budget's current, partial one) and the month before it. */
export function monthSpend(months: (SpendMonth & { partial: 'first' | 'current' | null })[]): {
  current: SpendMonth | null
  previous: SpendMonth | null
} {
  const at = months.findIndex((month) => month.partial === 'current')
  const index = at === -1 ? months.length - 1 : at
  const pick = (i: number) =>
    i < 0 || i >= months.length ? null : { month: months[i]!.month, gross: months[i]!.gross }
  return { current: pick(index), previous: pick(index - 1) }
}
