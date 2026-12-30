import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement as h } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { ParticipationScreen } from '@/app/(platform)/p/(workspace)/admin/finance/participation/ParticipationScreen'
import {
  dayProblem,
  historyLines,
  lastDayProblem,
  splitRecords,
  stateOf,
  votersText,
  voteText,
} from '@/app/(platform)/p/(workspace)/admin/finance/participation/participation-view'
import {
  cabinetResourceClaims,
  cabinetResources,
} from '@/app/(platform)/p/(workspace)/admin/resources'
import type {
  ParticipationChanged,
  ParticipationPage,
  ParticipationRecord,
} from '@/lib/finance/participation/page-contract'
import { evaluateRequest } from '@/lib/platform/hostAllowlist'
import { WORKSPACE_REGISTRY } from '@/lib/workspace'

import { plain } from '../helpers/budget-screen'

/** «Роли в проектах» — spec 748 §F (issue #760). All names invented. */
const DAY = '2027-03-10'
const ADMIN = 'Антонина Админова'
const record = (id: number, more: Partial<ParticipationRecord> = {}): ParticipationRecord => ({
  id,
  member: { name: 'Анна Примерова', email: 'anna@example.test', active: true },
  kind: 'author',
  startsOn: '2027-01-01',
  endsOn: null,
  basis: 'Решение администратора портала',
  entered: { by: ADMIN, at: '2027-01-02T09:00:00.000Z' },
  changed: null,
  cancelled: null,
  ...more,
})
const LATER = { by: 'Борис Меняев', at: '2027-03-09T21:30:00.000Z' }
const ENDED = record(2, { endsOn: '2027-03-09', changed: LATER })
const CANCELLED = record(3, { cancelled: 'не тот проект', changed: LATER })

describe('states and words (spec 748 EARS-1142, 1143)', () => {
  it.each([
    ['current', {}],
    ['current', { endsOn: DAY }],
    ['current', { startsOn: DAY }],
    ['upcoming', { startsOn: '2027-03-11' }],
    ['ended', { endsOn: '2027-03-09' }],
    ['cancelled', { endsOn: '2027-03-09', cancelled: 'ошибка' }],
  ] as const)('EARS-1143: %s for %j', (state, more) => {
    expect(stateOf(record(1, more), DAY)).toBe(state)
  })

  it('EARS-1143: ended and cancelled stand apart, the last one touched first', () => {
    const early = record(4, {
      cancelled: 'ошибка',
      changed: { by: ADMIN, at: '2027-02-01T09:00:00.000Z' },
    })
    const boris = record(5, {
      member: { name: 'Борис', email: 'boris@example.test', active: true },
    })
    const { live, past } = splitRecords([early, boris, CANCELLED, ENDED, record(1)], DAY)
    expect(live.map(({ id }) => id)).toEqual([1, 5])
    expect(past.map(({ id }) => id)).toEqual([3, 2, 4])
  })

  it('EARS-1143: says what one record does to the vote', () => {
    expect(voteText(record(1), DAY)).toBe('даёт голос')
    expect(voteText(record(1, { kind: 'contractor' }), DAY)).toBe('голоса не даёт')
    expect(voteText(record(1, { startsOn: '2027-04-01' }), DAY)).toContain('с первого дня')
    const igor = { name: 'Игорь', email: 'igor@example.test', active: false }
    expect(voteText(record(1, { member: igor }), DAY)).toContain('больше не участник')
    expect(voteText(ENDED, DAY)).toBe('голоса не даёт')
  })

  it('EARS-1143: every act carries its author and its Moscow time', () => {
    expect(historyLines(record(1)).map(plain)).toEqual([
      `Внесена: ${ADMIN}, 2 января 2027 г. в 12:00`,
    ])
    expect(plain(historyLines(ENDED)[1])).toBe(
      'Последний день указан: Борис Меняев, 10 марта 2027 г. в 00:30',
    )
    expect(historyLines(CANCELLED)[1]).toContain('Отменена: Борис Меняев')
    expect(historyLines(record(1, { entered: { by: null, at: LATER.at } }))[0]).toContain(
      'автор не записан',
    )
  })

  it('EARS-1142: counts the voters in Russian and says when they are too few', () => {
    expect(votersText([], 2)).toEqual({
      today: 'Сегодня голосовать некому.',
      shortage: 'Голосование не откроется: нужно не меньше 2 с правом голоса.',
    })
    expect(votersText(['Анна'], 2).today).toBe('Сегодня может голосовать 1 человек: Анна.')
    expect(votersText(['Анна', 'Борис'], 2)).toEqual({
      today: 'Сегодня могут голосовать 2 человека: Анна, Борис.',
      shortage: null,
    })
    expect(votersText(Array(5).fill('А'), 2).today).toContain('могут голосовать 5 человек')
  })

  it('EARS-1146: a day that is missing, far off or before the first is told', () => {
    expect(dayProblem('')).toBe('Укажите день.')
    expect(dayProblem('0227-01-01')).toContain('Проверьте год')
    expect(dayProblem('2101-01-01')).toContain('Проверьте год')
    expect(dayProblem(DAY)).toBeNull()
    // «г.» brings its own full stop.
    expect(plain(lastDayProblem('2026-12-31', '2027-01-01'))).toMatch(
      /раньше первого, 1 января 2027 г\.$/,
    )
    expect(plain(dayProblem('2101-01-01'))).toMatch(/[^.]\.$/)
    expect(lastDayProblem('2027-01-01', '2027-01-01')).toBeNull()
  })
})

