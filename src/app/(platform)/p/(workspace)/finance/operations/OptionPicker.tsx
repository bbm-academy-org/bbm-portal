'use client'

import { ChevronDownIcon, PlusIcon } from 'lucide-react'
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

export type PickerOption = {
  value: string
  label: string
  /** A quiet word at the right: a currency, an article. */
  note?: string | null
}
export type PickerGroup = { title?: string; options: PickerOption[] }

/**
 * One choice of the operation form (`.in` of `design-source/finance/operations`): a field
 * that says what is chosen, and a list that is searched by typing. Where a name may be
 * new, what was typed is offered as a new one.
 */
export function OptionPicker({
  value,
  shown,
  groups,
  placeholder,
  search,
  create,
  disabled = false,
  onChange,
  ...control
}: {
  value: string
  /** What the field says; null shows the placeholder. */
  shown: string | null
  groups: readonly PickerGroup[]
  placeholder: string
  search: string
  /** The value a typed name that is not in the list becomes; without it none is offered. */
  create?: (name: string) => string
  disabled?: boolean
  onChange: (value: string) => void
} & Pick<React.ComponentProps<'button'>, 'id' | 'aria-describedby' | 'aria-invalid' | 'ref'>) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const typed = text.trim()
  const known = groups.some(({ options }) =>
    options.some(({ label }) => label.toLowerCase() === typed.toLowerCase()),
  )
  const pick = (next: string) => {
    setOpen(false)
    setText('')
    if (next !== value) onChange(next)
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setText('')
      }}
    >
      <PopoverTrigger asChild>
        <Button
          {...control}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            'h-9 w-full min-w-0 justify-between rounded-md bg-transparent px-2.5 text-13 font-normal text-ink-1 max-md:h-11',
            shown === null && 'text-ink-3',
          )}
        >
          <span className="min-w-0 truncate" title={shown ?? undefined}>
            {shown ?? placeholder}
          </span>
          <ChevronDownIcon aria-hidden className="text-ink-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-64 p-0"
        aria-label={placeholder}
      >
        <Command>
          <CommandInput value={text} placeholder={search} onValueChange={setText} />
          <CommandList>
            {create === undefined && <CommandEmpty>Ничего не нашлось</CommandEmpty>}
            {groups.map(({ title, options }, index) => (
              <CommandGroup key={title ?? index} heading={title}>
                {options.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    keywords={[option.label]}
                    data-checked={option.value === value}
                    onSelect={() => pick(option.value)}
                  >
                    <span className="min-w-0 flex-1 break-words">{option.label}</span>
                    {option.note != null && (
                      <span className="shrink-0 text-12 text-ink-3">{option.note}</span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {create !== undefined && typed !== '' && !known && (
              <CommandGroup forceMount>
                <CommandItem
                  forceMount
                  value={`create:${typed}`}
                  onSelect={() => pick(create(typed))}
                >
                  <PlusIcon aria-hidden />
                  <span className="min-w-0 break-words">Добавить «{typed}»</span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
