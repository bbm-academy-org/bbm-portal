import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BudgetBoardBody } from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'

import { boardOfRound, itemOf, roundOf, SETTINGS, voteOf } from '../helpers/budget-round'
import { browserParts, GOES_ON, plain, serve, show } from '../helpers/budget-screen'

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

/**
 * The screen of a vote and of its result — spec 746 §B, §C (issue #769): the money, the voter's
 * word on the whole budget, the acts of the author. Every name and amount is invented.
 */
const CONTENT = itemOf(1, 'Контент', '42000000', { state: 'majority', yes: 2 })
const PLATFORM = itemOf(2, 'Платформа', '20000000', { state: 'objection', yes: 2, objections: 1 })
const RESERVE = itemOf(null, 'Резерв', '4000000')
const ITEMS = [CONTENT, PLATFORM, RESERVE]
const VOTING = roundOf(ITEMS)
const VOTER = { memberId: 11, vote: true }

const button = (name: string) => screen.getByRole('button', { name })
const noButton = (name: string) => expect(screen.queryByRole('button', { name })).toBeNull()
const text = () => plain(document.body.textContent)
const toastSays = (words: string) => waitFor(() => expect(text()).toContain(words))

beforeAll(browserParts)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the money of a vote', () => {
  it('EARS-1014: the ribbon says the state of each article in a word, and the sums of each state', () => {
    const { container } = show(boardOfRound(VOTING, VOTER))
    const said = [...container.querySelectorAll('[data-segment]')].map((one) =>
      plain(one.getAttribute('aria-label')),
    )
    expect(said).toEqual([
      'Контент: 420 000 ₽, Большинство есть',
      'Платформа: 200 000 ₽, Есть возражение',
      'Резерв: 40 000 ₽, Нет большинства',
      'Не распределено: 0 ₽, 0 %',
    ])
    expect(plain(screen.getByRole('list', { name: 'Суммы по состояниям' }).textContent)).toBe(
      'Большинство есть 420 000 ₽Есть возражение 200 000 ₽Не хватает голосов 40 000 ₽',
    )
  })

  it('says until when, how much is answered and how many votes an article needs', () => {
    const answered = { ...CONTENT, votes: [voteOf(1, 11, 'yes')] }
    show(boardOfRound(roundOf([answered, PLATFORM, RESERVE]), VOTER))
    expect(text()).toMatch(/Бюджет на согласовании660 000 ?₽Статей: 3/)
    expect(text()).toContain('Голосование до12 январяОсталось 7 дней')
    expect(text()).toContain('Вы ответили1 из 3')
    expect(text()).toContain('Чтобы статья прошла2 из 3')
  })

  it('a result shows what is in force and what is not', () => {
    const done = roundOf(
      [
        { ...CONTENT, accepted: true, open: false },
        { ...PLATFORM, accepted: false, open: false },
        { ...RESERVE, accepted: true, open: false },
      ],
      { stage: 'finished' },
    )
    show(boardOfRound(done, { memberId: 11 }))
    expect(text()).toMatch(/Вступило в силу460 000 ?₽Это лимит бюджета/)
    expect(text()).toMatch(/Не согласовано200 000 ?₽/)
    expect(text()).toContain('Статей согласовано2 из 3')
    expect(text()).toContain('решения о повторном раунде')
    noButton('Согласен со всем бюджетом')
  })

  it('EARS-1035: once it is over the refused sum is the same everywhere, and it is undistributed', () => {
    const done = roundOf(
      [
        { ...CONTENT, accepted: true, open: false },
        { ...PLATFORM, accepted: false, open: false },
      ],
      { stage: 'finished' },
    )
    const board = boardOfRound(done)
    show({ ...board, money: { ...board.money!, notAgreed: '0', undistributed: '20000000' } })
    expect(text()).toMatch(/Не согласовано200 000 ?₽Вне бюджета, согласование закончено/)
    expect(text()).toMatch(/Не распределено200 000 ?₽Сюда вернулись несогласованные суммы/)
    expect(text()).not.toContain('Решать больше нечего')
    expect(text()).not.toContain('решения о повторном раунде')
    const sums = screen.getByRole('list', { name: 'Суммы по состояниям' })
    expect(plain(sums.textContent)).toMatch(/Не согласовано 200 000 ?₽/)
  })

  it('EARS-1021: a withdrawn round keeps its votes in view and says what cannot be done yet', () => {
    const gone = roundOf([{ ...CONTENT, open: false, votes: [voteOf(1, 12, 'yes')] }], {
      stage: 'withdrawn',
    })
    show(boardOfRound(gone, { memberId: 11 }))
    expect(text()).toContain('Голосование отозвано')
    expect(text()).toContain('Ни одна статья не вступила в силу')
    expect(text()).toContain('Открыть по этому бюджету новое голосование пока нельзя')
    expect(text()).not.toContain('на этом экране')
    expect(text()).toContain('Борис Образцов: согласен')
  })
})

