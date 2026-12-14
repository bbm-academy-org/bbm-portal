'use client'

import { CalendarIcon } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/ui/button'
import { Input } from '@/ui/input'
import { Label } from '@/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/popover'
import { cn } from '@/ui/utils'

import { filterClass } from './FilterPicker'
import { periodPresets, periodText } from './operations-view'

type Period = { from: string | null; to: string | null }

/** The period filter: the ones asked for most in one click, any other by its dates. */
export function PeriodPicker({
  period,
  today,
  onChange,
}: {
  period: Period
  today: string
  onChange: (period: Period) => void
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(period)
  const backwards = draft.from !== null && draft.to !== null && draft.from > draft.to
  const pick = (next: Period) => {
    setOpen(false)
    onChange(next)
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(period)
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={filterClass(period.from !== null || period.to !== null)}
        >
          <span className="text-ink-3">Период</span>
          <span className="truncate">{periodText(period.from, period.to)}</span>
          <CalendarIcon aria-hidden className="text-ink-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-3 p-3" aria-label="Период">
        <div className="grid grid-cols-2 gap-1">
          {periodPresets(today).map((preset) => {
            const current = preset.from === period.from && preset.to === period.to
            return (
              <Button
                key={preset.label}
                variant="ghost"
                size="sm"
                aria-pressed={current}
                className={cn('justify-start text-13 font-normal', current && 'bg-brand-soft')}
                onClick={() => pick({ from: preset.from, to: preset.to })}
              >
                {preset.label}
              </Button>
            )
          })}
        </div>
        <div className="grid grid-cols-2 gap-2 border-t border-line pt-3">
          {(['from', 'to'] as const).map((end) => (
            <div key={end} className="space-y-1">
              <Label htmlFor={`period-${end}`} className="text-12 text-ink-3">
                {end === 'from' ? 'С' : 'По'}
              </Label>
              <Input
                id={`period-${end}`}
                type="date"
                value={draft[end] ?? ''}
                aria-invalid={backwards}
                className="h-8 px-2 text-13"
                onChange={(event) => setDraft({ ...draft, [end]: event.target.value || null })}
              />
            </div>
          ))}
        </div>
        {backwards && (
          <p role="alert" className="text-12 text-neg">
            Начало периода позже конца.
          </p>
        )}
        <Button size="sm" disabled={backwards} onClick={() => pick(draft)}>
          Показать
        </Button>
      </PopoverContent>
    </Popover>
  )
}
