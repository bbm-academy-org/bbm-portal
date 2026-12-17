'use client'

import React from 'react'

import { Button } from '@/ui/button'

import {
  countedOf,
  figureOf,
  spendingText,
  type ArticleMoneyView,
  type SpendingWire,
} from '../board-view'

import { useBoard } from './board-context'

/** Money that went past the articles of this budget: nothing else on the board shows it. */
export const OutsideSpending = React.memo(function OutsideSpending({
  spending,
  articles,
}: {
  spending: SpendingWire
  articles: { id: number; name: string }[]
}) {
  const { lines, send, mayEdit, money, nameOf } = useBoard()
  const rows: { id: number | null; name: string; money: ArticleMoneyView }[] = [
    ...spending.articles
      .filter(({ categoryId }) => !lines.includes(categoryId))
      .map((row) => ({
        id: row.categoryId,
        name: nameOf(row.categoryId),
        money: { spent: figureOf(row.spent), promised: figureOf(row.promised) },
      })),
    {
      id: null,
      name: 'Без статьи',
      money: {
        spent: figureOf(spending.withoutArticle.spent),
        promised: figureOf(spending.withoutArticle.promised),
      },
    },
  ].filter(
    ({ money: { spent, promised } }) =>
      countedOf({ spent, promised }) > 0n ||
      spent.status === 'withheld' ||
      promised.status === 'withheld',
  )
  if (rows.length === 0) return null
  return (
    <section
      aria-labelledby="budget-outside"
      className="rounded-lg border border-line bg-panel px-4 py-3"
    >
      <h2 id="budget-outside" className="text-13 font-semibold text-ink-1">
        Траты вне статей этого бюджета
      </h2>
      <ul className="mt-1 text-13">
        {rows.map(({ id, name, money: taken }) => (
          <li
            key={id ?? 'none'}
            className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line py-1.5 first:border-t-0"
          >
            <span className="min-w-0 flex-1 break-words text-ink-1 max-[106.24rem]:basis-full">
              {name}
            </span>
            <span className="text-12 text-ink-2 tabular-nums max-[106.24rem]:flex-1">
              потрачено {spendingText(taken.spent, money)}, обещано{' '}
              {spendingText(taken.promised, money)}
            </span>
            {mayEdit && id !== null && articles.some((article) => article.id === id) && (
              <Button
                variant="outline"
                size="sm"
                className="max-md:h-11"
                aria-label={`Добавить статью «${name}» в бюджет`}
                onClick={() => send({ type: 'add', line: id })}
              >
                Добавить
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
})
