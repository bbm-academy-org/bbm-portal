import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { VoteWire } from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

import { boardOfRound, closed, itemOf, roundOf, voteOf, waiting } from '../helpers/budget-round'
import { browserParts, GOES_ON, plain, serve, show } from '../helpers/budget-screen'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }))

/**
 * Objections, replies and wishes beside the table — spec 746 EARS-1020, 1027, 1029
 * (issues #769 and #788). Every name and word is invented.
 */
const REPLY: VoteWire['replies'][number] = {
  id: 70,
  author: { id: 5, name: 'Игорь Набросков' },
  body: 'Оплачено только до февраля',
  repliedAt: '2027-01-03T09:00:00.000Z',
}

/** What the server says of an objection; the screen prints it as it is. */
const NEXT = {
  no_reply: 'Ждёт ответа автора',
  replied: 'Вера Тестова может подумать над ответом до 18:00 5 января',
  answered: 'Время подумать над ответом закончилось',
}
const objection = (status: keyof typeof NEXT, rest: Partial<VoteWire> = {}) =>
  voteOf(3, 13, 'objection', {
    comment: 'Уже оплачено',
    objection: waiting(status, NEXT[status]),
    ...rest,
  })
/** Two replies, and the time to reconsider still runs. */
const again = () =>
  objection('replied', {
    replies: [
      REPLY,
      { ...REPLY, id: 71, body: 'Приложил счёт', repliedAt: '2027-01-05T09:00:00.000Z' },
    ],
  })
