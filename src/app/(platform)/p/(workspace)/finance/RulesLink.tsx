'use client'

import { Button } from '@/ui/button'
import { cn } from '@/ui/utils'

/** The id of the block with the rules of approval, the last one on the budget dashboard. */
export const RULES_ID = 'approval-rules'

/** Heard by the block: the link has to open it when it was collapsed. */
export const SHOW_RULES = 'finance:show-approval-rules'

/**
 * «Правила согласования» in a page header (spec 746 EARS-1046). On the dashboard (`here`) it leads
 * down to the block. Anywhere else a draft or an answer may be half-filled, so it opens a new tab.
 * `underTitle` is the size of the way back, for the line under the title of a budget.
 */
export function RulesLink({
  here = false,
  underTitle = false,
}: {
  here?: boolean
  underTitle?: boolean
}) {
  return (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className={cn('text-ink-2', underTitle && '-mx-2.5 h-7 text-12')}
    >
      {here ? (
        // interaction-states-ok: `Button asChild` above gives this link the kit's own hover and
        // focus-visible classes; the guard reads the inner tag alone.
        <a href={`#${RULES_ID}`} onClick={() => window.dispatchEvent(new Event(SHOW_RULES))}>
          Правила согласования
        </a>
      ) : (
        <a href={`/p/finance/reports/budget#${RULES_ID}`} target="_blank" rel="noopener noreferrer">
          Правила согласования
          <span className="sr-only"> (откроется в новой вкладке)</span>
          <span aria-hidden className="text-12 text-ink-3">
            ↗
          </span>
        </a>
      )}
    </Button>
  )
}
