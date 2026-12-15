import { KpiChip } from '@/ui/kpi-tile'
import { cn } from '@/ui/utils'

/**
 * EARS-719 — the one mark of a figure that still holds a provisional value. Amber
 * on a plain panel, neutral on the verdict band, where amber is a state.
 */
export const Provisional = ({ tone = 'warn' }: { tone?: 'warn' | 'notice' | 'neutral' }) => (
  <KpiChip tone={tone}>предварительно</KpiChip>
)

/** The key of a chart card: what each mark of the drawing under it stands for. */
export function Legend({
  items,
}: {
  items: { label: string; swatch?: string; line?: string; hatch?: boolean }[]
}) {
  return (
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1.5 text-12 text-ink-2">
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1.5">
          {item.swatch && <i className={cn('inline-block size-2.5 rounded-[3px]', item.swatch)} />}
          {item.line && <i className={cn('inline-block w-4 border-t-2', item.line)} />}
          {item.hatch && (
            <i
              className="inline-block size-2.5 rounded-[3px] outline outline-1 -outline-offset-1 outline-chart-4"
              style={{
                background:
                  'repeating-linear-gradient(45deg, var(--chart-4) 0 2px, transparent 2px 5px)',
              }}
            />
          )}
          {item.label}
        </span>
      ))}
    </div>
  )
}
