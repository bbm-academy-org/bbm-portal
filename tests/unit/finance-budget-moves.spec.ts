// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  amountOfPercentage,
  changeTotal,
  edgeMove,
  moveMoney,
  pointedAt,
  pointerStep,
  reachOf,
  setLineAmount,
  shareText,
  shortageText,
  sliderStep,
  undistributedOf,
  undoLastMove,
  withLine,
  withoutLine,
  type DraftBoard,
  type MoveResult,
} from '@/lib/finance/approval/moves'
import { articleWarning, totalWarning } from '@/lib/finance/approval/warnings'

/** The board of acceptance scenario 1: 1,200,000 roubles. Articles and sums are invented. */
const CONTENT = 1
const EXPERTS = 2
const PROMOTION = 3
const rub = (value: number) => BigInt(value) * 100n

const empty: DraftBoard = {
  total: rub(1_200_000),
  lines: [CONTENT, EXPERTS, PROMOTION].map((id) => ({ id, amount: 0n })),
  lastMove: null,
}
const distributed: DraftBoard = {
  ...empty,
  lines: [
    { id: CONTENT, amount: rub(420_000) },
    { id: EXPERTS, amount: rub(300_000) },
    { id: PROMOTION, amount: rub(120_000) },
  ],
}

function moved(result: MoveResult) {
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.shortage, (_, v) => `${v}`)}`)
  return result
}
const amounts = (board: DraftBoard) => board.lines.map((line) => line.amount)
const everything = (board: DraftBoard) =>
  amounts(board).reduce((sum, amount) => sum + amount, undistributedOf(board))

describe('three ways to set an amount (spec 746 §A)', () => {
  it('EARS-1006: an amount and a percentage set the same line, and the rest follows', () => {
    let board = moved(setLineAmount(empty, CONTENT, rub(420_000), 'undistributed')).board
    board = moved(setLineAmount(board, EXPERTS, rub(300_000), 'undistributed')).board
    const tenPercent = amountOfPercentage(board.total, '10')
    expect(tenPercent).toBe(rub(120_000))
    board = moved(setLineAmount(board, PROMOTION, tenPercent!, 'undistributed')).board

    expect(amounts(board)).toEqual(amounts(distributed))
    expect(undistributedOf(board)).toBe(rub(360_000))
    expect(shareText(rub(420_000), board.total)).toBe('35')
  })

  it.each([
    [1n, '50', 1n],
    [1n, '49,9', 0n],
    [100_001n, '33.3', 33_300n],
    [200n, '0,25', 1n],
    [rub(1_200_000), ' 12,5 % ', rub(150_000)],
    [2n ** 62n, '100', 2n ** 62n],
  ])('EARS-1006: of a total of %s, %s percent is %s, rounded half up', (total, typed, amount) => {
    expect(amountOfPercentage(total, typed)).toBe(amount)
  })

  it.each(['', '%', '-1', 'десять', '1,2,3', '1e3'])(
    'EARS-1006: «%s» is not a percentage',
    (typed) => {
      expect(amountOfPercentage(rub(100), typed)).toBeNull()
    },
  )

  it('EARS-1006: a shown percentage has one decimal, so three thirds add up to 99.9', () => {
    expect([1n, 1n, 1n].map((part) => shareText(part, 3n))).toEqual(['33,3', '33,3', '33,3'])
    expect(shareText(1n, 2_000n)).toBe('0,1')
    expect(shareText(0n, 0n)).toBe('0')
  })
})

describe('a move (spec 746 §A)', () => {
  it('EARS-1007: the destination gains what the source loses, and no other line changes', () => {
    const result = moved(
      moveMoney(distributed, { from: EXPERTS, to: CONTENT, amount: rub(50_000) }),
    )
    expect(amounts(result.board)).toEqual([rub(470_000), rub(250_000), rub(120_000)])
    expect(result.sides).toEqual({
      from: { place: EXPERTS, before: rub(300_000), after: rub(250_000) },
      to: { place: CONTENT, before: rub(420_000), after: rub(470_000) },
    })
    expect(undistributedOf(result.board)).toBe(rub(360_000))
    expect(amounts(distributed)).toEqual([rub(420_000), rub(300_000), rub(120_000)])
  })

  it('EARS-1007: «Не распределено» is a source and a destination; the total never changes', () => {
    const steps = [
      { from: 'undistributed', to: PROMOTION, amount: rub(360_000) },
      { from: CONTENT, to: 'undistributed', amount: 1n },
      { from: PROMOTION, to: EXPERTS, amount: 33n },
    ] as const
    let board = distributed
    for (const step of steps) {
      board = moved(moveMoney(board, step)).board
      expect(board.total).toBe(rub(1_200_000))
      expect(everything(board)).toBe(board.total)
    }
    expect(undistributedOf(board)).toBe(1n)
  })

  it('EARS-1007: more than the source holds is refused with what is missing and what is there', () => {
    const result = moveMoney(distributed, { from: EXPERTS, to: CONTENT, amount: rub(350_000) })
    if (result.ok) throw new Error('the move went through')
    expect(result.shortage).toEqual({
      from: EXPERTS,
      to: CONTENT,
      asked: rub(350_000),
      available: rub(300_000),
      missing: rub(50_000),
      offer: { from: EXPERTS, to: CONTENT, amount: rub(300_000) },
    })
    const words = { name: () => '«Эксперты»', money: (value: bigint) => `${value / 100n} ₽` }
    expect(shortageText(result.shortage, words)).toEqual({
      message: '«Эксперты»: есть 300000 ₽, а нужно 350000 ₽. Не хватает 50000 ₽.',
      offer: 'Взять 300000 ₽',
    })
    expect(amounts(moved(moveMoney(distributed, result.shortage.offer!)).board)).toEqual([
      rub(720_000),
      0n,
      rub(120_000),
    ])
  })

  it('EARS-1007: an empty source has nothing to offer', () => {
    const result = moveMoney(empty, { from: EXPERTS, to: CONTENT, amount: 1n })
    if (result.ok) throw new Error('the move went through')
    expect(result.shortage.offer).toBeNull()
    expect(shortageText(result.shortage, { name: () => 'X', money: String }).offer).toBeNull()
  })

  it('EARS-1007: the last move is undone once, and nothing else with it', () => {
    const first = moved(moveMoney(distributed, { from: EXPERTS, to: CONTENT, amount: 500n })).board
    const second = moved(
      moveMoney(first, { from: 'undistributed', to: PROMOTION, amount: 700n }),
    ).board
    const undone = moved(undoLastMove(second)!).board
    expect(amounts(undone)).toEqual(amounts(first))
    expect(undoLastMove(undone)).toBeNull()
    expect(undoLastMove(distributed)).toBeNull()
  })

  it('EARS-1007: an undo after a new total keeps that total, and is refused if the money is gone', () => {
    const returned = moved(
      moveMoney(distributed, { from: CONTENT, to: 'undistributed', amount: rub(100_000) }),
    ).board
    const raised = changeTotal(returned, rub(1_300_000))
    if (!raised.ok) throw new Error('refused')
    const undone = moved(undoLastMove(raised.board)!).board
    expect(undone.total).toBe(rub(1_300_000))
    expect(undistributedOf(undone)).toBe(rub(460_000))

    const lowered = changeTotal(returned, rub(750_000))
    if (!lowered.ok) throw new Error('refused')
    const refused = undoLastMove(lowered.board)!
    expect(refused.ok).toBe(false)
  })

  it('EARS-1007: a move of nothing changes nothing; one to itself or below zero is a mistake', () => {
    const before = moved(moveMoney(distributed, { from: EXPERTS, to: CONTENT, amount: 5n })).board
    expect(moved(moveMoney(before, { from: EXPERTS, to: CONTENT, amount: 0n })).board).toBe(before)
    expect(() => moveMoney(distributed, { from: CONTENT, to: CONTENT, amount: 1n })).toThrow()
    expect(() => moveMoney(distributed, { from: CONTENT, to: EXPERTS, amount: -1n })).toThrow()
    expect(() => moveMoney(distributed, { from: 99, to: EXPERTS, amount: 1n })).toThrow()
  })

  it('EARS-1007: an edge between neighbours moves their money and stops where one is empty', () => {
    expect(edgeMove(distributed, CONTENT, EXPERTS, rub(50_000))).toEqual({
      from: EXPERTS,
      to: CONTENT,
      amount: rub(50_000),
    })
    expect(edgeMove(distributed, CONTENT, EXPERTS, -rub(900_000))).toEqual({
      from: CONTENT,
      to: EXPERTS,
      amount: rub(420_000),
    })
    expect(edgeMove(distributed, PROMOTION, 'undistributed', rub(1)).from).toBe('undistributed')
  })

  it('EARS-1007: a new line is empty; a removed one returns its money to «Не распределено»', () => {
    const more = withLine(distributed, 'reserve')
    expect(more.lines.at(-1)).toEqual({ id: 'reserve', amount: 0n })
    expect(withLine(more, 'reserve')).toBe(more)
    const taken = moved(moveMoney(more, { from: EXPERTS, to: CONTENT, amount: 5n })).board
    const less = withoutLine(taken, EXPERTS)
    expect(undistributedOf(less)).toBe(rub(660_000) - 5n)
    expect(undoLastMove(less)).toBeNull()
  })
})

describe('the total (spec 746 §A)', () => {
  it('EARS-1005: lowering it leaves the amounts; below the lines it is refused', () => {
    const lowered = changeTotal(distributed, rub(1_000_000))
    if (!lowered.ok) throw new Error('refused')
    expect(amounts(lowered.board)).toEqual(amounts(distributed))
    expect(undistributedOf(lowered.board)).toBe(rub(160_000))
    expect(changeTotal(lowered.board, rub(800_000))).toEqual({
      ok: false,
      distributed: rub(840_000),
      toReturn: rub(40_000),
    })
  })
})

describe('the slider (spec 746 §A)', () => {
  it.each([
    [1_200_000, 10_000],
    [1_000_000, 10_000],
    [999_999, 5_000],
    [500_000, 5_000],
    [499_999, 2_000],
    [200, 2],
    [199, 1],
    [50, 1],
    [0, 1],
  ])('EARS-1009: of a total of %s the step is %s whole units', (total, step) => {
    expect(sliderStep(rub(total))).toBe(rub(step))
  })

  it.each([
    [1_200_000, 2_260, 1_000],
    [1_200_000, 1_200, 1_000],
    [1_200_000, 1_199, 2_000],
    [1_200_000, 300, 5_000],
    [1_200_000, 60, 10_000],
    [50, 2_260, 1],
  ])('EARS-1009: of %s on %s pixels a pointer sets steps of %s', (total, pixels, step) => {
    expect(pointerStep(rub(total), pixels)).toBe(rub(step))
  })

  it('EARS-1009: a pointer means whole steps, and at an end that end to the kopeck', () => {
    const at = (exact: bigint) => pointedAt(exact, rub(1_000), -rub(5_000) - 37n, rub(5_000) + 37n)
    expect(at(rub(1_499))).toBe(rub(1_000))
    expect(at(rub(1_500))).toBe(rub(2_000))
    expect(at(-rub(1_499))).toBe(-rub(1_000))
    expect(at(-rub(1_500))).toBe(-rub(2_000))
    expect(at(rub(9_000))).toBe(rub(5_000) + 37n)
    expect(at(-rub(9_000))).toBe(-rub(5_000) - 37n)
  })

  it('EARS-1009: the reach is the amount of the line plus what the source holds', () => {
    expect(reachOf(distributed, PROMOTION, 'undistributed')).toBe(rub(480_000))
    expect(reachOf(distributed, PROMOTION, CONTENT)).toBe(rub(540_000))
  })

  it('EARS-1009: an amount beyond the reach is refused and the stored amounts stay', () => {
    const result = setLineAmount(distributed, PROMOTION, rub(540_001), CONTENT)
    if (result.ok) throw new Error('the move went through')
    expect(result.shortage.missing).toBe(rub(1))
    expect(amounts(distributed)).toEqual([rub(420_000), rub(300_000), rub(120_000)])
  })
})

describe('the source of the table (spec 746 §A)', () => {
  it('EARS-1013: an increase comes from the chosen source and a decrease returns to it', () => {
    const more = moved(setLineAmount(distributed, PROMOTION, rub(140_000), CONTENT)).board
    expect(amounts(more)).toEqual([rub(400_000), rub(300_000), rub(140_000)])
    expect(undistributedOf(more)).toBe(rub(360_000))
    const less = moved(setLineAmount(more, PROMOTION, rub(100_000), CONTENT)).board
    expect(amounts(less)).toEqual([rub(440_000), rub(300_000), rub(100_000)])
  })

  it('EARS-1013: for the source itself «Не распределено» stands in', () => {
    const more = moved(setLineAmount(distributed, CONTENT, rub(430_000), CONTENT))
    expect(more.sides.from.place).toBe('undistributed')
    expect(undistributedOf(more.board)).toBe(rub(350_000))
    expect(reachOf(distributed, CONTENT, CONTENT)).toBe(rub(780_000))
  })
})

describe('the warnings (spec 746 §A)', () => {
  const known = (amount: bigint) => ({ status: 'known', amount }) as const
  const withheld = { status: 'withheld', currencies: ['THB'] } as const

  it('EARS-1012: an amount below spent and promised together warns with the excess', () => {
    const money = { spent: known(700n), promised: known(400n) }
    expect(articleWarning(1_000n, money)).toEqual({ excess: 100n, atLeast: false })
    expect(articleWarning(1_100n, money)).toBeNull()
  })

  it('EARS-1012: a sum that cannot be counted is not taken for zero', () => {
    expect(articleWarning(500n, { spent: known(700n), promised: withheld })).toEqual({
      excess: 200n,
      atLeast: true,
    })
    expect(articleWarning(800n, { spent: known(700n), promised: withheld })).toBeNull()
  })

  it('EARS-1012: a total beyond the rest of the overall limit warns with the excess', () => {
    expect(totalWarning(1_000n, 900n)).toBe(100n)
    expect(totalWarning(900n, 900n)).toBeNull()
    expect(totalWarning(10n, -5n)).toBe(15n)
    expect(totalWarning(10n, null)).toBeNull()
  })
})