describe('one answer to the whole budget (EARS-1019)', () => {
  it('EARS-1019: «Согласен со всем бюджетом» is one act, checked first and then sent', async () => {
    const after = { ...CONTENT, votes: [voteOf(1, 11, 'yes')] }
    const sent = serve(boardOfRound(roundOf([after, PLATFORM, RESERVE]), VOTER), GOES_ON)
    show(boardOfRound(VOTING, VOTER))
    const agree = button('Согласен со всем бюджетом')
    agree.focus()
    fireEvent.click(agree)
    await toastSays('Вы согласились со всем бюджетом')
    expect(sent).toEqual([
      { method: 'POST', path: '/rounds/21/votes/check', body: { whole: { answer: 'yes' } } },
      { method: 'POST', path: '/rounds/21/votes', body: { whole: { answer: 'yes' } } },
    ])
    expect(text()).toContain('Вы ответили1 из 3')
    expect(document.activeElement).toBe(agree)
  })

  it('EARS-1019: earlier answers it would replace are named, and turning back sends nothing', async () => {
    const replaces = [{ lineId: 102, articleName: 'Платформа', answer: 'objection' }]
    const sent = serve(boardOfRound(VOTING, VOTER), { ...GOES_ON, replaces })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен со всем бюджетом'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('Платформа: сейчас «Возражаю»')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Вернуться' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(sent).toHaveLength(1)
  })

  it('EARS-1029: the voter confirms an answer that ends the round, in the words of the server', async () => {
    const message = 'С вашим ответом голосование закончится (EARS-1029).'
    const sent = serve(boardOfRound(roundOf(ITEMS, { stage: 'finished' })), {
      endsRound: true,
      message,
      replaces: [],
    })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен со всем бюджетом'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('С вашим ответом голосование закончится.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ответить и закончить' }))
    await toastSays('Голосование закончилось')
    expect(sent[1]!.body).toEqual({ whole: { answer: 'yes' }, endingAccepted: true })
  })

  it('EARS-1029: an answer that came in between asks the same question, then is sent again', async () => {
    const sent = serve(
      boardOfRound(roundOf(ITEMS, { stage: 'finished' })),
      GOES_ON,
      { status: 409, text: 'Пока вы отвечали, ответил ещё один участник (EARS-1029).' },
      {},
    )
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен со всем бюджетом'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('Пока вы отвечали, ответил ещё один участник.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ответить и закончить' }))
    await waitFor(() => expect(sent).toHaveLength(3))
    expect(sent[1]!.body).not.toHaveProperty('endingAccepted')
    expect(sent[2]!.body).toHaveProperty('endingAccepted', true)
  })

  it('EARS-1018: an objection to the whole needs a reason, and a refusal keeps it', async () => {
    const sent = serve(boardOfRound(VOTING, VOTER), { status: 422, text: 'Срок прошёл.' })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Возражаю против бюджета целиком'))
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Почему вы против всего бюджета?',
    })
    fireEvent.click(button('Возразить'))
    await screen.findByText('Напишите причину.')
    expect(sent).toEqual([])
    fireEvent.change(field, { target: { value: 'Нет расчёта' } })
    fireEvent.click(button('Возразить'))
    expect((await screen.findByText('Срок прошёл.')).closest('[role=alert]')).not.toBeNull()
    expect(sent[0]!.body).toEqual({ whole: { answer: 'objection', comment: 'Нет расчёта' } })
    expect(field.value).toBe('Нет расчёта')
  })

  it('EARS-1019: agreeing with exceptions sends a yes to all and the named answers', async () => {
    const sent = serve(boardOfRound(VOTING, VOTER), GOES_ON)
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен, кроме…'))
    const sheet = await screen.findByRole('dialog')
    const submit = within(sheet).getByRole('button', { name: 'Отправить ответы' })
    fireEvent.click(submit)
    await within(sheet).findByText(/Выберите другой ответ хотя бы для одной статьи/)
    const select = within(sheet).getByRole('combobox', { name: /Платформа/ })
    fireEvent.keyDown(select, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'Возражаю' }))
    fireEvent.click(submit)
    await within(sheet).findByText('Напишите причину.')
    expect(sent).toEqual([])
    fireEvent.change(
      within(sheet).getByRole('textbox', { name: 'Почему вы против? Статья «Платформа»' }),
      {
        target: { value: 'Уже оплачено' },
      },
    )
    fireEvent.click(submit)
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]!.body).toEqual({
      whole: { answer: 'yes' },
      answers: [{ lineId: 102, answer: 'objection', comment: 'Уже оплачено' }],
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('EARS-1043: whoever has no vote reads why, and has no control', () => {
    show(boardOfRound(VOTING, { memberId: 40, noVote: 'Вас нет в списке голосующих (EARS-1043).' }))
    expect(text()).toContain('Вас нет в списке голосующих.')
    expect(text()).not.toContain('EARS')
    noButton('Согласен со всем бюджетом')
    noButton('Перенести срок')
    noButton('Отозвать')
  })
})

