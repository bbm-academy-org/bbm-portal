import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Problem, WorkCardModel, WorkStatusChangeResult } from '@/lib/world'
import {
  AtlasPanel,
  ProblemsPanel,
  SAVE_FAILED,
  WorkCardPanel,
} from '@/modules/world/view/WorldPanels'

/**
 * The work card's status picker (spec 633 slice 6c, #642) against a stubbed
 * write — the browser half of EARS-865/866/869 — and the page's EARS-873: a
 * re-render (the 30 s check) while the newest file is invalid still draws the
 * last valid world.
 */

vi.mock('@/auth', () => ({ auth: async () => ({ user: { roles: ['platform-user'] } }) }))
vi.mock('@/modules/world/actions', () => ({
  changeWorkStatusAction: async () => ({ ok: false, error: 'unused' }),
  rereadWorldAction: async () => ({ ok: true }),
}))
vi.mock('@/lib/world', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/world')>()
  return {
    ...real,
    // The newest file did not parse; the loader serves the last valid world (EARS-813).
    getWorld: async () => ({
      ...(await real.getWorld({ env: {} })),
      example: false,
      keptLastValid: true,
      failure: { kind: 'parse' },
      errors: ['works → x: ошибка'],
      message: 'Новая версия мира содержит ошибки — показан последний корректный мир',
    }),
    workStatuses: async () => ({ ok: true, value: new Map() }),
  }
})

afterEach(cleanup)

const LABELS = {
  not_started: 'не начато',
  in_progress: 'в работе',
  delivering: 'несу результат',
  waiting: 'жду другую сторону',
  done: 'готово',
} as const

const card = (over: Partial<WorkCardModel> = {}): WorkCardModel => ({
  id: 'frame',
  title: 'Стойки и рама',
  place: 'Конвейер уроков',
  placeId: 'line',
  region: 'Мастерские',
  person: 'Илья Смирнов',
  status: 'in_progress',
  version: 3,
  changedBy: 'Мария Ковалёва',
  changedAt: '28 ноября, 14:05',
  editable: true,
  ...over,
})

function renderCard(model: WorkCardModel, result: WorkStatusChangeResult, onConflict = vi.fn()) {
  const changeStatus = vi.fn(async () => result)
  render(
    React.createElement(WorkCardPanel, {
      card: model,
      labels: LABELS,
      note: 'note',
      changeStatus,
      onConflict,
      onClose: () => undefined,
    }),
  )
  return { changeStatus, onConflict }
}

