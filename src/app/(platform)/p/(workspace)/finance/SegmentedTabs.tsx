'use client'

import { Tabs, TabsList, TabsTrigger } from '@/ui/tabs'

/**
 * The language's segmented control (`.seg` of the vendored ds.css) for a choice
 * held in the page, not in its URL (that one is `SegmentedNav`): the same filled
 * accent, on the kit's Tabs, so the roving focus and the arrow keys stay.
 */
export function SegmentedTabs<TValue extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: TValue
  /** `icon`: a small mark before the word, decorative. */
  options: readonly { value: TValue; label: string; icon?: React.ReactNode }[]
  onChange: (value: TValue) => void
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as TValue)}>
      <TabsList
        aria-label={label}
        className="min-h-8 items-stretch gap-px overflow-hidden group-data-horizontal/tabs:h-auto rounded-md border border-line bg-line p-0"
      >
        {options.map((option) => (
          <TabsTrigger
            key={option.value}
            value={option.value}
            className="h-auto rounded-none border-0 bg-panel px-2.5 py-1 text-13 font-normal text-ink-2 not-data-active:hover:bg-raised not-data-active:hover:text-ink-1 data-active:hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-active:bg-primary data-active:text-primary-foreground data-active:shadow-none dark:data-active:border-0 dark:data-active:bg-primary dark:data-active:text-primary-foreground"
          >
            {option.icon !== undefined && (
              // On the accent fill a mark of the same hue would be lost without its outline.
              <span
                data-tab-icon
                className="flex rounded-sm in-data-[state=active]:ring-1 in-data-[state=active]:ring-primary-foreground"
              >
                {option.icon}
              </span>
            )}
            {option.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
