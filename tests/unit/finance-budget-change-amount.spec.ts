import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BudgetBoardBody } from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import type { ItemWire, RoundWire } from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

import {
  boardOfRound,
  closed,
  itemOf,
  moneyOf,
  roundOf,
  voteOf,
  waiting,
} from '../helpers/budget-round'
import { browserParts, GOES_ON, plain, serve, serveAt, show } from '../helpers/budget-screen'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }))

/**
 * A new amount inside the open vote — spec 746 EARS-1014, 1020, 1022, 1023, scenario 5 (issue
 * #770). Every name and amount is invented.
 */
const CONTENT = itemOf(1, 'Контент', '42000000', { state: 'majority', yes: 2 })
const OBJECTION = voteOf(3, 13, 'objection', {
  comment: 'Дорого',
  objection: waiting('replied'),
  replies: [
    {
      id: 1,
      author: { id: 5, name: 'Игорь Набросков' },
      body: 'Цена рынка',
      repliedAt: '2027-01-03T09:00:00.000Z',
    },
  ],
})
const PLATFORM = itemOf(2, 'Платформа', '20000000', {
  state: 'objection',
  yes: 1,
  objections: 1,
  votes: [voteOf(2, 11, 'yes'), voteOf(9, 12, 'yes', { current: false }), OBJECTION],
})
const FREE = 3_000_000n
const voting = (items: ItemWire[], free = 0n, rest: Partial<RoundWire> = {}) =>
  roundOf(items, { money: moneyOf(items, free), ...rest })
const VOTING = voting([CONTENT, PLATFORM], FREE)
const AUTHOR = { memberId: 5, changeAmount: [101, 102], takeOut: [101, 102] }
const VOTER = { memberId: 11, vote: true }

/** «Платформа» after the author lowered it from 200 000 to 120 000. */
const LOWERED: ItemWire = {
  ...PLATFORM,
  lineId: 202,
  amount: '12000000',
  amountBefore: '20000000',
  version: 2,
  putAt: '2027-01-05T09:00:00.000Z',
  changeReason: 'Нашли дешевле',
  changedBy: 'Игорь Набросков',
  termEndsAt: '2027-01-15T21:00:00.000Z',
  state: 'no_majority',
  yes: 0,
  objections: 0,
  votes: [],
  earlier: [
    {
      lineId: 102,
      version: 1,
      amount: '20000000',
      putAt: PLATFORM.putAt,
      termEndsAt: PLATFORM.termEndsAt!,
      changeReason: null,
      changedBy: null,
      votes: PLATFORM.votes,
    },
  ],
  earlierObjections: [
    {
      voteId: 3,
      memberId: 13,
      name: 'Вера Тестова',
      left: false,
      comment: 'Дорого',
      votedAt: OBJECTION.votedAt,
      replies: OBJECTION.replies,
      amount: '20000000',
    },
  ],
}
const AFTER = voting([CONTENT, LOWERED], FREE + 8_000_000n, { version: 2 })
const NEW_RIGHTS = { ...AUTHOR, changeAmount: [101, 202], takeOut: [101, 202] }
const DONE = boardOfRound(AFTER, NEW_RIGHTS)

type Asked = { lineId: number; amount?: string }
const checked =
  (rest: object = {}) =>
  ({ lineId, amount }: Asked) => ({
    lineId,
    articleName: 'Платформа',
    amount: '20000000',
    undistributed: FREE.toString(),
    free: FREE.toString(),
    most: (20_000_000n + FREE).toString(),
    takesOut: amount === '0',
    term: amount === '0' ? null : { endsOn: '2027-01-15', days: 7 },
    lateTerm: null,
    obstacles: [],
    ...rest,
  })
const CHECK = '/rounds/21/amounts/check'
const ACT = '/rounds/21/amounts'

const text = () => plain(document.body.textContent)
const row = (name: string) =>
  screen
    .getAllByRole('row')
    .find((one) => within(one).queryByRole('button', { name: new RegExp(`^${name}$`) }) !== null)!
const link = (name = 'Платформа') => screen.getByRole('button', { name: `Изменить сумму: ${name}` })
const toastWith = (words: string) =>
  waitFor(() => {
    const said = [...document.querySelectorAll('[data-sonner-toast]')].map((one) =>
      plain(one.textContent),
    )
    expect(said.some((one) => one.includes(words))).toBe(true)
  })

const open = async (name = 'Платформа') => {
  link(name).focus()
  fireEvent.click(link(name))
  const sheet = await screen.findByRole('dialog', { name: 'Изменить сумму' })
  const amount = within(sheet).getByRole<HTMLInputElement>('textbox', { name: 'Новая сумма' })
  const reason = within(sheet).getByRole<HTMLTextAreaElement>('textbox', { name: 'Причина' })
  return {
    sheet,
    amount,
    reason,
    says: () => plain(sheet.textContent),
    type: (typed: string) => {
      fireEvent.change(amount, { target: { value: typed } })
      fireEvent.keyDown(amount, { key: 'Enter' })
    },
    why: (words: string) => fireEvent.change(reason, { target: { value: words } }),
    send: (name = 'Изменить сумму') => fireEvent.click(within(sheet).getByRole('button', { name })),
  }
}
const acts = (sent: { path: string; body: unknown }[]) =>
  sent.filter(({ path }) => path === ACT).map(({ body }) => body)

beforeAll(browserParts)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  // A toast outlives its screen, and the next one would show it again.
  toast.dismiss()
  vi.unstubAllGlobals()
})

describe('who may change an amount (EARS-1022, 1042)', () => {
  it('EARS-1022: the act stands at the open articles the server names, and nowhere else', () => {
    const items = [closed(CONTENT, 'accepted'), PLATFORM]
    show(boardOfRound(voting(items), { ...AUTHOR, changeAmount: [102] }))
    expect(within(row('Платформа')).getByRole('button', { name: /^Изменить сумму/ })).toBeTruthy()
    expect(within(row('Контент')).queryByRole('button', { name: /^Изменить сумму/ })).toBeNull()
  })

  it('EARS-1042: a voter has no such act', () => {
    show(boardOfRound(VOTING, VOTER))
    expect(screen.queryByRole('button', { name: /^Изменить сумму/ })).toBeNull()
  })
})

