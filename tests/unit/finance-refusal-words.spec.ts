// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { refusalView } from '@/app/(platform)/p/(workspace)/finance/operations/operations-view'
import type { LedgerBreach } from '@/lib/finance/correction/check'
import { breachWords, ownCostWords } from '@/lib/finance/correction/refusal-words'

/**
 * What a refusal of the check says — spec 736 EARS-948 (issue #389): one test for each row
 * of the table. It states the rule and what cannot be undone, and works out no order.
 */
const ordinary = { operationId: 8, occurredOn: '2026-04-01', boundary: false }
const ofRequest = { ...ordinary, boundary: true }
const cost = (shortage: boolean): LedgerBreach => ({
  line: 'cost',
  cause: 'later',
  operationId: 8,
  currencies: ['USD'],
  shortage,
})
const results: LedgerBreach = { line: 'exchange-results', operationId: 8 }

const LEFT =
  'операция #8 от 2026-04-01 осталась бы без денег, из которых она оплачена (USD), и бюджет ' +
  'не знал бы, сколько она стоила. '
const SHORT =
  'на операцию #8 от 2026-04-01 не хватило валюты счёта (USD): она пришла позже. Нехватка снова ' +
  'стала бы незакрытой, и бюджет не знал бы, сколько стоит валюта на счёте. '
const CHANGED =
  'у более поздней операции той же валютной пары записан курсовой результат, и он стал бы ' +
  'другим: операция #8 от 2026-04-01. '
const CAUTION =
  'Сторно не отменить, а оплату заявки и возврат сотруднику сторнировать нельзя: прежде чем ' +
  'начинать, посмотрите, нет ли их среди других операций в этой валюте'
const OF_REQUEST =
  'Это оплата заявки или возврат сотруднику: такую операцию пока нельзя ни исправить, ни ' +
  'сторнировать'
const MISSING =
  'ведите недостающий обмен: он введётся, если в силе нет более поздних операций той же пары'
const DATE_OR_EXCHANGE =
  'Проверьте дату, которой валюта пришла на счёт: если на самом деле раньше, исправьте её. ' +
  'Если не хватает обмена, введите его: он введётся, если в силе нет более поздних операций ' +
  'той же пары'
const PAIR =
  'пришлось бы сторнировать ту и все более поздние операции этой пары, начиная с последней, и ' +
  'потом ввести их заново. '

describe('the words of a refusal (EARS-948)', () => {
  it('cost: an ordinary operation is named', () => {
    expect(breachWords(cost(false), ordinary, true)).toBe(
      `${LEFT}Сначала исправьте или сторнируйте её либо в${MISSING}. ${CAUTION}`,
    )
  })

  it('cost: an old shortage asks for the date of the money first, then for a missing exchange', () => {
    expect(breachWords(cost(true), ordinary, true)).toBe(
      `${SHORT}${DATE_OR_EXCHANGE}. Иначе исправьте или сторнируйте ту операцию. ${CAUTION}`,
    )
  })

  it('cost: a request’s payment leaves the missing exchange, or the date of the money', () => {
    expect(breachWords(cost(false), ofRequest, true)).toBe(`${LEFT}${OF_REQUEST}. В${MISSING}`)
    expect(breachWords(cost(true), ofRequest, true)).toBe(
      `${SHORT}${OF_REQUEST}. ${DATE_OR_EXCHANGE}`,
    )
  })

  it('exchange results: the rule for the pair, for a correction and for a cancelling', () => {
    expect(breachWords(results, ordinary, true)).toBe(
      `${CHANGED}Чтобы исправить эту, ${PAIR}${CAUTION}`,
    )
    expect(breachWords(results, ordinary, false)).toBe(
      `${CHANGED}Чтобы сторнировать эту, ${PAIR}${CAUTION}`,
    )
  })

  it('exchange results: a request’s payment advises nothing', () => {
    expect(breachWords(results, ofRequest, true)).toBe(`${CHANGED}${OF_REQUEST}`)
  })

  it('own cost: cancelled and entered again, an exchange after a look at its pair', () => {
    const free = ownCostWords(7, ['USD'], { obstacle: null, exchanges: false })
    expect(free).toMatch(/^у операции #7 не осталось бы .+ Сторнируйте её и введите заново$/)
    expect(ownCostWords(7, ['USD'], { obstacle: null, exchanges: true })).toBe(
      `${free}. Обмен не введётся заново, пока в силе более поздние операции его пары: сначала ` +
        'посмотрите их',
    )
    const held = ownCostWords(7, ['USD'], { obstacle: 'причина', exchanges: true })
    expect(held).toMatch(/\. Сторнировать её сейчас тоже нельзя: причина$/)
    expect(held).not.toContain('введите заново')
  })

  it('debts and archived accounts', () => {
    const debts = { line: 'debts', operationId: 8, itemId: null } as const
    expect(breachWords(debts, ofRequest, true)).toBe(
      'этот долг уже возмещён сотруднику, операция #8 от 2026-04-01. Сначала нужно отменить ' +
        'возмещение, а его пока нельзя ни исправить, ни сторнировать',
    )
    expect(breachWords({ ...debts, operationId: null, itemId: 5 }, null, true)).toBe(
      'этот долг возмещает запись #5, которая ждёт проведения. Сначала отклоните её',
    )
    const archived = { line: 'archived-accounts', accountId: 3, name: 'Касса' } as const
    expect(breachWords(archived, null, true)).toBe(
      'изменился бы остаток счёта «Касса», а он в архиве. Верните счёт из архива, исправьте ' +
        'операцию, переведите с него деньги и снова отправьте в архив',
    )
  })

  it('names no operation but the one of the breach', () => {
    for (const named of [ordinary, ofRequest]) {
      for (const breach of [cost(false), cost(true), results]) {
        for (const corrects of [true, false]) {
          expect(breachWords(breach, named, corrects).match(/#\d+/g)).toEqual(['#8'])
        }
      }
    }
  })
})

describe('the same on the screen', () => {
  const shown = (breach: LedgerBreach, named: typeof ordinary) =>
    refusalView({ message: `Отказано: ${breachWords(breach, named, true)} (EARS-948).`, breach })

  it('what is wrong, what the rule asks and what cannot be undone stand apart', () => {
    for (const [breach, starts] of [
      [cost(false), 'Сначала'],
      [cost(true), 'Проверьте дату'],
      [results, 'Чтобы исправить эту'],
    ] as const) {
      const { paragraphs, target } = shown(breach, ordinary)
      expect(paragraphs).toHaveLength(3)
      expect(paragraphs[0]).toContain('№ 8 от 01.04.2026')
      expect(paragraphs[1]!.startsWith(starts)).toBe(true)
      expect(paragraphs[2]).toBe(`${CAUTION}.`)
      expect(target).toEqual({ kind: 'operation', id: 8 })
    }
    expect(shown(results, ofRequest).paragraphs[1]).toBe(`${OF_REQUEST}.`)
    expect(shown(cost(true), ofRequest).paragraphs.slice(1)).toEqual([
      `${OF_REQUEST}. ${DATE_OR_EXCHANGE}.`,
    ])
  })
})