const left = (...votes: VoteWire[]) =>
  roundOf([closed(itemOf(2, 'Платформа', '20000000', { votes }), 'not_accepted')], {
    state: 'withdrawn',
    open: false,
    withdrawnAt: '2027-01-04T09:00:00.000Z',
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

  it('EARS-1027: an objection stands with its name, its reason and what it waits for', () => {
    show(boardOfRound(round(objection('no_reply'))))
    expect(says()).toContain('Возражения и ответы 1')
    expect(says()).toContain('ПлатформаЖдёт ответа автора')
    expect(says()).toContain('Вера Тестова возражает')
    expect(says()).toContain('Уже оплачено')
    expect(says().match(/Ждёт ответа автора/g)).toHaveLength(1)
    noButtons()
  })

  it('EARS-1027: a reply stands under its objection with the time left to reconsider', () => {
    show(boardOfRound(round(objection('replied', { replies: [REPLY] }))))
    expect(says()).toMatch(
      /Уже оплачено.*Игорь Набросков, ответ автора.*Оплачено только до февраля/,
    )
    expect(says()).toContain('Вера Тестова может подумать над ответом до 18:00 5 января')
    noButtons()
  })

  it('EARS-1027: the author replies in words, and a refusal keeps them', async () => {
    const after = boardOfRound(round(objection('no_reply')), {})
    const sent = serve(after, GOES_ON, { status: 422, text: 'Статья уже прошла (EARS-1029).' })
    show(boardOfRound(round(objection('no_reply')), { reply: [3] }))
    fireEvent.click(button('Ответить'))
    const field = within(panel()).getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Ответ на возражение: Платформа',
    })
    fireEvent.click(button('Отправить ответ'))
    await screen.findByText('Напишите ответ.')
    fireEvent.change(field, { target: { value: 'Нужен ещё месяц' } })
    fireEvent.click(button('Отправить ответ'))
    await screen.findByText('Статья уже прошла.')
    // The right to reply is gone with the new read, and the words are still there.
    expect(field.isConnected).toBe(true)
    expect(field.value).toBe('Нужен ещё месяц')
    expect(sent).toEqual([
      { method: 'POST', path: '/objections/3/replies/check', body: undefined },
      { method: 'POST', path: '/objections/3/replies', body: { body: 'Нужен ещё месяц' } },
    ])
  })

  it('EARS-1027: a sent reply closes its form, and a further one may follow', async () => {
    serve(boardOfRound(round(objection('replied', { replies: [REPLY] })), { reply: [3] }), GOES_ON)
    show(boardOfRound(round(objection('no_reply')), { reply: [3] }))
    fireEvent.click(button('Ответить'))
    fireEvent.change(within(panel()).getByRole('textbox'), { target: { value: 'Да' } })
    fireEvent.click(button('Отправить ответ'))
    await waitFor(() => expect(within(panel()).queryByRole('textbox')).toBeNull())
    expect(document.activeElement).toBe(button('Дополнить ответ'))
    expect(says()).toContain('Оплачено только до февраля')
  })

  it('EARS-1027: a lifted objection stays in view as lifted', async () => {
    const lifted = objection('replied', {
      objection: null,
      lifting: { id: 2, liftedAt: '2027-01-04T09:00:00.000Z' },
    })
    const sent = serve(boardOfRound(round(lifted), { memberId: 13 }), GOES_ON)
    show(boardOfRound(round(objection('no_reply')), { memberId: 13, lift: [3] }))
    fireEvent.click(button('Снимаю возражение'))
    await waitFor(() => expect(says()).toContain('Вы: возражение снято'))
    expect(sent).toEqual([
      { method: 'POST', path: '/objections/3/lift/check', body: undefined },
      { method: 'POST', path: '/objections/3/lift', body: undefined },
    ])
    noButtons()
  })

  const lifting = () =>
    show(boardOfRound(round(objection('no_reply')), { memberId: 13, lift: [3] }))
  const passes = [{ lineId: 102, articleName: 'Платформа' }]
  const LIFTS = 'Если снять возражение, пройдёт статья «Платформа» (EARS-1029).'
  const REPLIES = 'С вашим ответом на возражение пройдёт статья «Платформа» (EARS-1029).'

  it('EARS-1029: lifting an objection that makes the article pass is confirmed before it is recorded', async () => {
    const sent = serve(boardOfRound(round()), { passes, message: LIFTS })
    lifting()
    fireEvent.click(button('Снимаю возражение'))
    const first = await screen.findByRole('alertdialog')
    expect(plain(first.textContent)).toContain('Если снять возражение, пройдёт статья «Платформа».')
    fireEvent.click(within(first).getByRole('button', { name: 'Вернуться' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(sent.map(({ path }) => path)).toEqual(['/objections/3/lift/check'])
  })

  it('EARS-1029: it is asked also when another act came between the question and the lifting', async () => {
    const sent = serve(
      boardOfRound(round()),
      GOES_ON,
      { status: 409, text: LIFTS },
      { passes, message: LIFTS },
    )
    lifting()
    fireEvent.click(button('Снимаю возражение'))
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Снять возражение' }))
    await waitFor(() => expect(sent).toHaveLength(4))
    expect(sent.at(-1)).toEqual({
      method: 'POST',
      path: '/objections/3/lift',
      body: { passAccepted: [102] },
    })
  })

  it('EARS-1029: so is a reply that makes it pass, and turning back keeps the words', async () => {
    const answers = { passes, message: REPLIES }
    const sent = serve(boardOfRound(round(objection('no_reply')), { reply: [3] }), answers, answers)
    show(boardOfRound(round(objection('no_reply')), { reply: [3] }))
    fireEvent.click(button('Ответить'))
    const field = within(panel()).getByRole<HTMLTextAreaElement>('textbox')
    fireEvent.change(field, { target: { value: 'Вот счёт' } })
    fireEvent.click(button('Отправить ответ'))
    const first = await screen.findByRole('alertdialog')
    expect(plain(first.textContent)).toContain('пройдёт статья «Платформа».')
    fireEvent.click(within(first).getByRole('button', { name: 'Вернуться' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(field.value).toBe('Вот счёт')
    await waitFor(() => expect(button('Отправить ответ')).toHaveProperty('disabled', false))
    fireEvent.click(button('Отправить ответ'))
    const second = await screen.findByRole('alertdialog')
    fireEvent.click(within(second).getByRole('button', { name: 'Отправить ответ' }))
    await waitFor(() => expect(sent).toHaveLength(3))
    expect(sent.at(-1)!.body).toEqual({ body: 'Вот счёт', passAccepted: [102] })
  })

  it('EARS-1020: an objection reworded after a reply points to that reply', () => {
    const earlier = voteOf(2, 13, 'objection', {
      comment: 'Прежние слова',
      current: false,
      replies: [REPLY],
    })
    show(boardOfRound(round(earlier, objection('no_reply'))))
    expect(says()).toContain(
      'Автор отвечал на прежние слова этого возражения. Ответ ниже, в «Прежних ответах», а на новые слова ответа ещё нет.',
    )
    cleanup()
    show(boardOfRound(round(earlier, objection('no_reply')), { memberId: 5, reply: [3] }))
    expect(says()).toContain('Вы отвечали на прежние слова этого возражения.')
    cleanup()
    show(boardOfRound(left(earlier, objection('no_reply'))))
    expect(says()).toContain('Ответ ниже, в «Прежних ответах», а на новые слова ответа не было.')
    cleanup()
    // Another answer in between: the objection is a new one, and nobody has replied to it.
    const between = voteOf(4, 13, 'yes', { current: false })
    show(boardOfRound(round(earlier, between, { ...objection('no_reply'), id: 5 })))
    expect(says()).not.toContain('Автор отвечал на прежние слова')
  })

  it('EARS-1020: whoever reads their own words is addressed, everyone else is named', () => {
    show(boardOfRound(round(again()), { memberId: 13, lift: [3] }))
    expect(says()).toContain('Вы возражаете')
    expect(says()).toContain('Игорь Набросков, ответ автора')
    expect(says()).not.toContain('Вера Тестова возражает')
    cleanup()
    show(boardOfRound(round(again()), { memberId: 5, reply: [3] }))
    expect(says()).toContain('Вера Тестова возражает')
    expect(says()).toContain('Ваш ответ')
    expect(says()).not.toContain('Игорь Набросков')
  })

  it('EARS-1027: each objection to one article tells its own state, not that of the article', () => {
    const other = voteOf(8, 12, 'objection', {
      comment: 'Дорого',
      objection: waiting('answered', NEXT.answered),
      replies: [REPLY],
    })
    show(boardOfRound(round(objection('no_reply'), other)))
    const [first, second] = within(panel()).getAllByRole('heading', { level: 3 })
    expect(plain(first!.parentElement!.textContent)).toBe('ПлатформаЖдёт ответа автора')
    expect(plain(second!.parentElement!.textContent)).toBe('ПлатформаРешает большинство')
  })

  it('EARS-1027: once the article is closed its objections say how they ended', () => {
    const ended = (status: 'accepted' | 'not_accepted', vote: VoteWire) => {
      cleanup()
      const item = closed(itemOf(2, 'Платформа', '20000000', { votes: [vote] }), status)
      show(boardOfRound(roundOf([item], { open: false, state: 'accepted' })))
      return says()
    }
    const answered = objection('answered', { replies: [REPLY] })
    expect(ended('accepted', answered)).toContain('ПлатформаРешило большинство')
    expect(ended('not_accepted', answered)).toContain('ПлатформаАвтор ответил')
    expect(ended('not_accepted', again())).not.toContain('может подумать')
  })

  it('EARS-1031: a reply that never came is told, and waits for nobody', () => {
    show(boardOfRound(left(objection('no_reply'))))
    expect(says()).toContain('ПлатформаОсталось без ответа')
    // What is closed waits for nobody.
    expect(says()).not.toContain('Ждёт ответа автора')
  })

  it('a refusal of a button stands under its objection', async () => {
    serve(boardOfRound(round(objection('no_reply')), { lift: [3] }), GOES_ON, {
      status: 422,
      text: 'Статья уже прошла.',
    })
    show(boardOfRound(round(objection('no_reply')), { lift: [3] }))
    fireEvent.click(button('Снимаю возражение'))
    expect(await within(panel()).findByText('Статья уже прошла.')).toBeTruthy()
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

describe('whose turn it is (EARS-1027)', () => {
  const page = () => plain(document.body.textContent)
  const replied = () => round(objection('replied', { replies: [REPLY] }))

  it('EARS-1027: the screen names what is awaited and from whom', () => {
    show(boardOfRound(round(objection('no_reply'))))
    expect(page()).toContain('Ждём ответа автора1 статьяПлатформа')
    expect(page()).not.toContain('Возразившие думают')
    cleanup()
    // Answered already: the author owes nothing and may still add to it.
    show(boardOfRound(replied(), { memberId: 5, reply: [3] }))
    expect(page()).toContain('Возразившие думают1 статьяПлатформа')
    expect(page()).not.toContain('Ждём ответа автора')
    expect(page()).not.toContain('От вас ждут')
    expect(screen.getAllByRole('button', { name: 'Дополнить ответ' })).toHaveLength(1)
    cleanup()
    // Once the time is over nobody is awaited: the majority decides.
    show(boardOfRound(round(objection('answered', { replies: [REPLY] })), { lift: [3] }))
    expect(page()).not.toContain('Возразившие думают')
    expect(page()).not.toContain('Автор ответил на ваше возражение')
    expect(says()).toContain('Решает большинство')
    expect(says()).toContain('Время подумать над ответом закончилось')
    expect(button('Снимаю возражение')).toBeTruthy()
  })

  it('EARS-1027: two objections to one article may wait for both sides at once', () => {
    const other = voteOf(8, 12, 'objection', {
      comment: 'Дорого',
      objection: waiting('replied'),
      replies: [REPLY],
    })
    show(boardOfRound(round(objection('no_reply'), other)))
    expect(page()).toContain('Ждём ответа автора1 статьяПлатформа')
    expect(page()).toContain('Возразившие думают1 статьяПлатформа')
  })

  it('EARS-1027: the objector is told of the reply, until when to think and what follows', async () => {
    show(boardOfRound(replied(), { memberId: 13, lift: [3] }))
    expect(page()).toContain('Автор ответил на ваше возражение: «Платформа»')
    expect(page()).toContain('Время подумать — до 18:00 5 января, после этого')
    expect(page()).toContain('решать будет большинство')
    fireEvent.click(screen.getByRole('button', { name: 'Прочитать ответ' }))
    await waitFor(() => expect(document.activeElement?.id).toBe('objection-3'))
    expect(button('Снимаю возражение')).toBeTruthy()
  })
})

describe('while the vote still runs (EARS-1027)', () => {
  // The author of the budget, who is on the list of voters too.
  const YES = { ...voteOf(1, 11, 'yes'), memberId: 5 }
  const running = (...own: VoteWire[]) =>
    roundOf([
      itemOf(1, 'Контент', '42000000', { state: 'majority', votes: own }),
      itemOf(2, 'Платформа', '20000000', {
        state: 'no_majority',
        votes: [...own, objection('no_reply')],
      }),
    ])
  const AUTHOR = { memberId: 5, reply: [3] }
  const variantOf = (name: string) =>
    screen.getByRole('button', { name }).getAttribute('data-variant')

  it('EARS-1027: the author who owes a reply has the line and the way to it in the top panel', async () => {
    show(boardOfRound(running(), { ...AUTHOR, noVote: 'Вас нет в списке голосующих.' }))
    const top = plain(screen.getByRole('region', { name: 'Что согласовано сейчас' }).textContent)
    expect(top).toContain('От вас ждут ответа на возражение: «Платформа»')
    expect(top).toContain('Пока возражение без ответа, статья не пройдёт')
    expect(top).toContain('Вас нет в списке голосующих.')
    expect(variantOf('Ответить на возражение')).toBe('default')
    fireEvent.click(screen.getByRole('button', { name: 'Ответить на возражение' }))
    const field = await within(panel()).findByRole('textbox')
    await waitFor(() => expect(document.activeElement).toBe(field))
  })

  it('EARS-1019: it does not outweigh the vote the author has not given yet', () => {
    show(boardOfRound(running(), { ...AUTHOR, vote: true }))
    expect(variantOf('Согласен со всем бюджетом')).toBe('default')
    expect(variantOf('Ответить на возражение')).toBe('outline')
    const own = screen.getByRole('heading', { name: 'Ваш голос по всему бюджету' })
    const turn = screen.getByRole('heading', { name: /От вас ждут ответа/ })
    expect(own.compareDocumentPosition(turn)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    cleanup()
    show(boardOfRound(running(YES), { ...AUTHOR, vote: true }))
    expect(variantOf('Согласен со всем бюджетом')).toBe('outline')
    expect(variantOf('Ответить на возражение')).toBe('default')
  })

  it('nobody else sees that line', () => {
    show(boardOfRound(running(), { memberId: 13, lift: [3], vote: true }))
    expect(plain(document.body.textContent)).not.toContain('От вас ждут ответа')
  })
})

describe('the article a page opens at (EARS-1014)', () => {
  const trouble = itemOf(1, 'Контент', '42000000', {
    state: 'objection',
    votes: [voteOf(8, 12, 'objection', { comment: 'Дорого', objection: waiting('replied') })],
  })
  const about = (vote: VoteWire) =>
    roundOf([trouble, itemOf(2, 'Платформа', '20000000', { state: 'replied', votes: [vote] })])
  const selected = () =>
    [...document.querySelectorAll('[data-segment][aria-pressed=true]')].map((one) =>
      one.getAttribute('data-segment'),
    )

  it.each<[string, () => VoteWire, object]>([
    ['the author who owes a reply', () => objection('no_reply'), { memberId: 5, reply: [3, 8] }],
    [
      'the objector who may react',
      () => objection('replied', { replies: [REPLY] }),
      { memberId: 13, lift: [3] },
    ],
    ['the objector after a further reply', again, { memberId: 13, lift: [3] }],
  ])('EARS-1027: %s sees the one it is about', (_, vote, rights) => {
    show(boardOfRound(about(vote()), rights))
    expect(selected()).toEqual(['2'])
  })

  it('EARS-1014: anybody else sees the first trouble, as before', () => {
    show(boardOfRound(about(again()), { memberId: 11, vote: true }))
    expect(selected()).toEqual(['1'])
    cleanup()
    // The time to reconsider is over: nothing is asked of the objector any more.
    show(boardOfRound(about(objection('answered')), { memberId: 13, lift: [3] }))
    expect(selected()).toEqual(['1'])
  })
})