describe('the sheet of a new amount (EARS-1022)', () => {
  it('EARS-1022: it says the difference, what is left, whose answers stop counting and the new term', async () => {
    const sent = serveAt(() => DONE, { [CHECK]: checked() })
    show(boardOfRound(VOTING, AUTHOR))
    const { says, type } = await open()
    expect(says()).toMatch(/«Платформа», сейчас 200 000 ₽/)
    await waitFor(() => expect(says()).toContain('Новый срок — до 15 января.'))
    // The amount of now is no request for a change, so it is not asked about as one.
    expect(sent).toEqual([{ method: 'POST', path: CHECK, body: { lineId: 102 } }])
    type('120 000')
    expect(says()).toMatch(/Разница[-−]80 000 ₽/)
    expect(says()).toMatch(/Останется в «Не распределено»110 000 ₽/)
    // One answer was replaced by its voter long ago: two count until now.
    expect(says()).toContain('Ответы по этой статье перестанут учитываться: 2.')
    expect(says()).toContain('Голосование начнётся заново только по ней')
    await waitFor(() => expect(sent.at(-1)!.body).toEqual({ lineId: 102, amount: '12000000' }))
  })

  it('EARS-1022: without a reason nothing is sent', async () => {
    const sent = serveAt(() => DONE, { [CHECK]: checked() })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, type, send } = await open()
    type('120 000')
    send()
    await within(sheet).findByText('Напишите, почему меняете сумму.')
    expect(acts(sent)).toEqual([])
  })

  it('EARS-1022: the new amount goes with its reason, and the article is voted on anew', async () => {
    let done = false
    const sent = serveAt(() => (done ? DONE : boardOfRound(VOTING, AUTHOR)), {
      [CHECK]: checked(),
      [ACT]: () => ((done = true), {}),
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { type, why, send } = await open()
    type('120 000')
    why('Нашли дешевле')
    send()
    await toastWith('Новая сумма статьи «Платформа»: 120 000 ₽. По ней голосуют заново')
    expect(acts(sent)).toEqual([{ lineId: 102, amount: '12000000', reason: 'Нашли дешевле' }])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(plain(row('Платформа').textContent)).toContain('было 200 000 ₽')
    expect(plain(row('Контент').textContent)).toContain('2 из 3 за')
    // The act of the same article is where the person was.
    expect(document.activeElement).toBe(link())
    // Nothing of the change that was made waits in the form for the next one.
    expect((await open()).reason.value).toBe('')
  })

  it('EARS-1022: more than there is stands refused at the field, and is not sent', async () => {
    const obstacle = {
      short: 'Не хватает 20 000 ₽',
      text: 'В «Не распределено» свободно 30 000 ₽, а нужно 50 000 ₽ (EARS-1022).',
    }
    const sent = serveAt(() => DONE, {
      [CHECK]: (body: Asked) =>
        checked(body.amount === '25000000' ? { obstacles: [obstacle] } : {})(body),
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, amount, says, type, why, send } = await open()
    type('250 000')
    expect(says()).toMatch(/Не хватает20 000 ₽/)
    const refusal = await within(sheet).findByText(
      'В «Не распределено» свободно 30 000 ₽, а нужно 50 000 ₽.',
    )
    const about = amount.getAttribute('aria-describedby')!.split(' ')
    expect(about.map((id) => document.getElementById(id))).toContain(refusal.parentElement)
    why('Подорожало')
    send()
    await waitFor(() => expect(document.activeElement).toBe(amount))
    expect(acts(sent)).toEqual([])
  })

  it('EARS-1022: the money is asked about again on sending, for another act may have taken it', async () => {
    let taken = false
    const obstacle = { short: 'Мало', text: 'Свободных денег больше нет (EARS-1022).' }
    const sent = serveAt(() => DONE, {
      [CHECK]: (body: Asked) => checked(taken ? { obstacles: [obstacle] } : {})(body),
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, type, why, send } = await open()
    type('220 000')
    await waitFor(() => expect(sent).toHaveLength(2))
    taken = true
    why('Подорожало')
    send()
    await within(sheet).findByText('Свободных денег больше нет.')
    expect(acts(sent)).toEqual([])
  })

  it('EARS-1022: a text that is no amount is told of and never sent', async () => {
    const sent = serveAt(() => DONE, { [CHECK]: checked() })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, amount, type, why, send } = await open()
    type('сто')
    expect(within(sheet).getByText('Введите сумму числом.')).toBeTruthy()
    expect(amount.getAttribute('aria-invalid')).toBe('true')
    why('Причина')
    send()
    await waitFor(() => expect(document.activeElement).toBe(amount))
    expect(acts(sent)).toEqual([])
  })

  it('EARS-1022: of two answers of the check the one to the amount in the field counts', async () => {
    const waitingFor = new Map<string | undefined, (answer: Response) => void>()
    vi.mocked(fetch).mockImplementation((_, init) => {
      const { amount } = JSON.parse(String(init!.body)) as Asked
      return new Promise((resolve) => waitingFor.set(amount, resolve))
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { says, type } = await open()
    type('250 000')
    await waitFor(() => expect(waitingFor.has('25000000')).toBe(true))
    type('120 000')
    await waitFor(() => expect(waitingFor.has('12000000')).toBe(true))
    const answer = (amount: string, rest: object = {}) =>
      act(async () =>
        waitingFor.get(amount)!(Response.json(checked(rest)({ lineId: 102, amount }))),
      )
    await answer('12000000')
    await answer('25000000', {
      obstacles: [{ short: 'Много', text: 'Слишком много.' }],
      term: { endsOn: '2027-01-20', days: 7 },
    })
    expect(says()).not.toContain('Слишком много.')
    expect(says()).toContain('Новый срок — до 15 января.')
  })

  /** Every request to the address waits until it is let go. */
  const hold = (address: string) => {
    const answer = vi.mocked(fetch).getMockImplementation()!
    let letGo = () => {}
    const gate = new Promise<void>((resolve) => (letGo = resolve))
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).endsWith(address)) await gate
      return answer(url, init)
    })
    return () => act(async () => letGo())
  }

  it('EARS-1022: until the first answer of the check the sheet says that the term is being counted', async () => {
    serveAt(() => DONE, { [CHECK]: checked() })
    const letGo = hold(CHECK)
    show(boardOfRound(VOTING, AUTHOR))
    const { says } = await open()
    expect(says()).toContain('Считаем новый срок…')
    expect(says()).not.toContain('Новый срок — до')
    await letGo()
    await waitFor(() => expect(says()).toContain('Новый срок — до 15 января.'))
    expect(says()).not.toContain('Считаем новый срок…')
  })

  it.each([
    ['a new amount', '120 000', 'Изменить сумму', 'Отправляем…'],
    ['taking the article out', '0', 'Снять статью с голосования', 'Снимаем…'],
  ])(
    'EARS-1022: while %s is on its way the button says so and takes no second click',
    async (_, typed, name, waits) => {
      const sent = serveAt(() => boardOfRound(VOTING, AUTHOR), {
        [CHECK]: checked(),
        [ACT]: () => ({ status: 422, text: 'Сумма не изменена: другой отказ (EARS-1022).' }),
      })
      const letGo = hold(ACT)
      show(boardOfRound(VOTING, AUTHOR))
      const { sheet, type, why, send } = await open()
      type(typed)
      why('Нашли дешевле')
      send(name)
      const waiting = await within(sheet).findByRole<HTMLButtonElement>('button', { name: waits })
      expect(waiting.disabled).toBe(true)
      fireEvent.click(waiting)
      await letGo()
      await within(sheet).findByText('Сумма не изменена: другой отказ.')
      expect(within(sheet).getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(false)
      expect(acts(sent)).toHaveLength(1)
    },
  )

  it('EARS-1022: sending takes the place of a check that was still to come', async () => {
    const sent = serveAt(() => boardOfRound(VOTING, AUTHOR), {
      [CHECK]: checked(),
      [ACT]: () => ({ status: 422, text: 'Сумма не изменена: другой отказ (EARS-1022).' }),
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, type, why, send } = await open()
    await waitFor(() => expect(sent).toHaveLength(1))
    why('Нашли дешевле')
    type('120 000')
    send()
    await within(sheet).findByText('Сумма не изменена: другой отказ.')
    // Longer than an amount rests before it is asked about.
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)))
    expect(sent.map(({ path }) => path)).toEqual([CHECK, CHECK, ACT])
  })

  it('EARS-1022: a slider on its way asks nothing of the server until it rests', async () => {
    const sent = serveAt(() => DONE, { [CHECK]: checked() })
    show(boardOfRound(VOTING, AUTHOR))
    const { type } = await open()
    await waitFor(() => expect(sent).toHaveLength(1))
    for (const typed of ['190 000', '180 000', '170 000', '160 000']) {
      type(typed)
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    }
    await waitFor(() => expect(sent.at(-1)!.body).toEqual({ lineId: 102, amount: '16000000' }))
    expect(sent).toHaveLength(2)
  })

  it('EARS-1022: the amount and the difference follow the thumb, and one asks when it is let go', async () => {
    const sent = serveAt(() => DONE, { [CHECK]: checked() })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, amount, says } = await open()
    await waitFor(() => expect(sent).toHaveLength(1))
    const track = sheet.querySelector<HTMLElement>('[data-slot=slider]')!
    track.getBoundingClientRect = () => ({ left: 0, width: 1_000, top: 0, height: 28 }) as DOMRect
    track.setPointerCapture = () => {}
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(0)
    const before = amount.value
    const at = (clientX: number) => ({ button: 0, clientX, pointerId: 1 })
    fireEvent.pointerDown(track, at(500))
    fireEvent.pointerMove(track, at(0))
    expect(plain(amount.value)).toBe('0')
    expect(says()).toMatch(/Разница[−-]200 000 ₽/)
    // Nothing is decided yet: the sheet does not turn into the one that takes the article out.
    expect(within(sheet).queryByRole('button', { name: 'Снять статью с голосования' })).toBeNull()
    fireEvent.pointerCancel(track, at(0))
    expect(amount.value).toBe(before)
    fireEvent.pointerDown(track, at(500))
    fireEvent.pointerMove(track, at(0))
    fireEvent.pointerUp(track, at(0))
    expect(plain(amount.value)).toBe('0')
    await waitFor(() => expect(sent.at(-1)!.body).toEqual({ lineId: 102, amount: '0' }))
    expect(sent).toHaveLength(2)
    vi.restoreAllMocks()
  })

  it('EARS-1022: a term too near the end of the period warns and refuses nothing', async () => {
    const lateTerm = 'Срок заканчивается слишком близко к последнему дню бюджета (EARS-1023).'
    const sent = serveAt(() => DONE, { [CHECK]: checked({ lateTerm }) })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, type, why, send } = await open()
    const warning = await within(sheet).findByRole('alert')
    expect(plain(warning.textContent)).toContain('слишком близко к последнему дню бюджета.')
    type('120 000')
    why('Нашли дешевле')
    send()
    await waitFor(() => expect(acts(sent)).toHaveLength(1))
  })

  it('EARS-1022: what was chosen and typed outlives a closed sheet', async () => {
    serveAt(() => DONE, { [CHECK]: checked() })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, type, why } = await open()
    type('120 000')
    why('Нашли дешевле')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Отмена' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(link())
    const again = await open()
    expect(plain(again.amount.value)).toBe('120 000')
    expect(again.reason.value).toBe('Нашли дешевле')
  })

  it('no answer at all is told in words, and nothing typed is lost', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('no network'))
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, amount, reason, type, why, send } = await open()
    await within(sheet).findByText(/Портал не ответил/)
    type('120 000')
    why('Нашли дешевле')
    send()
    await waitFor(() =>
      expect(within(sheet).getAllByText(/Портал не ответил/).length).toBeGreaterThan(1),
    )
    expect(plain(amount.value)).toBe('120 000')
    expect(reason.value).toBe('Нашли дешевле')
    // The check alone can be asked again, once there is a network.
    serveAt(() => DONE, { [CHECK]: checked() })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Проверить ещё раз' }))
    await within(sheet).findByText(/Новый срок — до 15 января/)
  })

  it('EARS-1022: a refusal of the act stands in the sheet and keeps what was typed', async () => {
    serveAt(() => boardOfRound(VOTING, AUTHOR), {
      [CHECK]: checked(),
      [ACT]: () => ({ status: 422, text: 'Сумма не изменена: другой отказ (EARS-1022).' }),
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, reason, type, why, send } = await open()
    type('120 000')
    why('Нашли дешевле')
    send()
    await within(sheet).findByText('Сумма не изменена: другой отказ.')
    expect(reason.value).toBe('Нашли дешевле')
  })

  it('EARS-1022: what the check and the act both refuse is said once', async () => {
    const no = () => ({ status: 422, text: 'Сумма не изменена: другой отказ (EARS-1022).' })
    let gone = false
    const sent = serveAt(() => boardOfRound(VOTING, AUTHOR), {
      [CHECK]: (...asked) => (gone ? no() : checked()(...asked)),
      [ACT]: no,
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, type, why, send } = await open()
    type('120 000')
    why('Нашли дешевле')
    await waitFor(() => expect(plain(sheet.textContent)).toContain('Новый срок'))
    gone = true
    send()
    await waitFor(() => expect(acts(sent)).toHaveLength(1))
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(within(sheet).getAllByText('Сумма не изменена: другой отказ.')).toHaveLength(1)
  })

  const cancelled = boardOfRound(
    voting([closed(CONTENT, 'not_accepted'), closed(PLATFORM, 'not_accepted')], FREE, {
      open: false,
      state: 'withdrawn',
      withdrawnAt: '2027-01-05T09:00:00.000Z',
    }),
    { memberId: 5 },
  )

  it('EARS-1022: a refusal stays in the sheet where the vote was cancelled meanwhile', async () => {
    serveAt(() => cancelled, {
      [CHECK]: checked(),
      [ACT]: () => ({ status: 422, text: 'Сумма не изменена: голосование отменено.' }),
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, type, why, send } = await open()
    type('120 000')
    why('Нашли дешевле')
    send()
    await within(sheet).findByText('Сумма не изменена: голосование отменено.')
    expect(sheet.isConnected).toBe(true)
    nothingToSend(sheet)
    // The button that was pressed is gone, so the reader is at the refusal.
    expect(plain(document.activeElement?.textContent)).toBe(
      'Сумма не изменена: голосование отменено.',
    )
  })

  /** The act is gone: no consequence of it is told, and nothing asks to send it again. */
  const nothingToSend = (sheet: HTMLElement) => {
    expect(plain(sheet.textContent)).not.toMatch(
      /перестанут учитываться|Голосование начнётся заново|Новый срок|Останется в|насовсем/,
    )
    expect(
      within(sheet).queryByRole('button', {
        name: /^(Изменить сумму|Снять статью с голосования|Проверить ещё раз)$/,
      }),
    ).toBeNull()
    expect(within(sheet).queryByRole('slider')).toBeNull()
    expect(within(sheet).queryByRole('button', { name: 'Отмена' })).toBeNull()
    // What was entered is still there to be read and copied.
    expect(plain(sheet.textContent)).toContain('Новая сумма, не записана120 000 ₽')
    expect(plain(sheet.textContent)).toContain('ПричинаНашли дешевле')
  }

  it('EARS-1022: a check refused because the vote was cancelled leaves nothing to send either', async () => {
    let gone = false
    const sent = serveAt(() => cancelled, {
      [CHECK]: (asked: Asked) =>
        gone
          ? { status: 422, text: 'Сумма не изменена: голосование отменено (EARS-1021).' }
          : checked()(asked),
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, says, type, why } = await open()
    await waitFor(() => expect(says()).toContain('Новый срок — до 15 января.'))
    why('Нашли дешевле')
    gone = true
    type('120 000')
    await within(sheet).findByText('Сумма не изменена: голосование отменено.')
    await waitFor(() => nothingToSend(sheet))
    expect(within(sheet).getAllByText('Сумма не изменена: голосование отменено.')).toHaveLength(1)
    expect(acts(sent)).toEqual([])
  })

  it('EARS-1022: a check refused because the vote has ended is told where the sheet was', async () => {
    const over = boardOfRound(
      voting([closed(CONTENT, 'accepted'), closed(PLATFORM, 'accepted')], FREE, {
        open: false,
        state: 'accepted',
      }),
    )
    serveAt(() => over, {
      [CHECK]: () => ({ status: 422, text: 'Сумма не изменена: у голосования уже есть итог.' }),
    })
    show(boardOfRound(VOTING, AUTHOR))
    await open()
    await toastWith('Сумма не изменена: у голосования уже есть итог.')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('EARS-1020: a stale amount can be cured, so the sheet still says what the change does', async () => {
    serveAt(() => DONE, {
      [CHECK]: checked(),
      [ACT]: () => ({ status: 409, text: 'Сумма не изменена: теперь это 120 000 ₽ (EARS-1020).' }),
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, says, type, why, send } = await open()
    type('110 000')
    why('Нашли дешевле')
    send()
    await within(sheet).findByText('Сумма не изменена: теперь это 120 000 ₽.')
    expect(says()).toContain('«Платформа», сейчас 120 000 ₽')
    await waitFor(() => expect(says()).toContain('Новый срок — до 15 января.'))
    expect(within(sheet).getByRole('button', { name: 'Изменить сумму' })).toBeTruthy()
  })

  it.each([
    [
      'the vote has ended',
      boardOfRound(
        voting([closed(CONTENT, 'accepted'), closed(PLATFORM, 'accepted')], FREE, {
          open: false,
          state: 'accepted',
        }),
      ),
    ],
    [
      'the budget is a draft again',
      {
        ...cancelled,
        budget: {
          ...cancelled.budget,
          draft: { state: 'draft', version: 'v1', total: '0', undistributed: '0', lines: [] },
        },
      } satisfies BudgetBoardBody,
    ],
    ['another vote is open', boardOfRound({ ...VOTING, id: 22 }, AUTHOR)],
  ])('EARS-1022: a refusal is told also when %s and the sheet is gone with it', async (_, over) => {
    serveAt(() => over, {
      [CHECK]: checked(),
      [ACT]: () => ({ status: 422, text: 'Сумма не изменена: статья уже согласована.' }),
    })
    show(boardOfRound(VOTING, AUTHOR))
    const { type, why, send } = await open()
    type('120 000')
    why('Нашли дешевле')
    send()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await toastWith('Сумма не изменена: статья уже согласована.')
  })
})

describe('zero takes the article out (EARS-1022)', () => {
  const REMOVED: ItemWire = {
    ...closed(LOWERED, 'removed', { closedAt: '2027-01-05T09:00:00.000Z' }),
    amount: '0',
    changeReason: 'Делаем сами',
    termEndsAt: null,
  }

  it('EARS-1022: it is told that this is for good, and needs a reason too', async () => {
    let done = false
    const after = voting([CONTENT, REMOVED], FREE + 20_000_000n, { version: 2 })
    const sent = serveAt(
      () => (done ? boardOfRound(after, { ...AUTHOR, changeAmount: [101] }) : DONE),
      { [CHECK]: checked(), [ACT]: () => ((done = true), {}) },
    )
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, says, type, why, send } = await open()
    type('0')
    expect(says()).toContain('Статья уйдёт из этого голосования насовсем')
    expect(says()).toContain('200 000 ₽, перейдут в «Не распределено»')
    expect(says()).not.toMatch(/Новый срок|последняя открытая/)
    send('Снять статью с голосования')
    await within(sheet).findByText('Напишите, почему меняете сумму.')
    why('Делаем сами')
    send('Снять статью с голосования')
    await toastWith('Статья «Платформа» снята с голосования')
    expect(acts(sent)).toEqual([{ lineId: 102, amount: '0', reason: 'Делаем сами' }])
    const said = plain(row('Платформа').textContent)
    expect(said).toContain('Снята с голосования 5 января, Игорь Набросков. Причина: Делаем сами')
    expect(said).toContain('было 200 000 ₽')
    expect(screen.queryByRole('button', { name: 'Изменить сумму: Платформа' })).toBeNull()
    // Its act is gone with it, so the reader is taken to the top of the board.
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Зимний цикл'))
  })

  describe('only by a press on the button that named it', () => {
    const FOR_GOOD = 'вернуть её сюда будет нельзя'
    const asked = async () => {
      const sent = serveAt(() => DONE, { [CHECK]: checked() })
      show(boardOfRound(VOTING, AUTHOR))
      const parts = await open()
      const button = within(parts.sheet).getByRole('button', { name: 'Изменить сумму' })
      parts.why('Делаем сами')
      parts.amount.focus()
      return {
        ...parts,
        sent,
        button,
        typing: (typed: string) => fireEvent.change(parts.amount, { target: { value: typed } }),
        /** As a browser does it: the press takes the focus out of the field, the click follows. */
        press: async (detail = 1) => {
          fireEvent.pointerDown(button)
          act(() => button.focus())
          fireEvent.pointerUp(button)
          fireEvent.click(button, { detail })
          await act(async () => {})
        },
      }
    }

    it('EARS-1022: a press on «Изменить сумму» with the zero still being typed sends nothing', async () => {
      const { sent, button, says, typing, press } = await asked()
      typing('0')
      expect(says()).not.toContain(FOR_GOOD)
      await press()
      expect(says()).toContain(FOR_GOOD)
      expect(button.textContent).toBe('Снять статью с голосования')
      expect(acts(sent)).toEqual([])
      // The second half of a double click is no answer to what has only just appeared.
      await press(2)
      expect(acts(sent)).toEqual([])
      await press()
      await waitFor(() =>
        expect(acts(sent)).toEqual([{ lineId: 102, amount: '0', reason: 'Делаем сами' }]),
      )
    })

    it('EARS-1022: a press on «Снять статью с голосования» sends no other amount either', async () => {
      const { sent, says, amount, type, typing, press } = await asked()
      type('0')
      amount.focus()
      typing('120 000')
      expect(says()).toContain(FOR_GOOD)
      await press()
      expect(says()).not.toContain(FOR_GOOD)
      expect(acts(sent)).toEqual([])
      await press()
      await waitFor(() => expect(acts(sent)).toMatchObject([{ amount: '12000000' }]))
    })

    /** A click that no pointer and no key began, as assistive tools send it. */
    const clickAlone = async (button: HTMLElement) => {
      fireEvent.click(button, { detail: 0 })
      await act(async () => {})
    }

    it.each<[string, (button: HTMLElement) => void]>([
      [
        'a pointer dragged off it',
        (button) => {
          fireEvent.pointerDown(button)
          fireEvent.pointerLeave(button, { buttons: 1 })
          fireEvent.pointerUp(document.body)
        },
      ],
      [
        'a touch that became a scroll',
        (button) => {
          fireEvent.pointerDown(button)
          fireEvent.pointerCancel(button)
        },
      ],
      ['Tab', (button) => fireEvent.keyDown(button, { key: 'Tab' })],
      [
        'Space held while the focus went on',
        (button) => {
          button.focus()
          fireEvent.keyDown(button, { key: ' ' })
          button.blur()
        },
      ],
    ])(
      'EARS-1022: a press never finished (%s) does not swallow a later click',
      async (_, unfinished) => {
        const { sent, button, says, type } = await asked()
        act(() => unfinished(button))
        type('0')
        await act(async () => {})
        expect(says()).toContain(FOR_GOOD)
        await clickAlone(button)
        await waitFor(() => expect(acts(sent)).toMatchObject([{ amount: '0' }]))
      },
    )

    it('EARS-1022: the stopped half of a double click does not swallow a later click', async () => {
      const { sent, button, typing, press, type } = await asked()
      typing('0')
      await press()
      await press(2)
      expect(acts(sent)).toEqual([])
      type('120 000')
      await act(async () => {})
      await clickAlone(button)
      await waitFor(() => expect(acts(sent)).toMatchObject([{ amount: '12000000' }]))
    })

    it('EARS-1022: a press dragged off «Изменить сумму» and back is still a press on it', async () => {
      const { sent, button, says, typing } = await asked()
      typing('0')
      fireEvent.pointerDown(button)
      act(() => button.focus())
      fireEvent.pointerLeave(button, { buttons: 1 })
      fireEvent.pointerEnter(button, { buttons: 1 })
      fireEvent.pointerUp(button)
      fireEvent.click(button, { detail: 1 })
      await act(async () => {})
      expect(says()).toContain(FOR_GOOD)
      expect(acts(sent)).toEqual([])
    })

    it('EARS-1022: a finger leaves the button before its click, which is still a press on «Изменить сумму»', async () => {
      const { sent, button, says, typing } = await asked()
      typing('0')
      fireEvent.pointerDown(button, { pointerType: 'touch' })
      act(() => button.focus())
      fireEvent.pointerUp(button, { pointerType: 'touch' })
      fireEvent.pointerLeave(button, { pointerType: 'touch' })
      fireEvent.click(button, { detail: 1 })
      await act(async () => {})
      expect(says()).toContain(FOR_GOOD)
      expect(acts(sent)).toEqual([])
    })

    it('EARS-1022: Enter in the field only takes the zero, and the keyboard sends it from the button', async () => {
      const { sent, button, says, type } = await asked()
      type('0')
      await act(async () => {})
      expect(says()).toContain(FOR_GOOD)
      expect(acts(sent)).toEqual([])
      act(() => button.focus())
      fireEvent.keyDown(button, { key: 'Enter' })
      fireEvent.click(button)
      await waitFor(() => expect(acts(sent)).toMatchObject([{ amount: '0' }]))
    })
  })

  it('EARS-1022: the result counts what was taken out apart from what did not pass', () => {
    const accepted = closed(CONTENT, 'accepted')
    const over = { open: false, state: 'accepted' } as const
    show(boardOfRound(voting([accepted, REMOVED], 20_000_000n, over)))
    expect(text()).toContain('Статей согласовано1 из 1Снято автором: 1')
    cleanup()
    const left = closed(itemOf(3, 'Свет', '100'), 'not_accepted')
    show(
      boardOfRound(
        voting([accepted, left, REMOVED], 20_000_000n, { ...over, state: 'partly_accepted' }),
      ),
    )
    expect(text()).toContain('Статей согласовано1 из 2Не прошли: 1, Снято автором: 1')
  })

  it('EARS-1022: the field says that zero takes the article out, until zero is in it', async () => {
    serveAt(() => DONE, { [CHECK]: checked() })
    show(boardOfRound(VOTING, AUTHOR))
    const { sheet, amount, says, type } = await open()
    const hint = within(sheet).getByText('Чтобы снять статью с голосования, поставьте 0.')
    expect(amount.getAttribute('aria-describedby')!.split(' ')).toContain(hint.id)
    type('0')
    expect(says()).not.toContain('поставьте 0')
    expect(says()).toContain('Статья уйдёт из этого голосования насовсем')
  })

  it('EARS-1022: where the article may not be taken out, zero is not offered', async () => {
    serveAt(() => DONE, { [CHECK]: checked() })
    show(boardOfRound(voting([PLATFORM]), { ...AUTHOR, changeAmount: [102], takeOut: [] }))
    const { amount, says } = await open()
    expect(says()).not.toContain('поставьте 0')
    expect(amount.getAttribute('aria-describedby')).toBeNull()
  })

  it('EARS-1022: with something in force the last open article ends the vote, and that is said', async () => {
    serveAt(() => DONE, { [CHECK]: checked() })
    const items = [closed(CONTENT, 'accepted'), PLATFORM]
    show(boardOfRound(voting(items), { ...AUTHOR, changeAmount: [102], takeOut: [102] }))
    const { says, type } = await open()
    type('0')
    expect(says()).toContain('Это последняя открытая статья, поэтому голосование закончится.')
  })

  it('EARS-1022: with nothing in force the last open article is not taken out, and cancelling is offered', async () => {
    const text = 'Снять её нельзя: вместо этого отмените голосование (EARS-1021, EARS-1022).'
    const sent = serveAt(() => DONE, {
      [CHECK]: (body: Asked) =>
        checked(body.amount === '0' ? { obstacles: [{ short: 'Последняя', text }] } : {})(body),
    })
    show(boardOfRound(voting([PLATFORM]), { ...AUTHOR, changeAmount: [102], takeOut: [] }))
    const { sheet, says, type, why, send } = await open()
    type('0')
    await within(sheet).findByText('Снять её нельзя: вместо этого отмените голосование.')
    expect(says()).not.toContain('поэтому голосование закончится')
    why('Не нужна')
    send('Снять статью с голосования')
    await act(async () => {})
    expect(acts(sent)).toEqual([])
  })
})

describe('what the board says of a changed amount (EARS-1020, 1022)', () => {
  it('EARS-1022: the earlier amount, who changed it, when and why, and the earlier objection by name', () => {
    show(boardOfRound(AFTER, VOTER))
    const said = plain(row('Платформа').textContent)
    expect(said).toMatch(/120 000 ₽.*было 200 000 ₽/)
    expect(said).toContain('Новая сумма с 5 января, Игорь Набросков. Причина: Нашли дешевле')
    expect(said).toContain('Против прежней суммы 200 000 ₽: Вера Тестова')
    // The reason of the server names a term that still runs: it is not told twice.
    expect(said).not.toContain('Срок этой статьи')
    // The earlier answers count no more: everybody is asked again.
    expect(said).toContain('0 из 3 за')
    expect(said).toContain('Вера Тестова: нет ответа')
  })

  it('EARS-1022: the earlier objection with its reply is history, and nobody owes it an answer', () => {
    show(boardOfRound(AFTER, { ...AUTHOR, reply: [3] }))
    const panel = screen.getByRole('region', { name: /^Возражения и ответы/ })
    const former = within(panel).getByRole('region', { name: 'Возражения против прежних сумм' })
    expect(plain(former.textContent)).toMatch(
      /Платформа, прежняя сумма 200 000 ₽Вера Тестова.*Дорого.*Цена рынка/,
    )
    expect(within(former).queryByRole('button')).toBeNull()
    expect(text()).not.toContain('Ждём вашего ответа')
    // Every other answer to that amount is one click away.
    fireEvent.click(within(panel).getByRole('button', { name: 'Прежние ответы: 1' }))
    expect(plain(panel.textContent)).toContain('Анна Примерова, согласен, прежняя сумма 200 000 ₽')
  })

  it('EARS-1020: a voter whose answer counts no more is asked again, at the article and at the top', () => {
    show(boardOfRound(AFTER, VOTER))
    expect(plain(row('Платформа').textContent)).toContain(
      'Сумма изменилась, и ваш прежний ответ «Согласен» больше не считается. Ответьте ещё раз.',
    )
    const group = screen.getByRole('group', { name: 'Ваш ответ: Платформа' })
    const pressed = within(group)
      .getAllByRole('button')
      .filter((one) => one.getAttribute('aria-pressed') === 'true')
    expect(pressed).toEqual([])
    expect(text()).toContain('Сумма изменилась, ответьте заново: «Платформа»')
    cleanup()
    // Whoever had not answered has nothing to answer again.
    show(boardOfRound(AFTER, { ...VOTER, memberId: 12 }))
    expect(text()).not.toMatch(/Ответьте ещё раз|ответьте заново/)
  })
})

describe('an answer given to the amount of an old page (EARS-1020)', () => {
  const STALE = {
    status: 409,
    text: 'Ответ не записан: сумму статьи «Платформа» изменили после того, как вы открыли страницу. Теперь это 120 000 ₽ (EARS-1020).',
  }
  const MOVED = boardOfRound(AFTER, VOTER)

  it('EARS-1020: it is refused with the new amount in view, and the next one names that amount', async () => {
    serve(MOVED, STALE)
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Ваш ответ: Платформа' })).getByRole('button', {
        name: 'Воздерживаюсь',
      }),
    )
    expect(await within(row('Платформа')).findByText(/Теперь это 120 000 ₽\.$/)).toBeTruthy()
    expect(plain(row('Платформа').textContent)).toContain('было 200 000 ₽')
    const sent = serve(MOVED, GOES_ON)
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Ваш ответ: Платформа' })).getByRole('button', {
        name: 'Воздерживаюсь',
      }),
    )
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]!.body).toEqual({ answers: [{ lineId: 202, answer: 'abstention' }] })
  })

  it('EARS-1020: a typed reason stays, and is sent to the new amount only on another click', async () => {
    let first = true
    const votes = '/rounds/21/votes'
    const sent = serveAt(() => MOVED, {
      [`${votes}/check`]: () => (first ? ((first = false), STALE) : GOES_ON),
    })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Ваш ответ: Платформа' })).getByRole('button', {
        name: 'Возражаю',
      }),
    )
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Почему вы против/ })
    fireEvent.change(field, { target: { value: 'Нет расчёта' } })
    fireEvent.click(screen.getByRole('button', { name: 'Возразить' }))
    await screen.findByText(/Теперь это 120 000 ₽\.$/)
    await screen.findByText(
      /Пока вы писали, сумма изменилась\. Ответ запишется к новой сумме, 120 000 ₽/,
    )
    expect(field.isConnected).toBe(true)
    expect(field.value).toBe('Нет расчёта')
    expect(sent.filter(({ path }) => path === votes)).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Возразить' }))
    await waitFor(() => expect(sent.at(-1)!.path).toBe(votes))
    expect(sent.at(-1)!.body).toEqual({
      answers: [{ lineId: 202, answer: 'objection', comment: 'Нет расчёта' }],
    })
  })

  it('EARS-1020: the sheet of exceptions keeps its answers and sends them to the new amount', async () => {
    const sent = serve(MOVED, STALE)
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(screen.getByRole('button', { name: 'Согласен, кроме…' }))
    const sheet = await screen.findByRole('dialog')
    fireEvent.keyDown(within(sheet).getByRole('combobox', { name: /Платформа/ }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'Возражаю' }))
    const field = within(sheet).getByRole<HTMLTextAreaElement>('textbox')
    fireEvent.change(field, { target: { value: 'Нет расчёта' } })
    const submit = within(sheet).getByRole('button', { name: 'Отправить ответы' })
    fireEvent.click(submit)
    await within(sheet).findByText(/Теперь это 120 000 ₽\.$/)
    expect(field.isConnected).toBe(true)
    expect(field.value).toBe('Нет расчёта')
    const later = serve(MOVED, GOES_ON)
    fireEvent.click(submit)
    await waitFor(() => expect(later).toHaveLength(2))
    expect(sent).toHaveLength(1)
    expect(later[1]!.body).toEqual({
      whole: { answer: 'yes', version: 2 },
      answers: [{ lineId: 202, answer: 'objection', comment: 'Нет расчёта' }],
    })
  })

  it('EARS-1020: the sheet of exceptions says that an amount changed since its answer was prepared', async () => {
    const CHANGED =
      /сумма изменилась\. Ответ запишется к новой сумме, 120 000 ₽, когда вы нажмёте «Отправить ответы»/
    show(boardOfRound(VOTING, VOTER))
    const exceptions = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Согласен, кроме…' }))
      return screen.findByRole('dialog')
    }
    const choose = async (sheet: HTMLElement, name: string) => {
      const list = within(sheet).getByRole('combobox', { name: /Платформа/ })
      fireEvent.keyDown(list, { key: 'Enter' })
      fireEvent.click(await screen.findByRole('option', { name }))
    }
    const first = await exceptions()
    await choose(first, 'Возражаю')
    fireEvent.change(within(first).getByRole('textbox'), { target: { value: 'Нет расчёта' } })
    expect(plain(first.textContent)).not.toMatch(/сумма изменилась/)
    fireEvent.click(within(first).getByRole('button', { name: 'Отмена' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // Another act of the same person brings the new amount.
    serve(MOVED, GOES_ON)
    fireEvent.click(within(row('Контент')).getByRole('button', { name: /^Воздерж/ }))
    await waitFor(() => expect(plain(row('Платформа').textContent)).toContain('было 200 000 ₽'))

    const sheet = await exceptions()
    expect(within(sheet).getByRole<HTMLTextAreaElement>('textbox').value).toBe('Нет расчёта')
    expect(plain(sheet.textContent).match(/сумма изменилась/g)).toHaveLength(1)
    expect(plain(sheet.textContent)).toMatch(CHANGED)
    const list = within(sheet).getByRole('combobox', { name: /Платформа/ })
    const about = list.getAttribute('aria-describedby')!.split(' ')
    expect(about.map((id) => plain(document.getElementById(id)?.textContent)).join()).toMatch(
      CHANGED,
    )
    // An answer chosen with the new amount in view is an answer to it.
    await choose(sheet, 'Воздерживаюсь')
    expect(plain(sheet.textContent)).not.toMatch(/сумма изменилась/)
  })

  it('EARS-1020: a reply to an objection that left the threads meanwhile is refused in view', async () => {
    serve(boardOfRound(AFTER, NEW_RIGHTS), {
      status: 422,
      text: 'Ответ не записан: сумму статьи изменили.',
    })
    show(boardOfRound(VOTING, { ...AUTHOR, reply: [3] }))
    fireEvent.click(screen.getByRole('button', { name: 'Дополнить ответ' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Ответ на возражение: Платформа' }), {
      target: { value: 'Пересчитал' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }))
    await toastWith('Ответ не записан: сумму статьи изменили.')
  })
})

describe('the money after a change (EARS-1014, 1022, 1035)', () => {
  const segments = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-segment]')].map((one) =>
      plain(one.getAttribute('aria-label')),
    )
  const shown = (board: BudgetBoardBody) => {
    cleanup()
    return segments(show(board).container)
  }

  it('EARS-1014: the ribbon stays the whole total: what the article gave back is undistributed', () => {
    const items = [CONTENT, LOWERED]
    expect(shown(boardOfRound(voting(items, 8_000_000n)))).toEqual([
      'Контент: 420 000 ₽, Большинство есть',
      'Платформа: 120 000 ₽, Нет большинства',
      'Не распределено: 80 000 ₽, 12,9 %',
    ])
  })

  it('EARS-1035: while it runs the total and «Не распределено» do not stand as two equal sums', () => {
    show(boardOfRound(voting([CONTENT, LOWERED], 8_000_000n)))
    expect(text()).toMatch(/На голосовании540 000 ?₽Статей: 2, весь бюджет 620 000 ₽/)
    expect(text()).toMatch(/Не распределено80 000 ?₽/)
    expect(text()).not.toContain('Бюджет на согласовании620 000')
  })

  it('EARS-1035: once it is over the ribbon tells the money left out from the money of no article', () => {
    const items = [closed(CONTENT, 'accepted'), closed(LOWERED, 'not_accepted')]
    const over = { open: false, state: 'partly_accepted' } as const
    expect(shown(boardOfRound(voting(items, 8_000_000n, over)))).toEqual([
      'Контент: 420 000 ₽, Согласована',
      'Платформа: 120 000 ₽, Не согласована',
      'Без статьи: 80 000 ₽, 12,9 %',
    ])
    // Two sums never carry one name: the figure is the whole, and its note names both parts.
    expect(text()).toMatch(
      /Не распределено200 000 ?₽Из них 120 000 ₽ — несогласованные статьи, 80 000 ₽ — без статьи/,
    )
    // The foot adds up its own column: 420 000 and 120 000.
    expect(plain(screen.getAllByRole('row').at(-1)!.textContent)).toMatch(
      /^Итого.*540 000 ₽.*420 000 ₽/,
    )
  })

  it('EARS-1035: money of no article keeps the name of the figure where the two are one sum', () => {
    const over = { open: false, state: 'accepted' } as const
    expect(shown(boardOfRound(voting([closed(CONTENT, 'accepted')], 8_000_000n, over)))).toEqual([
      'Контент: 420 000 ₽, Согласована',
      'Не распределено: 80 000 ₽, 16 %',
    ])
    expect(text()).toMatch(/Не распределено80 000 ?₽Не относится ни к одной статье/)
  })

  it('EARS-1014: a new amount is drawn at once, and the selection stays on its article', async () => {
    serveAt(() => DONE, { [CHECK]: checked() })
    const { container } = show(boardOfRound(VOTING, AUTHOR))
    // Not the article the new version would open on by itself.
    fireEvent.click(container.querySelector('[data-segment="2"]')!)
    const { type, why, send } = await open()
    type('120 000')
    why('Нашли дешевле')
    send()
    await toastWith('Новая сумма статьи «Платформа»')
    expect(segments(container)).toEqual([
      'Контент: 420 000 ₽, Большинство есть',
      'Платформа: 120 000 ₽, Нет большинства',
      'Не распределено: 110 000 ₽, 16,9 %',
    ])
    const segment = container.querySelector<HTMLElement>('[data-segment="2"]')!
    expect(segment.getAttribute('aria-pressed')).toBe('true')
    // 120 000 of 650 000.
    expect(parseFloat(segment.style.width)).toBeCloseTo(18.46, 1)
    const area = container.querySelector('[data-cell="2"]')!
    expect(plain(area.getAttribute('aria-label'))).toBe('Платформа: 120 000 ₽, 18,5 %')
  })
})
