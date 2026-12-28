import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BudgetBoardBody } from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'

import { boardOfRound, itemOf, roundOf, SETTINGS, VOTERS } from '../helpers/budget-round'
import { browserParts, plain, serve, show } from '../helpers/budget-screen'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }))

/**
 * From a draft to its vote — spec 746 EARS-1015, 1017, 1041, 1043 (issue #769). Every name and
 * amount is invented.
 */
const VOTING = boardOfRound(roundOf([itemOf(1, 'Контент', '42000000')]))
const DRAFT = (
  undistributed = '0',
  rest: Partial<NonNullable<BudgetBoardBody['preview']>> = {},
  rights: Partial<BudgetBoardBody['rights']> = {},
): BudgetBoardBody => ({
  ...VOTING,
  budget: {
    ...VOTING.budget,
    state: 'draft',
    draft: {
      state: 'draft',
      version: 'v1',
      total: (42_000_000n + BigInt(undistributed)).toString(),
      undistributed,
      lines: [
        { categoryId: 1, articleName: 'Контент', archived: false, amount: '42000000', note: null },
      ],
    },
  },
  money: null,
  round: null,
  preview: {
    voters: VOTERS,
    needed: 2,
    settings: SETTINGS,
    deadline: { earliest: '2027-01-06', offered: '2027-01-12', latest: '2027-03-31' },
    lateTerm: null,
    obstacles: [],
    ...rest,
  },
  rights: { ...VOTING.rights, memberId: 5, editDraft: true, openRound: true, ...rights },
})

const button = (name: string) => screen.getByRole('button', { name })
const before = () => screen.getByRole('region', { name: 'Перед голосованием' })

beforeAll(browserParts)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('what is left before the vote', () => {
  it('EARS-1015: the obstacles are named, and the button leads to them instead of opening', () => {
    show(
      DRAFT(
        '8000000',
        {
          obstacles: [
            {
              short: 'Не распределено 80 000 ₽',
              text: 'Не распределено 80 000 ₽. Перенесите эту сумму в «Резерв» (EARS-1015).',
            },
            {
              short: 'Статья «Монтаж» в архиве',
              text: 'Статья «Монтаж» в архиве. Уберите её строку (EARS-1015).',
            },
          ],
        },
        { openRound: false },
      ),
    )
    expect(plain(before().textContent)).toContain('Не распределено 80 000 ₽.')
    const open = button('Открыть голосование')
    expect(open.getAttribute('aria-disabled')).toBe('true')
    const reason = document.getElementById(open.getAttribute('aria-describedby')!)
    expect(plain(reason?.textContent)).toBe('Не распределено 80 000 ₽, и ещё причин: 1')
    fireEvent.click(open)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(before())
  })

  it('EARS-1015: a full stop inside a name does not cut the short reason', () => {
    const short = 'Статья «Подписки и др. сервисы» в архиве'
    const obstacle = { short, text: `${short}. Уберите её строку (EARS-1015).` }
    show(DRAFT('0', { obstacles: [obstacle] }, { openRound: false }))
    const open = button('Открыть голосование')
    const reason = document.getElementById(open.getAttribute('aria-describedby')!)
    expect(plain(reason?.textContent)).toBe(short)
    expect(plain(before().textContent)).toContain(`${short}. Уберите её строку.`)
  })

  it('EARS-1015: the money left over goes to the reserve, and then the draft is to be saved', () => {
    show(DRAFT('8000000', {}, { openRound: false }))
    fireEvent.click(within(before()).getByRole('button', { name: /в «Резерв»/ }))
    expect(plain(before().textContent)).toContain('Сохраните черновик')
    expect(plain(screen.getByRole('slider', { name: 'Резерв' }).ariaValueText)).toBe(
      '80 000 ₽, 16 %',
    )
    expect(document.activeElement).toBe(button('Сохранить черновик'))
  })

  it('EARS-1043: a reader sees who votes and who opens, and no button', () => {
    show(DRAFT('0', {}, { editDraft: false, openRound: false }))
    expect(plain(before().textContent)).toContain('Голосование открывает автор бюджета.')
    expect(screen.getByRole('region', { name: 'Кто голосует: 3' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Открыть голосование' })).toBeNull()
  })
})

describe('opening the vote', () => {
  const open = async (day?: string) => {
    fireEvent.click(button('Открыть голосование'))
    const sheet = await screen.findByRole('dialog')
    const field = within(sheet).getByLabelText<HTMLInputElement>('Последний день срока')
    if (day !== undefined) fireEvent.change(field, { target: { value: day } })
    return {
      sheet,
      field,
      submit: () =>
        fireEvent.click(within(sheet).getByRole('button', { name: 'Открыть голосование' })),
    }
  }

  it('EARS-1015: it says what opening means, sends the version and shows the vote', async () => {
    const sent = serve(VOTING)
    show(DRAFT())
    const { sheet, field, submit } = await open()
    expect(field.value).toBe('2027-01-12')
    expect(plain(sheet.textContent)).toContain('нужно 2 из 3')
    // EARS-1004, 1021, 1022: what the author can still change after it.
    expect(plain(sheet.textContent)).toContain(
      'Сумму статьи, которая ещё не прошла, можно изменить: тогда по ней голосуют заново.',
    )
    expect(plain(sheet.textContent)).toContain(
      'Пока ничего не вступило в силу, голосование можно отменить, исправить бюджет и предложить его снова.',
    )
    // EARS-1017: the term closes nothing.
    expect(plain(sheet.textContent)).toContain('голосование по ней продолжится')
    submit()
    await screen.findByText('Бюджет на согласовании')
    expect(sent).toEqual([
      { method: 'POST', path: '/7/round', body: { version: 'v1', deadlineOn: '2027-01-12' } },
    ])
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Зимний цикл'))
  })

  it('a term too near the end of the period is warned about and still opens the vote', async () => {
    const sent = serve(VOTING)
    const draft = DRAFT()
    const late = {
      after: '2027-01-12',
      text: 'Срок заканчивается слишком близко к последнему дню бюджета, 2027-01-22 (EARS-1023).',
    }
    show({ ...draft, preview: { ...draft.preview!, lateTerm: late } })
    const { sheet, field, submit } = await open()
    expect(within(sheet).queryByRole('alert')).toBeNull()
    fireEvent.change(field, { target: { value: '2027-01-13' } })
    const warning = await within(sheet).findByRole('alert')
    expect(plain(warning.textContent)).toContain('последнему дню бюджета, 22 января 2027')
    expect(plain(warning.textContent)).not.toContain('EARS')
    submit()
    await screen.findByText('Бюджет на согласовании')
    expect(sent).toHaveLength(1)
  })

  it.each([
    [60, 'дольше 60 дней'],
    [21, 'дольше 21 дня'],
  ])('EARS-1017: the longest term is told as the setting has it: %i', async (longest, words) => {
    show(DRAFT('0', { settings: { ...SETTINGS, maxVotingDays: longest } }))
    const { sheet } = await open()
    expect(plain(sheet.textContent)).toContain(words)
  })

  it('EARS-1017: a day outside the bounds is not sent', async () => {
    const sent = serve(VOTING)
    show(DRAFT())
    const { sheet, submit } = await open('2027-01-05')
    submit()
    await within(sheet).findByText(/Выберите день/)
    expect(sent).toEqual([])
  })

  it('no answer at all is told in words, and the chosen day stays', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('no network'))
    show(DRAFT())
    const { sheet, field, submit } = await open('2027-01-20')
    submit()
    await within(sheet).findByText(/Портал не ответил/)
    expect(field.value).toBe('2027-01-20')
  })
})
