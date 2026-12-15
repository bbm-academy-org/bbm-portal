import {
  ArrowDownLeftIcon,
  ArrowRightIcon,
  ArrowRightLeftIcon,
  ArrowUpRightIcon,
  PlusIcon,
  UserRoundIcon,
  type LucideIcon,
} from 'lucide-react'

import type { RegisterKind } from '@/lib/finance/register/address'
import { cn } from '@/ui/utils'

import { KIND_LABELS } from './operations-view'

/**
 * The one place an operation's kind gets its colour and icon (spec 736 EARS-902).
 *
 * Expense is the «money that left» blue of the budget charts. The charts' orange for
 * contributions is not taken over: beside a row's red «сторнирована» and amber «впереди»
 * it reads as one of them. That leaves fewer free hues than kinds, so the two moves
 * between the company's own accounts share one, and the icon tells them apart.
 */
export const KIND_MARKS: Record<RegisterKind, { Icon: LucideIcon; color: string }> = {
  expense: { Icon: ArrowUpRightIcon, color: 'bg-series-1' },
  income: { Icon: ArrowDownLeftIcon, color: 'bg-pos' },
  transfer: { Icon: ArrowRightIcon, color: 'bg-p-5' },
  conversion: { Icon: ArrowRightLeftIcon, color: 'bg-p-5' },
  contribution: { Icon: PlusIcon, color: 'bg-p-2' },
  reimbursement: { Icon: UserRoundIcon, color: 'bg-ink-3' },
}

/** `named`: the kind is written out beside the mark, so it is not read out twice. */
export function KindMark({ kind, named = false }: { kind: RegisterKind; named?: boolean }) {
  const { Icon, color } = KIND_MARKS[kind]
  return (
    <span
      data-kind={kind}
      className={cn(
        'inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-panel',
        color,
      )}
      {...(named
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': KIND_LABELS[kind], title: KIND_LABELS[kind] })}
    >
      <Icon aria-hidden strokeWidth={2.5} className="size-3" />
    </span>
  )
}