describe('the work card (spec 633 slice 6c)', () => {
  it('EARS-861: shows the person, who changed it last and when, and the five statuses', () => {
    renderCard(card(), { ok: false, error: 'x' })
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Стойки и рама')
    expect(screen.getByText('Илья Смирнов')).toBeTruthy()
    expect(screen.getByText('Мария Ковалёва, 28 ноября, 14:05')).toBeTruthy()
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(Object.values(LABELS))
    expect(screen.getByRole('radio', { name: 'в работе' }).getAttribute('aria-checked')).toBe(
      'true',
    )
  })

  it('EARS-862: a pick sends the work, the status and the version the card was opened at', async () => {
    const { changeStatus } = renderCard(card(), {
      ok: true,
      outcome: 'saved',
      current: {
        workId: 'frame',
        status: 'done',
        version: 4,
        changedBy: 'Анна',
        changedAt: new Date('2026-12-01T09:00:00Z'),
      },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'готово' }))
    })
    expect(changeStatus).toHaveBeenCalledWith({ workId: 'frame', status: 'done', version: 3 })
    expect(screen.getByRole('radio', { name: 'готово' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('Анна, 1 декабря, 12:00')).toBeTruthy()
  })

  it('EARS-865: a refusal names who and when, shows the current status and re-reads the page', async () => {
    const { onConflict } = renderCard(card(), {
      ok: false,
      error: 'Статус уже изменил(а) Олег 01.12.2026, 12:00 — сейчас «жду другую сторону».',
      current: {
        workId: 'frame',
        status: 'waiting',
        version: 5,
        changedBy: 'Олег',
        changedAt: new Date('2026-12-01T09:00:00Z'),
      },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'готово' }))
    })
    expect(screen.getByRole('alert').textContent).toContain('Статус уже изменил(а) Олег')
    expect(
      screen.getByRole('radio', { name: 'жду другую сторону' }).getAttribute('aria-checked'),
    ).toBe('true')
    expect(onConflict).toHaveBeenCalledOnce()
  })

  it('EARS-866: an equal status comes back unchanged — no refusal, nothing re-read', async () => {
    const same = {
      workId: 'frame',
      status: 'in_progress' as const,
      version: 3,
      changedBy: 'Мария Ковалёва',
      changedAt: new Date('2026-11-28T11:05:00Z'),
    }
    const { onConflict } = renderCard(card(), { ok: true, outcome: 'unchanged', current: same })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'в работе' }))
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(onConflict).not.toHaveBeenCalled()
  })

  it('EARS-862: a save request that fails recovers the picker — refusal shown, status kept, picker usable', async () => {
    const changeStatus = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    render(
      React.createElement(WorkCardPanel, {
        card: card(),
        labels: LABELS,
        note: 'note',
        changeStatus,
        onConflict: vi.fn(),
        onClose: () => undefined,
      }),
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'готово' }))
    })
    expect(screen.getByRole('alert').textContent).toBe(SAVE_FAILED)
    expect(screen.getByRole('radio', { name: 'в работе' }).getAttribute('aria-checked')).toBe(
      'true',
    )
    expect(screen.getByRole('radiogroup').getAttribute('aria-busy')).toBe('false')
    for (const radio of screen.getAllByRole('radio')) {
      expect((radio as HTMLButtonElement).disabled).toBe(false)
    }
    // Usable again: the next pick is sent.
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'готово' }))
    })
    expect(changeStatus).toHaveBeenCalledTimes(2)
  })

  it('EARS-870: the picker is one tab stop; arrows, Home and End move focus without saving', () => {
    const { changeStatus } = renderCard(card(), { ok: false, error: 'x' })
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1, -1, -1])
    const group = screen.getByRole('radiogroup')
    radios[1].focus()
    fireEvent.keyDown(group, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(radios[2])
    fireEvent.keyDown(group, { key: 'ArrowUp' })
    fireEvent.keyDown(group, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(radios[0])
    fireEvent.keyDown(group, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(radios[4])
    fireEvent.keyDown(group, { key: 'Home' })
    expect(document.activeElement).toBe(radios[0])
    fireEvent.keyDown(group, { key: 'End' })
    expect(document.activeElement).toBe(radios[4])
    expect(changeStatus).not.toHaveBeenCalled()
  })

  it('EARS-870: while a save runs the keyboard focus stays on the picked status (#643)', async () => {
    let finish: (r: WorkStatusChangeResult) => void = () => undefined
    const changeStatus = vi.fn(
      () => new Promise<WorkStatusChangeResult>((resolve) => (finish = resolve)),
    )
    render(
      React.createElement(WorkCardPanel, {
        card: card(),
        labels: LABELS,
        note: 'note',
        changeStatus,
        onConflict: vi.fn(),
        onClose: () => undefined,
      }),
    )
    const done = screen.getByRole('radio', { name: 'готово' }) as HTMLButtonElement
    done.focus()
    await act(async () => {
      fireEvent.keyDown(done, { key: 'Enter' })
      fireEvent.click(done)
    })
    expect(screen.getByRole('radiogroup').getAttribute('aria-busy')).toBe('true')
    // Not `disabled` (that drops the focus to <body>): marked busy, focus kept.
    for (const radio of screen.getAllByRole('radio')) {
      expect((radio as HTMLButtonElement).disabled).toBe(false)
      expect(radio.getAttribute('aria-disabled')).toBe('true')
    }
    expect(document.activeElement).toBe(done)
    // A second pick while the first runs is not sent.
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'не начато' }))
    })
    expect(changeStatus).toHaveBeenCalledTimes(1)
    await act(async () => {
      finish({
        ok: true,
        outcome: 'saved',
        current: { workId: 'frame', status: 'done', version: 4, changedBy: 'Я', changedAt: null },
      })
    })
    expect(document.activeElement).toBe(done)
    expect(screen.getByRole('radiogroup').getAttribute('aria-busy')).toBe('false')
  })

  it('EARS-869: in the public example the picker is read-only and nothing is sent', async () => {
    const { changeStatus } = renderCard(card({ editable: false }), { ok: false, error: 'x' })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'готово' }))
    })
    expect(changeStatus).not.toHaveBeenCalled()
    expect(screen.getByRole('radiogroup').getAttribute('aria-disabled')).toBe('true')
  })
})

const PROBLEMS: Problem[] = [
  {
    id: 'locked:gate',
    kind: 'locked',
    label: 'Закрытый замок',
    title: 'Ворота в Городок врачей',
    reason: 'Ключ «Договор с клиникой» начат, но не готов',
    target: { kind: 'obstacle', id: 'gate' },
  },
  {
    id: 'overloaded:maria',
    kind: 'overloaded',
    label: 'Перегружен',
    title: 'Мария Ковалёва',
    reason: '5 текущих работ одновременно',
    target: { kind: 'person', id: 'maria' },
  },
]

