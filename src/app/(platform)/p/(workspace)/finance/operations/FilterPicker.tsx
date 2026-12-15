'use client'

import { ChevronDownIcon } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/popover'
import { cn } from '@/ui/utils'

/** `icon`: a small mark before the word, decorative. */
export type FilterOption = { value: string; label: string; icon?: React.ReactNode }

/** The face of a filter: its name, then its value; a set one wears the accent. */
export function filterClass(active: boolean): string {
  return cn(
    'h-[30px] max-w-full min-w-0 shrink rounded-md bg-transparent px-2.5 text-13 font-normal text-ink-1',
    active &&
      'border-brand bg-brand-soft hover:bg-brand-soft dark:border-brand dark:bg-brand-soft dark:hover:bg-brand-soft',
  )
}

/**
 * Beside an open card the filters have just enough room for one line: there «все» is left
 * out, and a set value is cut sooner.
 */
export const TIGHT = '@min-[1240px]/ops:max-w-32 @min-[1640px]/ops:max-w-44'
export const TIGHT_ANY = '@min-[1240px]/ops:hidden @min-[1640px]/ops:inline'

/**
 * One filter of the register (`.in.f` of `design-source/finance/operations/kit/kit.css`):
 * a button that says what is chosen, and a list with a search where it is long. A
 * value with no option of its own — an id the register could not find — shows as given.
 */
export function FilterPicker({
  label,
  value,
  options,
  onChange,
  any = 'все',
}: {
  label: string
  value: string | null
  options: readonly FilterOption[]
  onChange: (value: string | null) => void
  any?: string
}) {
  const [open, setOpen] = useState(false)
  const chosen =
    value === null ? any : (options.find((option) => option.value === value)?.label ?? value)
  const pick = (next: string | null) => {
    setOpen(false)
    if (next !== value) onChange(next)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className={filterClass(value !== null)}>
          <span className="text-ink-3">{label}</span>
          <span className={cn('max-w-44 min-w-0 truncate', TIGHT, value === null && TIGHT_ANY)}>
            {chosen}
          </span>
          <ChevronDownIcon aria-hidden className="text-ink-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0" aria-label={label}>
        <Command>
          {options.length > 8 && <CommandInput placeholder={`Найти: ${label.toLowerCase()}`} />}
          <CommandList>
            <CommandEmpty>Ничего не нашлось</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="all"
                keywords={[any]}
                data-checked={value === null}
                onSelect={() => pick(null)}
              >
                {any}
              </CommandItem>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={`v:${option.value}`}
                  keywords={[option.label]}
                  data-checked={option.value === value}
                  onSelect={() => pick(option.value)}
                >
                  {option.icon}
                  <span className="min-w-0 break-words">{option.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
