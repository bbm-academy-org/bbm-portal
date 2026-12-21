import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { VoteWire } from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

import { boardOfRound, itemOf, roundOf, voteOf } from '../helpers/budget-round'
import { browserParts, GOES_ON, plain, serve, show } from '../helpers/budget-screen'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }))

/**
 * Objections, replies and wishes beside the table — spec 746 EARS-1020, 1027, 1028 (issue
 * #769). Every name and word is invented.
 */
const REPLY: VoteWire['replies'][number] = {
  id: 70,
  author: { id: 5, name: 'Игорь Набросков' },
  body: 'Оплачено только до февраля',
  repliedAt: '2027-01-03T09:00:00.000Z',
} as never

const objection = (status: 'no_reply' | 'replied' | 'rejected', rest: Partial<VoteWire> = {}) =>
  voteOf(3, 13, 'objection', {
    comment: 'Уже оплачено',
    objection: {
      status,
      replyUntil: status === 'replied' ? null : '2027-01-15T21:00:00.000Z',
      rejectUntil: status === 'replied' ? '2027-01-05T15:00:00.000Z' : null,
    } as never,
    ...rest,
  })
const round = (...votes: VoteWire[]) =>
  roundOf([itemOf(2, 'Платформа', '20000000', { state: 'objection', votes })])

const panel = () => screen.getByRole('region', { name: /Возражения и ответы/ })
const says = () => plain(panel().textContent)
const button = (name: string) => within(panel()).getByRole('button', { name })
const noButtons = () => expect(within(panel()).queryAllByRole('button')).toEqual([])

