import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { boardOfRound, closed, itemOf, roundOf, voteOf, waiting } from '../helpers/budget-round'
import { browserParts, GOES_ON, plain, serve, show } from '../helpers/budget-screen'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }))

/**
 * The table of a vote and of its result — spec 746 EARS-1012, 1014, 1018, 1020, 1025
 * (issues #769 and #788). Every name and amount is invented.
 */
const OBJECTION = voteOf(3, 13, 'objection', {
  comment: 'Уже оплачено',
  objection: waiting('no_reply'),
})
const CONTENT = itemOf(1, 'Контент', '42000000', {
  state: 'majority',
  yes: 2,
  reason: 'Возражений нет.',
  note: 'Шесть выпусков',
  votes: [
    voteOf(1, 11, 'yes'),
    voteOf(2, 12, 'yes_with_wish', { comment: 'Снимать короче' }),
    voteOf(9, 13, 'yes', { current: false }),
  ],
})
const PLATFORM = itemOf(2, 'Платформа', '20000000', {
  state: 'objection',
  yes: 1,
  objections: 1,
  reason: 'Автор может ответить до 15 января.',
  votes: [voteOf(4, 12, 'abstention'), OBJECTION],
})
const VOTING = roundOf([CONTENT, PLATFORM])
const VOTER = { memberId: 11, vote: true }

const text = () => plain(document.body.textContent)
const row = (name: string) =>
  screen
    .getAllByRole('row')
    .find((one) => within(one).queryByRole('button', { name: new RegExp(`^${name}$`) }) !== null)!
const own = (name: string) => screen.getByRole('group', { name: `Ваш ответ: ${name}` })
const answer = (article: string, name: string) => within(own(article)).getByRole('button', { name })
const pressed = (article: string) =>
  within(own(article))
    .getAllByRole('button')
    .filter((one) => one.ariaPressed === 'true')
    .map((one) => one.ariaLabel ?? one.textContent)

beforeAll(browserParts)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('what the table says about an article', () => {
  it('EARS-1020: the answers are named, and silence is one of them', () => {
    show(boardOfRound(VOTING))
    const said = within(within(row('Контент')).getByRole('list', { name: 'Кто как ответил' }))
      .getAllByRole('listitem')
      .map((one) => one.title)
    expect(said).toEqual([
      'Анна Примерова: согласен',
      'Борис Образцов: согласен, есть пожелание',
      'Вера Тестова: нет ответа',
    ])
    expect(plain(row('Платформа').textContent)).toContain('Вера Тестова: возражает')
  })

  it('EARS-1025: the count stands with the votes that are needed, the state with its reason', () => {
    show(boardOfRound(VOTING))
    const platform = plain(row('Платформа').textContent)
    expect(platform).toContain('1 из 3 за, нужно 2')
    expect(platform).toContain('Есть возражениеАвтор может ответить до 15 января.')
    expect(platform).toMatch(/200 000 ₽ ?32,3 %/)
    expect(plain(row('Контент').textContent)).toContain('Шесть выпусков')
  })

  it('a term of its own and a new amount are told only where there are any', () => {
    show(boardOfRound(VOTING))
    expect(text()).not.toContain('Срок этой статьи')
    expect(text()).not.toContain('Новая сумма')
    cleanup()
    const changed = {
      ...PLATFORM,
      putAt: '2027-01-04T09:00:00.000Z',
      changeReason: 'Нашли дешевле',
      changedBy: 'Игорь Набросков',
      termEndsAt: '2027-01-15T21:00:00.000Z',
    }
    show(boardOfRound(roundOf([CONTENT, changed])))
    // The reason of the server names a term that still runs: it is not told twice.
    expect(plain(row('Платформа').textContent)).not.toContain('Срок этой статьи')
    expect(plain(row('Платформа').textContent)).toContain(
      'Новая сумма с 4 января, Игорь Набросков. Причина: Нашли дешевле',
    )
    expect(plain(row('Контент').textContent)).not.toMatch(/Срок этой статьи|Новая сумма/)
    cleanup()
    const later = { asOf: '2027-01-16T09:00:00.000Z' }
    show(boardOfRound(roundOf([CONTENT, changed]), {}, later))
    expect(plain(row('Платформа').textContent)).toContain('Срок этой статьи был до 15 января.')
  })

  it('EARS-1012: money already spent and promised stands under the name, with its warning', () => {
    const board = boardOfRound(VOTING)
    board.spending.articles = [
      {
        categoryId: 2,
        articleName: 'Платформа',
        spent: { status: 'known', amount: '15000000' },
        promised: { status: 'known', amount: '8000000' },
      },
    ]
    show(board)
    expect(plain(row('Платформа').textContent)).toContain(
      'потрачено 150 000 ₽обещано 80 000 ₽Не хватает 30 000 ₽',
    )
    expect(plain(row('Контент').textContent)).not.toContain('потрачено')
  })

  it('EARS-1014: a name selects the article in every view', () => {
    const { container } = show(boardOfRound(VOTING))
    fireEvent.click(within(row('Контент')).getByRole('button', { name: 'Контент' }))
    expect(container.querySelector('[data-segment="1"]')!.ariaPressed).toBe('true')
    expect(container.querySelector('[data-cell="1"]')!.ariaPressed).toBe('true')
  })

  it('a result tells the project amount, the amount in force, the reason and both totals', () => {
    const done = roundOf(
      [
        closed(CONTENT, 'accepted', { reason: '2 из 3 за, возражений нет.' }),
        closed(PLATFORM, 'not_accepted', { reason: 'Голосование отменено раньше.' }),
      ],
      { state: 'partly_accepted', open: false },
    )
    show(boardOfRound(done, { memberId: 11 }))
    expect(plain(row('Контент').textContent)).toContain('Согласована2 из 3 за, возражений нет.')
    const platform = plain(row('Платформа').textContent)
    expect(platform).toMatch(/200 000 ₽.*0 ₽/)
    expect(platform).toContain('Не согласованаГолосование отменено раньше.')
    const total = screen.getAllByRole('row').at(-1)!
    expect(plain(total.textContent)).toMatch(/^Итого.*620 000 ₽.*420 000 ₽/)
    expect(screen.queryByRole('group', { name: /Ваш ответ/ })).toBeNull()
  })
})