describe('the acts of the author', () => {
  it('EARS-1017: the deadline moves within the days of the server, and its refusal stays', async () => {
    const rights = { moveDeadline: { earliest: '2027-01-13', latest: '2027-01-31' } }
    const sent = serve(boardOfRound(VOTING, {}), { status: 422, text: 'Срок уже прошёл.' })
    show(boardOfRound(VOTING, rights))
    fireEvent.click(button('Перенести срок'))
    const sheet = await screen.findByRole('dialog')
    const field = within(sheet).getByLabelText<HTMLInputElement>('Последний день голосования')
    expect([field.min, field.max, field.value]).toEqual(['2027-01-13', '2027-01-31', '2027-01-13'])
    fireEvent.change(field, { target: { value: '2027-02-05' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Перенести' }))
    await within(sheet).findByText(/Выберите день/)
    fireEvent.change(field, { target: { value: '2027-01-15' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Перенести' }))
    // The right is gone with the new read; the sheet and its refusal are not.
    await within(sheet).findByText('Срок уже прошёл.')
    expect(sent).toEqual([
      { method: 'PUT', path: '/rounds/21/deadline', body: { deadlineOn: '2027-01-15' } },
    ])
    expect(field.value).toBe('2027-01-15')
  })

  it('EARS-1021: withdrawing asks first and says what becomes of the answers', async () => {
    const sent = serve(boardOfRound(roundOf(ITEMS, { stage: 'withdrawn' })))
    show(boardOfRound(VOTING, { withdraw: true }))
    fireEvent.click(button('Отозвать'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('суммы и ответы сохранятся')
    expect(sent).toEqual([])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отозвать' }))
    await toastSays('Голосование отозвано')
    expect(sent).toEqual([{ method: 'POST', path: '/rounds/21/withdraw', body: undefined }])
  })
})

describe('what stands beside the vote', () => {
  it('EARS-1048: the times the proposal keeps are marked where the settings have changed', () => {
    const settings = { ...SETTINGS, replyDays: 5 }
    show(boardOfRound(VOTING, {}, { settings, earlierSettings: ['replyDays'] }))
    const times = screen.getByRole('region', { name: 'Правила этого голосования' })
    expect(plain(times.textContent)).toContain('3 дняпрежнее значение, сейчас 5 дней')
  })

  it.each(['finished', 'withdrawn'] as const)(
    'EARS-1048: they are marked on a %s vote too, with nothing left to decide',
    (stage) => {
      const settings = { ...SETTINGS, replyDays: 5 }
      show(
        boardOfRound(roundOf(ITEMS, { stage }), {}, { settings, earlierSettings: ['replyDays'] }),
      )
      const times = screen.getByRole('region', { name: 'Правила этого голосования' })
      expect(plain(times.textContent)).toContain('3 дняпрежнее значение, сейчас 5 дней')
      expect(plain(times.textContent)).toContain('Это голосование шло по прежним значениям.')
    },
  )

  it('EARS-1017: the days of this very vote come before the settings it keeps', () => {
    const moves = [{ from: '2027-01-08', to: '2027-01-12', movedAt: '', by: null }]
    show(boardOfRound(roundOf(ITEMS, { deadlineMoves: moves })))
    const times = screen.getByRole('region', { name: 'Правила этого голосования' })
    expect(plain(times.textContent)).toMatch(
      /^Правила этого голосованияПервый день голосования1 январяПоследний день голосования12 январябыл 8 января, срок перенесли/,
    )
    expect(plain(times.textContent)).toContain('Срок, который предлагается при открытии7 дней')
  })

  it('EARS-1041: the voters stand with their roles', () => {
    show(boardOfRound(VOTING))
    const voters = screen.getByRole('region', { name: 'Кто голосует: 3' })
    expect(plain(voters.textContent)).toContain('Борис Образцовинвестор')
    expect(plain(voters.textContent)).toContain('«Автор» здесь автор проекта, а не бюджета')
  })

  it('EARS-1041: once it is over the list says who voted, not who votes', () => {
    const voted = { ...CONTENT, votes: [voteOf(1, 11, 'yes'), voteOf(2, 12, 'abstention')] }
    show(boardOfRound(roundOf([voted, PLATFORM], { stage: 'finished' })))
    const voters = screen.getByRole('region', { name: /^Кто голосовал: 2 из 3/ })
    expect(plain(voters.textContent)).toContain('Вера Тестоваавтор, нет ответа')
    expect(plain(voters.textContent)).toContain('Чтобы статья прошла, нужно было 2 из 3')
  })

  it('EARS-1041: votes are closed while objections are answered, so that list says who voted too', () => {
    const voted = { ...CONTENT, votes: [voteOf(1, 11, 'yes'), voteOf(2, 12, 'abstention')] }
    show(boardOfRound(roundOf([voted, PLATFORM], { stage: 'answering' })))
    const voters = screen.getByRole('region', { name: /^Кто голосовал: 2 из 3/ })
    expect(plain(voters.textContent)).toContain('Вера Тестоваавтор, нет ответа')
    expect(plain(voters.textContent)).toContain('Чтобы статья прошла, нужно 2 из 3')
  })

  it('EARS-1031: the history is told from its end, and a result by time names nobody', () => {
    const history: BudgetBoardBody['history'] = [
      {
        kind: 'opened',
        at: '2027-01-01T09:00:00.000Z',
        version: 1,
        person: 'Игорь Набросков',
        title: 'Голосование открыто',
        detail: 'Первый раунд.',
      },
      {
        kind: 'result',
        at: '2027-01-02T09:00:00.000Z',
        version: 1,
        person: null,
        title: 'Итог подведён',
        detail: 'Прошло 2 статьи.',
      },
    ]
    show(boardOfRound(VOTING, {}, { history }))
    const items = within(screen.getByRole('region', { name: 'История' })).getAllByRole('listitem')
    expect(items.map((item) => plain(item.textContent))).toEqual([
      'Итог подведён2 января 2027, 12:00Прошло 2 статьи.',
      'Голосование открыто1 января 2027, 12:00Первый раунд. Игорь Набросков.',
    ])
  })
})

it('after an act the selection and a text typed elsewhere are still there', async () => {
  serve(boardOfRound(VOTING, VOTER), GOES_ON)
  const { container } = show(boardOfRound(VOTING, VOTER))
  const segment = () => container.querySelector('[data-segment="1"]')!
  fireEvent.click(segment())
  fireEvent.click(button('Возражаю против бюджета целиком'))
  fireEvent.change(screen.getByRole('textbox', { name: 'Почему вы против всего бюджета?' }), {
    target: { value: 'Набрано раньше' },
  })
  fireEvent.click(button('Согласен со всем бюджетом'))
  await toastSays('Вы согласились со всем бюджетом')
  await act(async () => {})
  expect(segment().getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByDisplayValue('Набрано раньше')).toBeTruthy()
})