beforeAll(browserParts)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('objections and replies (EARS-1027)', () => {
  it('says so when there is none', () => {
    show(boardOfRound(round()))
    expect(says()).toContain('Возражений пока нет')
  })

  it('EARS-1028: an objection stands with its name, its reason and the time left for a reply', () => {
    show(boardOfRound(round(objection('no_reply'))))
    expect(says()).toContain('Возражения и ответы 1')
    expect(says()).toContain('ПлатформаЕсть возражение')
    expect(says()).toContain('Вера Тестова возражает')
    expect(says()).toContain('Уже оплачено')
    expect(says()).toContain('Автор может ответить до конца 15 января')
    noButtons()
  })

  it('EARS-1027: a reply stands under its objection with the time left to reject it', () => {
    show(boardOfRound(round(objection('replied', { replies: [REPLY] }))))
    expect(says()).toMatch(
      /Уже оплачено.*Игорь Набросков, ответ автора.*Оплачено только до февраля/,
    )
    expect(says()).toContain(
      'Вера Тестова может сказать, что ответ не снимает возражение, до 18:00 5 января',
    )
    noButtons()
  })

  it('EARS-1027: the author replies in words, and a refusal keeps them', async () => {
    const after = boardOfRound(round(objection('no_reply')), {})
    const sent = serve(after, { status: 422, text: 'Время на ответ прошло (EARS-1028).' })
    show(boardOfRound(round(objection('no_reply')), { reply: [3] }))
    fireEvent.click(button('Ответить'))
    const field = within(panel()).getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Ответ на возражение: Платформа',
    })
    fireEvent.click(button('Отправить ответ'))
    await screen.findByText('Напишите ответ.')
    fireEvent.change(field, { target: { value: 'Нужен ещё месяц' } })
    fireEvent.click(button('Отправить ответ'))
    await screen.findByText('Время на ответ прошло.')
    // The right to reply is gone with the new read, and the words are still there.
    expect(field.isConnected).toBe(true)
    expect(field.value).toBe('Нужен ещё месяц')
    expect(sent).toEqual([
      { method: 'POST', path: '/objections/3/replies', body: { body: 'Нужен ещё месяц' } },
    ])
  })

  it('EARS-1027: a sent reply closes its form, and a further one may follow', async () => {
    serve(boardOfRound(round(objection('replied', { replies: [REPLY] })), { reply: [3] }))
    show(boardOfRound(round(objection('no_reply')), { reply: [3] }))
    fireEvent.click(button('Ответить'))
    fireEvent.change(within(panel()).getByRole('textbox'), { target: { value: 'Да' } })
    fireEvent.click(button('Отправить ответ'))
    await waitFor(() => expect(within(panel()).queryByRole('textbox')).toBeNull())
    expect(document.activeElement).toBe(button('Дополнить ответ'))
    expect(says()).toContain('Оплачено только до февраля')
  })

  it('EARS-1027: the objector says the reply does not lift the objection', async () => {
    const rejected = objection('rejected', {
      replies: [REPLY],
      reactions: [
        { id: 1, kind: 'reply_rejected', reactedAt: '2027-01-04T09:00:00.000Z' },
      ] as never,
    })
    const sent = serve(boardOfRound(round(rejected), { memberId: 13, lift: [3] }), GOES_ON)
    show(
      boardOfRound(round(objection('replied', { replies: [REPLY] })), {
        memberId: 13,
        lift: [3],
        reject: [70],
      }),
    )
    fireEvent.click(button('Ответ не снимает возражение'))
    await waitFor(() => expect(says()).toContain('Вера Тестова: ответ не снимает возражение'))
    expect(sent).toEqual([
      { method: 'POST', path: '/replies/70/reject/check', body: undefined },
      { method: 'POST', path: '/replies/70/reject', body: undefined },
    ])
    // The button is gone with the act: the focus is on what is left beside it.
    await waitFor(() => expect(document.activeElement).toBe(button('Снимаю возражение')))
  })

  it('EARS-1027: a lifted objection stays in view as lifted', async () => {
    const lifted = objection('replied', {
      objection: null,
      reactions: [
        { id: 2, kind: 'objection_withdrawn', reactedAt: '2027-01-04T09:00:00.000Z' },
      ] as never,
    })
    const sent = serve(boardOfRound(round(lifted), { memberId: 13 }), GOES_ON)
    show(boardOfRound(round(objection('no_reply')), { memberId: 13, lift: [3] }))
    fireEvent.click(button('Снимаю возражение'))
    await waitFor(() => expect(says()).toContain('Вера Тестова: возражение снято'))
    expect(sent).toEqual([
      { method: 'POST', path: '/objections/3/lift/check', body: undefined },
      { method: 'POST', path: '/objections/3/lift', body: undefined },
    ])
    noButtons()
  })

  const lifting = () =>
    show(boardOfRound(round(objection('no_reply')), { memberId: 13, lift: [3] }))
  const ENDING = 'Если снять возражение, голосование закончится (EARS-1029).'

  it('EARS-1029: lifting the objection that ends the vote is confirmed before it is recorded', async () => {
    const told = { endsRound: true, message: ENDING }
    const sent = serve(boardOfRound(round()), told)
    lifting()
    fireEvent.click(button('Снимаю возражение'))
    const first = await screen.findByRole('alertdialog')
    expect(plain(first.textContent)).toContain('Если снять возражение, голосование закончится.')
    fireEvent.click(within(first).getByRole('button', { name: 'Вернуться' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(sent.map(({ path }) => path)).toEqual(['/objections/3/lift/check'])
  })

  it('EARS-1029: it is asked also when another act came between the question and the lifting', async () => {
    const sent = serve(
      boardOfRound(round()),
      { endsRound: false, message: null },
      { status: 409, text: ENDING },
    )
    lifting()
    fireEvent.click(button('Снимаю возражение'))
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Снять и закончить' }))
    await waitFor(() => expect(sent).toHaveLength(3))
    expect(sent.at(-1)).toEqual({
      method: 'POST',
      path: '/objections/3/lift',
      body: { endingAccepted: true },
    })
  })

  const REJECT_ENDS = 'Если ответ не снимает возражение, голосование закончится (EARS-1029).'
  const rejecting = () => {
    show(
      boardOfRound(round(objection('replied', { replies: [REPLY] })), {
        memberId: 13,
        lift: [3],
        reject: [70],
      }),
    )
    fireEvent.click(button('Ответ не снимает возражение'))
    return screen.findByRole('alertdialog')
  }

  it('EARS-1029: a rejected reply that ends the vote is confirmed before it is recorded', async () => {
    const sent = serve(boardOfRound(round()), { endsRound: true, message: REJECT_ENDS })
    const dialog = await rejecting()
    expect(plain(dialog.textContent)).toContain('Оставить возражение и закончить голосование?')
    expect(plain(dialog.textContent)).toContain('голосование закончится.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Вернуться' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(sent.map(({ path }) => path)).toEqual(['/replies/70/reject/check'])
  })

  it('EARS-1029: so is one that ends it because time ran out after the question', async () => {
    const sent = serve(
      boardOfRound(round()),
      { endsRound: false, message: null },
      { status: 409, text: REJECT_ENDS },
    )
    const dialog = await rejecting()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Оставить и закончить' }))
    await waitFor(() => expect(sent).toHaveLength(3))
    expect(sent.at(-1)).toEqual({
      method: 'POST',
      path: '/replies/70/reject',
      body: { endingAccepted: true },
    })
  })

  it('EARS-1027: a refused reply to earlier words is explained and stays readable', () => {
    const earlier = voteOf(2, 13, 'objection', {
      comment: 'Прежние слова',
      current: false,
      replies: [REPLY],
      reactions: [
        { id: 1, kind: 'reply_rejected', reactedAt: '2027-01-04T09:00:00.000Z' },
      ] as never,
    })
    show(boardOfRound(round(earlier, objection('rejected'))))
    expect(says()).toContain('Автор отвечал на прежние слова этого возражения')
    expect(says()).toContain('Автор может ответить до конца 15 января')
    fireEvent.click(button('Прежние ответы: 1'))
    expect(says()).toMatch(
      /Прежние слова.*Игорь Набросков, ответ автора.*Оплачено только до февраля.*ответ не снимает возражение/,
    )
  })

  it('EARS-1031: one article reads the same in the table and here, and a missing reply is told', () => {
    const over = roundOf(
      [
        itemOf(2, 'Платформа', '20000000', {
          accepted: false,
          open: false,
          state: 'objection',
          votes: [objection('no_reply', { objection: { status: 'no_reply' } as never })],
        }),
      ],
      { stage: 'finished' },
    )
    show(boardOfRound(over))
    expect(says()).toContain('ПлатформаНе согласована')
    expect(says()).toContain('Автор на это возражение не ответил.')
  })

  it('a refusal of a button stands under its objection', async () => {
    serve(boardOfRound(round(objection('no_reply')), { lift: [3] }), GOES_ON, {
      status: 422,
      text: 'Итог уже подведён.',
    })
    show(boardOfRound(round(objection('no_reply')), { lift: [3] }))
    fireEvent.click(button('Снимаю возражение'))
    expect(await within(panel()).findByText('Итог уже подведён.')).toBeTruthy()
  })
})

describe('the other words of the voters (EARS-1020)', () => {
  it('EARS-1020: wishes stand apart, and replaced answers open on demand', () => {
    show(
      boardOfRound(
        round(
          voteOf(1, 12, 'yes_with_wish', { comment: 'Сверить тариф' }),
          voteOf(2, 13, 'objection', { comment: 'Прежние слова', current: false }),
        ),
      ),
    )
    expect(says()).toContain('Пожелания')
    expect(says()).toContain('Борис ОбразцовПлатформаСверить тариф')
    expect(says()).not.toContain('Прежние слова')
    fireEvent.click(button('Прежние ответы: 1'))
    expect(says()).toContain('Прежние слова')
    expect(says()).toContain('Вера Тестова, возражаю')
  })
})

describe('the answering stage says whose turn it is (EARS-1028)', () => {
  const answering = (...votes: VoteWire[]) =>
    roundOf(
      [
        itemOf(2, 'Платформа', '20000000', { state: 'objection', votes }),
        itemOf(1, 'Контент', '42000000', { state: 'majority', open: false }),
      ],
      { stage: 'answering', latestResultAt: '2027-01-17T21:00:00.000Z' },
    )
  const page = () => plain(document.body.textContent)

  it('EARS-1028: it names what is awaited and from whom, and when the result comes at the latest', () => {
    show(boardOfRound(answering(objection('no_reply'))))
    expect(page()).toContain('Ждём ответа автора1 статьяПлатформа')
    expect(page()).toContain('Итог не позже17 январяК концу дня или раньше')
    expect(page()).not.toContain('Ждём возразивших')
    cleanup()
    // Answered already: the author owes nothing, the objector may still react.
    show(boardOfRound(answering(objection('replied', { replies: [REPLY] })), { reply: [3] }))
    expect(page()).toContain('Ждём возразивших1 статьяПлатформа')
    expect(page()).not.toContain('Ждём ответа автора')
    expect(page()).not.toContain('От вас ждут')
  })

  it('EARS-1028: the author is told which article waits and until when, and gets to the form', async () => {
    show(boardOfRound(answering(objection('no_reply')), { reply: [3], noVote: 'Срок прошёл.' }))
    expect(page()).toContain('От вас ждут ответа на возражение: «Платформа»')
    expect(page()).toContain('Ответить можно до конца 15 января.')
    fireEvent.click(screen.getByRole('button', { name: 'Ответить на возражение' }))
    const field = await within(panel()).findByRole('textbox')
    await waitFor(() => expect(document.activeElement).toBe(field))
  })

  it('EARS-1027: the objector is told of the reply and until when to say it is not enough', async () => {
    show(
      boardOfRound(answering(objection('replied', { replies: [REPLY] })), {
        memberId: 13,
        lift: [3],
        reject: [70],
      }),
    )
    expect(page()).toContain('Автор ответил на ваше возражение: «Платформа»')
    expect(page()).toContain('скажите об этом до 18:00 5 января')
    fireEvent.click(screen.getByRole('button', { name: 'Прочитать ответ' }))
    await waitFor(() => expect(document.activeElement?.id).toBe('objection-3'))
  })
})
