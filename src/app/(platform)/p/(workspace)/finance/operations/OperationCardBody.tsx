'use client'

import { ChevronDownIcon, ChevronUpIcon, FileTextIcon } from 'lucide-react'
import Link from 'next/link'

import { Amount } from '@/ui/amount'
import { Button } from '@/ui/button'
import { KpiChip } from '@/ui/kpi-tile'

import { plural, type CardView } from './operations-view'
import { Marks } from './OperationsTable'

const BLOCK = 'border-t border-line pt-3.5'
const LINK = 'h-auto justify-start border-0 p-0 text-13 font-normal whitespace-normal text-brand'

/** The neighbours of the open operation on this page of the list. */
export function CardSteps({
  previous,
  next,
  onOpen,
}: {
  previous: number | null
  next: number | null
  onOpen: (id: number) => void
}) {
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Предыдущая операция"
        disabled={previous === null}
        onClick={() => previous !== null && onOpen(previous)}
      >
        <ChevronUpIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Следующая операция"
        disabled={next === null}
        onClick={() => next !== null && onOpen(next)}
      >
        <ChevronDownIcon />
      </Button>
    </>
  )
}

/**
 * Every fact of one operation (spec 736 EARS-911, 949). The acts stand under it, in
 * `OperationActs`: this part only reads.
 */
export function OperationCardBody({
  card,
  outside,
  onOpen,
  onCounterparty,
}: {
  card: CardView
  outside: string | null
  onOpen: (id: number) => void
  onCounterparty: (id: number) => void
}) {
  const { value, documents } = card
  const counterparty = card.counterparty
  return (
    <div className="flex flex-col gap-3.5 text-13">
      {outside !== null && <p className="rounded-md bg-raised px-3 py-2 text-ink-2">{outside}</p>}
      <div>
        {card.to !== null && (
          <p className="mb-1 text-ink-2">
            {card.from}
            <span className="text-ink-3"> → </span>
            {card.to}
          </p>
        )}
        <p className="flex flex-wrap items-baseline gap-x-2">
          <Amount text={card.amount} size="xl" tone={card.positive ? 'pos' : undefined} />
          {card.amountTo !== null && (
            <>
              <span className="text-20 text-ink-3">→</span>
              <Amount text={card.amountTo} size="xl" />
            </>
          )}
        </p>
        {(value.text !== null || value.reason !== null) && (
          <p className="mt-1 text-ink-2">
            в рублях{' '}
            {value.text !== null ? (
              <Amount text={value.text} size="s" className="font-medium text-ink-1" />
            ) : (
              <span>— {value.reason}</span>
            )}
          </p>
        )}
        {value.fee !== null && <p className="mt-1 text-ink-2">{value.fee}</p>}
        <div className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
          <Marks marks={card.marks} />
          {value.marks.map((mark) => (
            <KpiChip key={mark} tone="warn">
              {mark}
            </KpiChip>
          ))}
        </div>
      </div>

      {card.request !== null && (
        <section className={BLOCK}>
          <h3 className="mb-1 font-semibold">Заявка № {card.request.id}</h3>
          {card.request.paymentReversed && (
            <p className="mb-1 text-ink-2">
              Оплата сторнирована. Что делать с заявкой, решается отдельно.
            </p>
          )}
          <Button asChild variant="link" className={LINK}>
            <Link href={`/p/finance/requests?request=${card.request.id}`}>Открыть заявку</Link>
          </Button>
        </section>
      )}

      <dl className={`${BLOCK} grid grid-cols-[112px_minmax(0,1fr)] gap-x-3 gap-y-2`}>
        {card.facts.map((fact) => (
          <div key={fact.label} className="contents">
            <dt className="text-ink-3">{fact.label}</dt>
            <dd className="break-words text-ink-1">{fact.value}</dd>
          </div>
        ))}
      </dl>

      {card.steps.length > 0 && (
        <section className={BLOCK}>
          <h3 className="mb-1 font-semibold">Обмен</h3>
          {card.steps.map((step) => (
            <p key={step} className="text-ink-2 tabular-nums">
              {step}
            </p>
          ))}
        </section>
      )}

      <section className={BLOCK}>
        <h3 className="mb-1.5 font-semibold">Документы</h3>
        {documents.count === 0 ? (
          <p className="text-ink-3">Документов нет</p>
        ) : documents.files === null ? (
          <p className="text-ink-2">
            {documents.count} {plural(documents.count, 'документ', 'документа', 'документов')}.
            Содержимое открыто автору заявки и финансовым ролям.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {documents.files.map((file) => (
              <li
                key={file.href}
                className="flex items-center gap-2.5 rounded-md border border-line px-3 py-2"
              >
                <FileTextIcon aria-hidden className="size-4 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ink-1" title={file.name}>
                    {file.name}
                  </span>
                  <span className="block text-12 text-ink-3">{file.kind}</span>
                </span>
                <Button asChild variant="link" className={LINK}>
                  <a href={file.href} aria-label={`Скачать ${file.name}`}>
                    Скачать
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(card.note !== null || card.noteHidden) && (
        <section className={BLOCK}>
          <h3 className="mb-1 font-semibold">Комментарий</h3>
          {card.note === null ? (
            <p className="text-ink-3">Комментарий видят автор и финансовые роли.</p>
          ) : (
            <p className="break-words whitespace-pre-wrap text-ink-2">{card.note}</p>
          )}
        </section>
      )}

      {card.history.length > 0 && (
        <section className={BLOCK}>
          <h3 className="mb-1.5 font-semibold">История исправлений</h3>
          <ol className="flex flex-col gap-2.5">
            {card.history.map((entry) => (
              <li key={entry.id} className="flex flex-col items-start gap-0.5">
                <span className="flex w-full flex-wrap items-baseline gap-x-2">
                  {entry.current ? (
                    <span aria-current="true" className="min-w-0 flex-1 font-medium text-ink-1">
                      {entry.text} — эта запись
                    </span>
                  ) : (
                    <span className="min-w-0 flex-1">
                      <Button
                        variant="link"
                        className={`${LINK} text-left`}
                        onClick={() => onOpen(entry.id)}
                      >
                        {entry.text}
                      </Button>
                    </span>
                  )}
                </span>
                <span className="text-12 text-ink-3">Дата денег: {entry.date}</span>
                {entry.reason !== null && (
                  <span className="break-words text-ink-2">Причина: {entry.reason}</span>
                )}
                {entry.by !== null && (
                  <span className="text-12 text-ink-3">Исправление записано: {entry.by}</span>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {card.closed !== null && (
        <section className={BLOCK}>
          <h3 className="mb-1 font-semibold">Запись закрыта после сторно</h3>
          <p className="break-words text-ink-2">Причина: {card.closed.reason}</p>
          <p className="text-12 text-ink-3">{card.closed.by}</p>
        </section>
      )}

      {counterparty !== null && (
        <div className={BLOCK}>
          <Button variant="link" className={LINK} onClick={() => onCounterparty(counterparty.id)}>
            Все операции: {counterparty.name}
          </Button>
        </div>
      )}
    </div>
  )
}
