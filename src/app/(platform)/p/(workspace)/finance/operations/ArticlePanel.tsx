'use client'

import { ChevronDownIcon, SearchIcon } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/ui/input-group'
import { cn } from '@/ui/utils'

import { ARTICLE_LINE_LABELS, type PanelLineView, type RegisterView } from './operations-view'

/**
 * The articles with what each one cost under the other filters (spec 736 EARS-905,
 * 918). Choosing one filters the table and leaves the other sums standing. Below
 * the width of three columns it folds into one line over the table.
 */
export function ArticlePanel({
  panel,
  withheld,
  value,
  onChange,
}: {
  panel: RegisterView['panel']
  /** Why the panel has no sums at all: said once, not on every line. Null where it has them. */
  withheld: string | null
  value: string | null
  onChange: (value: string | null) => void
}) {
  const [find, setFind] = useState('')
  const [unfolded, setUnfolded] = useState(false)
  const wanted = find.trim().toLowerCase()
  const articles = panel.articles.filter(({ name }) => name.toLowerCase().includes(wanted))
  const chosen =
    value === null
      ? 'все'
      : (panel.articles.find((line) => line.value === value)?.name ??
        ARTICLE_LINE_LABELS[value as keyof typeof ARTICLE_LINE_LABELS] ??
        value)
  const bare = (line: PanelLineView) =>
    withheld === null ? line : { ...line, reason: null, marks: [] }
  const pick = (next: string | null) => {
    setUnfolded(false)
    onChange(next)
  }
  return (
    <section
      aria-label="Статьи"
      className="rounded-lg border border-line bg-panel xl:sticky xl:top-3 xl:max-h-[calc(100vh-24px)] xl:overflow-y-auto"
    >
      <Button
        variant="ghost"
        aria-expanded={unfolded}
        className="h-11 w-full justify-start gap-2 px-4 text-13 xl:hidden"
        onClick={() => setUnfolded(!unfolded)}
      >
        <span className="font-semibold">Статьи</span>
        <span className="min-w-0 truncate font-normal text-ink-2">{chosen}</span>
        <ChevronDownIcon
          aria-hidden
          className={cn('ml-auto text-ink-3', unfolded && 'rotate-180')}
        />
      </Button>
      <h2 className="hidden px-4 pt-3 text-13 font-semibold text-ink-1 xl:block">Статьи</h2>
      <div className={cn('px-4 pt-1 pb-4 xl:block xl:pt-3', !unfolded && 'hidden')}>
        <InputGroup className="mb-2 h-[30px] rounded-md">
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={find}
            aria-label="Найти статью"
            placeholder="Найти статью"
            className="text-13 md:text-13"
            onChange={(event) => setFind(event.target.value)}
          />
        </InputGroup>
        <div className="-mx-2 flex flex-col gap-px">
          <Line current={value === null} onClick={() => pick(null)}>
            Все статьи
          </Line>
          <div className="flex justify-between px-2 pt-2.5 pb-1 text-12 text-ink-3">
            <span>Расходы</span>
            <span>{withheld ?? '₽'}</span>
          </div>
          {articles.map((line) => (
            <Line
              key={line.value}
              current={line.value === value}
              sum={bare(line)}
              onClick={() => pick(line.value)}
            >
              {line.name}
            </Line>
          ))}
          {articles.length === 0 && (
            <p className="px-2 py-1.5 text-13 text-ink-3">
              {wanted === '' ? 'Статей пока нет' : 'Такой статьи нет'}
            </p>
          )}
          <div className="my-2 border-t border-line" />
          <Line current={value === 'none'} sum={bare(panel.none)} onClick={() => pick('none')}>
            {ARTICLE_LINE_LABELS.none}
          </Line>
          <div className="px-2 py-[5px] text-13 text-ink-2">
            <SumLine line={bare(panel.fees)}>{panel.fees.name}</SumLine>
          </div>
          <Line current={value === 'income'} onClick={() => pick('income')}>
            {ARTICLE_LINE_LABELS.income}
          </Line>
          <Line current={value === 'internal'} onClick={() => pick('internal')}>
            {ARTICLE_LINE_LABELS.internal}
          </Line>
        </div>
      </div>
    </section>
  )
}

function Line({
  current,
  sum,
  onClick,
  children,
}: {
  current: boolean
  sum?: PanelLineView
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      variant="ghost"
      aria-pressed={current}
      onClick={onClick}
      className={cn(
        'h-auto w-full justify-start border-0 px-2 py-[5px] text-left text-13 font-normal whitespace-normal text-ink-2 hover:bg-raised',
        current && 'bg-brand-soft font-medium text-ink-1 hover:bg-brand-soft',
      )}
    >
      {sum === undefined ? children : <SumLine line={sum}>{children}</SumLine>}
    </Button>
  )
}

function SumLine({ line, children }: { line: PanelLineView; children: React.ReactNode }) {
  const aside = [...(line.reason === null ? [] : [line.reason]), ...line.marks].join(', ')
  return (
    <span className="block w-full min-w-0">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words">{children}</span>
        <span
          className={cn(
            'shrink-0 text-12 tabular-nums',
            line.sum === '0' ? 'text-ink-3' : 'text-ink-2',
          )}
        >
          {line.sum ?? '—'}
        </span>
      </span>
      {aside !== '' && (
        <span className="block text-right text-11 font-normal text-ink-3">{aside}</span>
      )}
    </span>
  )
}
