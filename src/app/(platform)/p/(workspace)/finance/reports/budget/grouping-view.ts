import type { BudgetFigure, BudgetGrouping } from '@/lib/finance'

import { formatDate } from '../../requests/constants'

import type { BreakdownGroupingView } from './BudgetBreakdown'
import { figureText, figureValue } from './budget-view'

/**
 * One grouping of «Куда ушли деньги» (spec 584 EARS-716…718) as the props of
 * `BudgetBreakdown` — shared by the budget report and the finance overview
 * (#703 option A shows the same ranked list on both). `format` writes a figure
 * in the display currency; `precisions` holds each own currency's precision for
 * the drill-down rows' own amounts.
 */
export function groupingView(
  grouping: BudgetGrouping,
  format: (figure: BudgetFigure | null, cents?: boolean) => string,
  precision: number,
  precisions: ReadonlyMap<string, number>,
): BreakdownGroupingView {
  return {
    total: format(grouping.total),
    addsUp: grouping.addsUp,
    lines: grouping.lines.map((line) => ({
      key: line.key,
      name: line.name,
      value: format(line.value),
      total: format(line.value, true),
      amount: figureValue(line.value, precision),
      share: line.share,
      provisional: line.provisional,
      exchange: line.exchange,
      slot: line.slot,
      rows: line.rows.map((row) => ({
        key: String(row.operationId),
        date: formatDate(row.occurredOn),
        purpose: row.purpose ?? `Операция №${row.operationId}`,
        project: row.project ?? '—',
        counterparty: row.counterparty ?? '—',
        own: row.ownAmounts
          .map((own) => {
            const p = precisions.get(own.currency) ?? 2
            return figureText({ status: 'known', amount: own.amount }, own.currency, p, {
              cents: true,
            }).text
          })
          .join(' + '),
        value: format(row.value, true),
        provisional: row.provisional,
        href:
          row.requestItemId === null ? null : `/p/finance/requests?request=${row.requestItemId}`,
      })),
    })),
  }
}