describe('the problems list (spec 633 slice 6d)', () => {
  it('EARS-881: shows each problem with its type label, title and reason, and their number', () => {
    render(
      React.createElement(ProblemsPanel, {
        problems: PROBLEMS,
        shown: null,
        note: 'note',
        show: vi.fn(),
        onClose: () => undefined,
      }),
    )
    // The title matches the top bar's button (#720): the list holds more than obstacles.
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Что мешает · 2')
    const rows = [...document.querySelectorAll('[data-world-problem]')]
    expect(rows.map((r) => r.textContent)).toEqual([
      'Закрытый замокВорота в Городок врачейКлюч «Договор с клиникой» начат, но не готовПоказать',
      'ПерегруженМария Ковалёва5 текущих работ одновременноПоказать',
    ])
  })

  it('EARS-870/882: every row is a keyboard button; the shown row reads «Показываю», pressed', () => {
    const show = vi.fn()
    const { rerender } = render(
      React.createElement(ProblemsPanel, {
        problems: PROBLEMS,
        shown: null,
        note: 'note',
        show,
        onClose: () => undefined,
      }),
    )
    const buttons = screen.getAllByRole('button', { name: /^Показать:/ })
    expect(buttons).toHaveLength(2)
    for (const b of buttons) expect(b.tabIndex).toBe(0)
    buttons[1].focus()
    // A native button: Enter and Space click it.
    fireEvent.click(buttons[1])
    expect(show).toHaveBeenCalledWith(PROBLEMS[1])
    rerender(
      React.createElement(ProblemsPanel, {
        problems: PROBLEMS,
        shown: 'overloaded:maria',
        note: 'note',
        show,
        onClose: () => undefined,
      }),
    )
    const on = screen.getByRole('button', { name: 'Показываю: Мария Ковалёва' })
    expect(on.getAttribute('aria-pressed')).toBe('true')
    // The list stays the same panel: the focus stays on the pressed row.
    expect(document.activeElement).toBe(on)
  })

  it('EARS-881: with nothing in the way the list says so', () => {
    render(
      React.createElement(ProblemsPanel, {
        problems: [],
        shown: null,
        note: 'note',
        show: vi.fn(),
        onClose: () => undefined,
      }),
    )
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Ничего не мешает')
    expect(screen.getByText('Сейчас ничего не мешает.')).toBeTruthy()
  })
})

describe('the atlas (EARS-868)', () => {
  it('#720: lists the works nobody does under their place; an entry opens the work', () => {
    const open = vi.fn()
    render(
      React.createElement(AtlasPanel, {
        atlas: {
          goals: [],
          obstacles: [],
          people: [],
          places: [
            {
              id: 'hall',
              title: 'Ратуша',
              works: [
                { id: 'shelf', title: 'Полка для архива', status: 'not_started' },
                { id: 'sign', title: 'Вывеска', status: 'in_progress' },
              ],
            },
          ],
        },
        labels: LABELS,
        note: 'note',
        open,
        onClose: () => undefined,
      }),
    )
    expect(screen.getByRole('heading', { level: 3, name: 'Места' })).toBeTruthy()
    const place = screen.getByRole('list', { name: 'Ратуша' })
    const rows = [...place.querySelectorAll('button')]
    expect(rows.map((r) => r.textContent)).toEqual([
      `Полка для архива${LABELS.not_started}`,
      `Вывеска${LABELS.in_progress}`,
    ])
    fireEvent.click(rows[1])
    expect(open).toHaveBeenCalledWith({ kind: 'work', id: 'sign' })
  })

  it('#720: with no such works there is no «Места» section', () => {
    render(
      React.createElement(AtlasPanel, {
        atlas: { goals: [], obstacles: [], people: [], places: [] },
        labels: LABELS,
        note: 'note',
        open: vi.fn(),
        onClose: () => undefined,
      }),
    )
    expect(screen.queryByRole('heading', { level: 3, name: 'Места' })).toBeNull()
  })
})

describe('the live page (spec 633 §H)', () => {
  it('EARS-873: a re-render while the newest file is invalid still draws the last valid world', async () => {
    const { default: WorldPage } = await import('@/app/(platform)/p/world/page')
    const element = (await WorldPage()) as React.ReactElement<{
      scene: unknown
      panels: { cards: Record<string, unknown> } | null
      notices: { invalid?: unknown }
    }>
    expect(element.props.scene).not.toBeNull()
    expect(Object.keys(element.props.panels?.cards ?? {}).length).toBeGreaterThan(0)
    expect(element.props.notices.invalid).toBeTruthy()
  })
})