describe('the own answer to an article (EARS-1018)', () => {
  it('EARS-1029: an article in force shows the answer given to it and takes no other', () => {
    show(boardOfRound(roundOf([closed(CONTENT, 'accepted'), PLATFORM]), VOTER))
    expect(screen.queryByRole('group', { name: 'Ваш ответ: Контент' })).toBeNull()
    expect(plain(row('Контент').textContent)).toMatch(/Согласен$/)
    expect(within(own('Платформа')).getAllByRole('button')).toHaveLength(4)
  })

  it('EARS-1029: a one-click answer to an article that has just passed is refused in view', async () => {
    const after = roundOf([CONTENT, closed(PLATFORM, 'accepted')])
    serve(boardOfRound(after, VOTER), { status: 422, text: 'Статья «Платформа» уже прошла.' })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(answer('Платформа', 'Согласен'))
    expect(await screen.findByText('Статья «Платформа» уже прошла.')).toBeTruthy()
    expect(plain(row('Платформа').textContent)).toMatch(/Вы не ответили$/)
  })

  it('EARS-1018: shows the answer that counts, and there are four to choose from', () => {
    show(boardOfRound(VOTING, VOTER))
    expect(
      within(own('Контент'))
        .getAllByRole('button')
        .map((one) => one.ariaLabel ?? one.textContent),
    ).toEqual(['Согласен', 'Согласен, есть пожелание', 'Возражаю', 'Воздерживаюсь'])
    expect(pressed('Контент')).toEqual(['Согласен'])
    expect(pressed('Платформа')).toEqual([])
  })

  it('EARS-1020: another answer is sent at once and keeps the focus', async () => {
    const after = {
      ...PLATFORM,
      votes: [...PLATFORM.votes, voteOf(5, 11, 'abstention')],
    }
    const sent = serve(boardOfRound(roundOf([CONTENT, after]), VOTER), GOES_ON)
    show(boardOfRound(VOTING, VOTER))
    const abstain = answer('Платформа', 'Воздерживаюсь')
    abstain.focus()
    fireEvent.click(abstain)
    await waitFor(() => expect(pressed('Платформа')).toEqual(['Воздерживаюсь']))
    expect(sent.map(({ body }) => body)).toEqual([
      { answers: [{ lineId: 102, answer: 'abstention' }] },
      { answers: [{ lineId: 102, answer: 'abstention' }] },
    ])
    expect(document.activeElement).toBe(abstain)
    await waitFor(() => expect(text()).toContain('Ответ записан: Платформа, воздерживаюсь'))
  })

  it('EARS-1018: an objection asks for its reason, and the vote may end under the refusal', async () => {
    // Meanwhile the vote was cancelled: the answer column stays while there is something typed in it.
    const over = roundOf([closed(CONTENT, 'accepted'), closed(PLATFORM, 'not_accepted')], {
      state: 'partly_accepted',
      open: false,
    })
    const sent = serve(boardOfRound(over, { memberId: 11 }), {
      status: 422,
      text: 'Голосование отменено.',
    })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(answer('Платформа', 'Возражаю'))
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Почему вы против? Статья «Платформа»',
    })
    expect(document.activeElement).toBe(field)
    fireEvent.click(screen.getByRole('button', { name: 'Возразить' }))
    await screen.findByText('Напишите причину.')
    expect(sent).toEqual([])
    fireEvent.change(field, { target: { value: 'Нет расчёта' } })
    fireEvent.click(screen.getByRole('button', { name: 'Возразить' }))
    await screen.findByText('Голосование отменено.')
    expect(text()).toContain('Вступило в силу')
    expect(field.isConnected).toBe(true)
    expect(field.value).toBe('Нет расчёта')
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByRole('group', { name: /Ваш ответ/ })).toBeNull()
    expect(document.activeElement?.textContent).toBe('Платформа')
  })

  it('EARS-1018: a wish goes with a yes; a closed form keeps what was typed', async () => {
    const sent = serve(boardOfRound(VOTING, VOTER), GOES_ON)
    show(boardOfRound(VOTING, VOTER))
    const wish = answer('Платформа', 'Согласен, есть пожелание')
    fireEvent.click(wish)
    const field = () => screen.getByRole('textbox', { name: 'Пожелание к статье «Платформа»' })
    fireEvent.change(field(), { target: { value: 'Сверить тариф' } })
    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(document.activeElement).toBe(wish)
    fireEvent.click(wish)
    expect((field() as HTMLTextAreaElement).value).toBe('Сверить тариф')
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]!.body).toEqual({
      answers: [{ lineId: 102, answer: 'yes_with_wish', comment: 'Сверить тариф' }],
    })
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
    expect(document.activeElement).toBe(wish)
  })

  it.each([
    ['Возражаю', 'Возразить'],
    ['Согласен, есть пожелание', 'Отправить'],
  ])(
    'EARS-1018: «%s» with its form open is marked as chosen and not yet recorded',
    (name, submit) => {
      show(boardOfRound(VOTING, VOTER))
      const chosen = answer('Платформа', name)
      expect(chosen.getAttribute('aria-describedby')).toBeNull()
      fireEvent.click(chosen)
      // It is not an answer yet: no pressed one, a mark of its own, and the words for both.
      expect(pressed('Платформа')).toEqual([])
      expect(chosen.dataset.choosing).toBe('true')
      expect(chosen.querySelector('svg')).not.toBeNull()
      const said = `Ответ ещё не записан. Он запишется, когда вы нажмёте «${submit}».`
      const described = (element: HTMLElement) =>
        (element.getAttribute('aria-describedby') ?? '')
          .split(' ')
          .map((id) => plain(document.getElementById(id)?.textContent))
          .join('')
      expect(described(chosen)).toBe(said)
      expect(described(screen.getByRole('textbox'))).toBe(said)
      expect(answer('Платформа', 'Воздерживаюсь').dataset.choosing).toBeUndefined()
      fireEvent.click(screen.getByRole('button', { name: 'Отмена' }))
      expect(chosen.dataset.choosing).toBeUndefined()
    },
  )

  it('EARS-1020: with the form of another answer open the recorded one keeps its mark', () => {
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(answer('Контент', 'Возражаю'))
    expect(pressed('Контент')).toEqual(['Согласен'])
    expect(plain(own('Контент').parentElement!.textContent)).toContain(
      'Новый ответ ещё не записан. Он заменит прежний, когда вы нажмёте «Возразить».',
    )
  })

  it('the refusal of a one-click answer stands in its row', async () => {
    serve(boardOfRound(VOTING, VOTER), { status: 422, text: 'Статья в архиве.' })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(answer('Платформа', 'Согласен'))
    expect(await within(row('Платформа')).findByText('Статья в архиве.')).toBeTruthy()
    expect(plain(row('Контент').textContent)).not.toContain('Статья в архиве.')
  })

  it('EARS-1018: a one-click answer refused because the vote is over is told though its column is gone', async () => {
    const over = roundOf([closed(CONTENT, 'not_accepted'), closed(PLATFORM, 'not_accepted')], {
      state: 'withdrawn',
      open: false,
      withdrawnAt: '2027-01-04T09:00:00.000Z',
    })
    serve(boardOfRound(over, { memberId: 11 }), { status: 422, text: 'Голосование уже отменено.' })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(answer('Платформа', 'Согласен'))
    expect(await screen.findByText('Голосование уже отменено.')).toBeTruthy()
    expect(screen.queryByRole('group', { name: /Ваш ответ/ })).toBeNull()
  })

  it('EARS-1027: a lifted objection is no pressed answer, and the row says what it counts as', () => {
    const lifted = voteOf(6, 11, 'objection', {
      comment: 'Дорого',
      lifting: { id: 1, liftedAt: '2027-01-03T08:00:00.000Z' },
    })
    show(boardOfRound(roundOf([{ ...PLATFORM, votes: [lifted] }]), VOTER))
    expect(pressed('Платформа')).toEqual([])
    expect(plain(own('Платформа').parentElement!.textContent)).toContain('Возражение снято')
    expect(plain(row('Платформа').textContent)).toContain('Анна Примерова: возражение снято')
  })
})