describe('where the page stands (spec 748 EARS-1140)', () => {
  it('EARS-1140: right after the projects in the menu, for the administrator alone', () => {
    const offered = (claims: string[]) =>
      cabinetResources(WORKSPACE_REGISTRY, (slug, resource) =>
        cabinetResourceClaims(WORKSPACE_REGISTRY, slug, resource).some((c) => claims.includes(c)),
      ).map(({ list }) => list)
    const all = offered(['platform-admin'])
    expect(all[all.indexOf('/p/admin/finance/projects') + 1]).toBe('/p/admin/finance/participation')
    expect(offered(['finance-entry'])).toContain('/p/admin/finance/projects')
    expect(offered(['finance-entry'])).not.toContain('/p/admin/finance/participation')
  })

  it('EARS-1140: production serves the page and its address while the budget section is closed', () => {
    for (const path of ['/p/admin/finance/participation', '/api/p/finance/admin/participation']) {
      expect(evaluateRequest('portal.bbm.academy', path, 'production')).toBe('pass')
    }
  })
})

describe('the page (spec 748 §F)', () => {
  const PAGE: ParticipationPage = {
    day: DAY,
    minVoters: 2,
    whole: { voters: ['Анна Примерова', 'Борис Меняев'] },
    projects: [
      {
        id: 1,
        name: 'Проект X',
        retired: false,
        voters: ['Анна Примерова'],
        records: [record(1), ENDED, CANCELLED],
      },
      { id: 2, name: 'Проект Y', retired: true, voters: [], records: [] },
    ],
    members: [
      { name: 'Анна Примерова', email: 'anna@example.test' },
      { name: 'Борис Меняев', email: 'boris@example.test' },
    ],
  }
  const AFTER: ParticipationPage = {
    ...PAGE,
    projects: [{ ...PAGE.projects[0], voters: ['Анна Примерова', 'Борис Меняев'] }],
  }
  type Refused = { status: number; message: string }

  function serve(
    reads: (ParticipationPage | Refused)[],
    acts: (ParticipationChanged | Refused)[] = [],
  ) {
    const sent: unknown[] = []
    const next = <T>(list: T[]) => (list.length > 1 ? list.shift()! : list[0])
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      expect(String(url)).toBe('/api/p/finance/admin/participation')
      if (init?.method === 'POST') sent.push(JSON.parse(String(init.body)))
      const answer = init?.method === 'POST' ? next(acts) : next(reads)
      return 'status' in answer
        ? Response.json(
            { error: { code: 'refused', message: answer.message } },
            { status: answer.status },
          )
        : Response.json({ data: answer })
    })
    return sent
  }
  const shown = async () => {
    render(h(ParticipationScreen))
    await screen.findByRole('region', { name: 'Проект X' })
  }
  const card = (name: string) => within(screen.getByRole('region', { name }))
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  const panel = () => within(screen.getByRole('dialog'))
  /** The hidden native twin of a kit select, in the order of the form. */
  const native = (nth: number) =>
    document.querySelectorAll<HTMLSelectElement>('[role=dialog] form select')[nth]
  const pick = (nth: number, value: string) => fireEvent.change(native(nth), { target: { value } })
  const pickMember = (email: string) => pick(0, email)
  const pickRole = (kind: string) => pick(1, kind)

  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    Element.prototype.scrollIntoView ??= () => {}
  })
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('EARS-1141/1142: BBM as a whole takes no role; each project tells its voters and a shortage', async () => {
    serve([PAGE])
    await shown()
    expect(card('BBM в целом').queryByRole('button')).toBeNull()
    expect(card('BBM в целом').getByText(/могут голосовать 2 человека/)).toBeTruthy()
    expect(card('BBM в целом').queryByText(/не откроется/)).toBeNull()
    expect(card('Проект X').getByText(/не откроется: нужно не меньше 2/)).toBeTruthy()
    expect(card('Проект Y').getByText('Сегодня голосовать некому.')).toBeTruthy()
    expect(card('Проект Y').getByText('Проект в архиве')).toBeTruthy()
    expect(screen.getByText(/Инвесторы, авторы и соавторы голосуют/)).toBeTruthy()
    // Nothing leads into the closed section.
    expect(screen.queryAllByRole('link')).toEqual([])
  })

  it('EARS-1143/1145: past records are folded and read in full; only an open record can be ended', async () => {
    serve([PAGE])
    await shown()
    expect(screen.queryByText(/не тот проект/)).toBeNull()
    press('Завершённые и отменённые: 2')
    expect(screen.getByText(/не тот проект/)).toBeTruthy()
    expect(screen.getAllByText(/Борис Меняев, 10 марта 2027/)).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /^Завершить роль/ })).toHaveLength(1)
    // The open one and the ended one; a cancelled one changes no more.
    expect(screen.getAllByRole('button', { name: /^Отменить запись/ })).toHaveLength(2)
  })

  it('EARS-1143: a project whose roles are all over does not say that it never had any', async () => {
    serve([{ ...PAGE, projects: [{ ...PAGE.projects[0], records: [ENDED] }, PAGE.projects[1]] }])
    await shown()
    expect(card('Проект X').getByText(/^Действующих ролей нет/)).toBeTruthy()
    expect(card('Проект Y').getByText(/^Ролей пока нет/)).toBeTruthy()
  })

  it('EARS-1144: adds people one after another, keeping the role, the day and the basis', async () => {
    const sent = serve(
      [PAGE],
      [
        { page: AFTER, repeated: false },
        { page: AFTER, repeated: true },
      ],
    )
    await shown()
    press('Добавить роль: Проект X')
    expect(screen.getByLabelText<HTMLInputElement>('Первый день').value).toBe(DAY)
    expect(screen.getByLabelText<HTMLInputElement>('Основание').value).toBe(
      'Решение администратора портала',
    )
    expect(
      panel()
        .getAllByText(/^(Участник|Роль|Первый день|Основание)$/)
        .map((label) => label.textContent),
    ).toEqual(['Участник', 'Роль', 'Первый день', 'Основание'])
    expect(screen.getByRole('combobox', { name: 'Участник' }).textContent).toBe(
      'Выберите участника',
    )
    press('Добавить роль')
    expect(await screen.findByText('Выберите участника.')).toBeTruthy()
    expect(screen.getByText('Выберите роль.')).toBeTruthy()
    expect(sent).toEqual([])

    // Names alone: nobody here shares one.
    expect([...native(0).options].map(({ text }) => text).filter(Boolean)).toEqual([
      'Анна Примерова',
      'Борис Меняев',
    ])
    pickMember('boris@example.test')
    // Leaving now would lose the person chosen, and the button says so.
    expect(await screen.findByRole('button', { name: 'Закрыть, не добавляя' })).toBeTruthy()
    expect(panel().getByText(/не откроется: нужно не меньше 2/)).toBeTruthy()
    pickRole('investor')
    press('Добавить роль')
    const said = await screen.findByText(/Добавлено: Борис Меняев — инвестор с 10 марта 2027/)
    expect(plain(said.textContent)).toMatch(/2027 г\.$/)
    expect(panel().getByText(/могут голосовать 2 человека/)).toBeTruthy()
    expect(panel().queryByText(/не откроется/)).toBeNull()

    expect(screen.getByRole('combobox', { name: 'Участник' }).textContent).toBe(
      'Выберите участника',
    )
    expect(native(1).value).toBe('investor')
    pickMember('anna@example.test')
    press('Добавить роль')
    expect(await screen.findByText(/Такая запись уже была/)).toBeTruthy()
    // The last one stands first, and one full stop is enough.
    const lines = screen.getAllByText(/^Добавлено:/).map((line) => plain(line.textContent))
    expect(lines[0]).toMatch(/^Добавлено: Анна.* 2027 г\. Такая/)
    expect(lines[1]).toContain('Борис Меняев')
    const same = {
      act: 'add',
      project: 'Проект X',
      role: 'investor',
      from: DAY,
      basis: 'Решение администратора портала',
    }
    expect(sent).toEqual([
      { ...same, member: 'boris@example.test' },
      { ...same, member: 'anna@example.test' },
    ])
    press('Готово')
    expect(card('Проект X').getByText(/могут голосовать 2 человека/)).toBeTruthy()
  })

  it('EARS-1144: a click beside the panel closes it only while there is nothing to lose', async () => {
    serve([PAGE])
    await shown()
    const clickBeside = async () => {
      // The layer begins to listen a moment after it has opened, and acts on the click.
      await new Promise((resolve) => setTimeout(resolve, 50))
      fireEvent.pointerDown(document.body)
      fireEvent.click(document.body)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    press(/^Отменить запись: Анна/)
    fireEvent.change(screen.getByLabelText('Причина'), { target: { value: 'не тот' } })
    await clickBeside()
    expect(screen.getByLabelText<HTMLTextAreaElement>('Причина').value).toBe('не тот')
    press('Не отменять')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    press('Добавить роль: Проект X')
    pickMember('boris@example.test')
    await clickBeside()
    expect(screen.getByRole('button', { name: 'Закрыть, не добавляя' })).toBeTruthy()
    press('Закрыть, не добавляя')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    press('Добавить роль: Проект X')
    expect(native(0).value).toBe('')
    await clickBeside()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('EARS-1143/1144/1145: people with the same name are told apart by address, the others are not', async () => {
    const other = { name: 'Анна Примерова', email: 'anna.p@example.test' }
    const project = {
      ...PAGE.projects[0],
      records: [
        record(1),
        record(6, { member: { ...other, active: false } }),
        record(7, {
          member: { name: 'Борис Меняев', email: 'boris@example.test', active: true },
        }),
      ],
    }
    // The other one is no longer a member, so only the records know of her.
    serve([{ ...PAGE, projects: [project] }])
    await shown()
    expect(card('Проект X').getByText('anna@example.test')).toBeTruthy()
    expect(card('Проект X').getByText('anna.p@example.test')).toBeTruthy()
    expect(screen.queryByText(/boris@/)).toBeNull()

    press('Завершить роль: Анна Примерова, anna.p@example.test, автор')
    expect(panel().getByText(/Анна Примерова, anna\.p@example\.test, автор/)).toBeTruthy()
    press('Отмена')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    press('Отменить запись: Борис Меняев, автор')
    expect(panel().getByText(/Борис Меняев, автор/)).toBeTruthy()
    press('Не отменять')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    press('Добавить роль: Проект X')
    expect([...native(0).options].map(({ text }) => text).filter(Boolean)).toEqual([
      'Анна Примерова, anna@example.test',
      'Борис Меняев',
    ])
  })

  it('EARS-1145: ends a role on a day that is not before the first', async () => {
    const sent = serve([PAGE], [{ page: AFTER, repeated: false }])
    await shown()
    press(/^Завершить роль: Анна/)
    const field = screen.getByLabelText<HTMLInputElement>('Последний день')
    expect(field.value).toBe(DAY)
    fireEvent.change(field, { target: { value: '2026-12-31' } })
    press('Завершить роль')
    expect(await screen.findByText(/не может быть раньше первого/)).toBeTruthy()
    expect(sent).toEqual([])
    fireEvent.change(field, { target: { value: '2027-03-31' } })
    press('Завершить роль')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(sent).toEqual([{ act: 'end', number: 1, lastDay: '2027-03-31' }])
  })

  it('EARS-1145/1146: cancels with a reason; a refusal is told, keeps the words and reads the page again', async () => {
    const sent = serve(
      [PAGE, AFTER],
      [
        { status: 400, message: 'Запись №1 отменена и больше не меняется (EARS-1112).' },
        { page: AFTER, repeated: false },
      ],
    )
    await shown()
    press(/^Отменить запись: Анна/)
    press('Отменить запись')
    expect(await screen.findByText('Напишите, почему запись неверна.')).toBeTruthy()
    expect(sent).toEqual([])
    const field = screen.getByLabelText<HTMLTextAreaElement>('Причина')
    fireEvent.change(field, { target: { value: ' не тот человек ' } })
    press('Отменить запись')
    expect(plain((await screen.findByRole('alert')).textContent)).toBe(
      'Запись №1 отменена и больше не меняется.',
    )
    expect(field.value).toBe(' не тот человек ')
    await waitFor(() => expect(screen.getAllByText(/могут голосовать 2/)).toHaveLength(2))
    press('Отменить запись')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(sent[1]).toEqual({ act: 'cancel', number: 1, reason: 'не тот человек' })
  })

  it('EARS-1146: without an answer the reader is sent to look before repeating', async () => {
    serve([PAGE])
    await shown()
    press(/^Завершить роль: Анна/)
    vi.mocked(fetch).mockRejectedValue(new TypeError('no network'))
    press('Завершить роль')
    expect(await screen.findByText(/Проверьте в списке, появилось ли изменение/)).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('EARS-1146: a page that could not be read is asked for again', async () => {
    serve([{ status: 500, message: 'Ошибка на сервере.' }, PAGE])
    render(h(ParticipationScreen))
    fireEvent.click(await screen.findByRole('button', { name: 'Загрузить ещё раз' }))
    await screen.findByRole('region', { name: 'Проект X' })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
