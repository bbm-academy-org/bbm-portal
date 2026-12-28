import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement as h } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApprovalSettingsScreen } from '@/app/(platform)/p/(workspace)/admin/finance/approval-settings/ApprovalSettingsScreen'
import {
  entryOf,
  lastChangeText,
  readEntry,
  shortageText,
  type SettingsEntry,
} from '@/app/(platform)/p/(workspace)/admin/finance/approval-settings/settings-view'
import {
  APPROVAL_SETTINGS,
  DEFAULT_APPROVAL_SETTINGS,
  type ApprovalSettingName,
} from '@/lib/finance/approval/settings'
import type { ApprovalSettingsRecord } from '@/lib/finance/approval/settings-contract'

import { plain } from '../helpers/budget-screen'

/** The form of the settings of the vote — spec 746 EARS-1047 (issue #771). All names invented. */
const RECORD: ApprovalSettingsRecord = {
  values: DEFAULT_APPROVAL_SETTINGS,
  version: '100',
  changed: null,
  places: [
    { name: 'BBM в целом', voters: 5 },
    { name: 'проект «Проект X»', voters: 3 },
    { name: 'проект «Проект Y»', voters: 2 },
  ],
}
const CHANGED: ApprovalSettingsRecord = {
  ...RECORD,
  values: { votingDays: 5, minVotingDays: 3, maxVotingDays: 21, reactionDays: 1, minVoters: 3 },
  version: '200',
  changed: { by: 'Анна Примерова', at: '2027-03-01T21:30:00.000Z' },
}

const label = (name: ApprovalSettingName) => APPROVAL_SETTINGS[name].label
const NAMES = Object.keys(APPROVAL_SETTINGS) as ApprovalSettingName[]

describe('what the form reads and says (spec 746 EARS-1047)', () => {
  const refusedFields = (more: Partial<SettingsEntry>) => {
    const read = readEntry({ ...entryOf(DEFAULT_APPROVAL_SETTINGS), ...more })
    return 'errors' in read ? Object.keys(read.errors).sort() : []
  }

  it.each(NAMES)('EARS-1047: %s takes the ends of its range and nothing beyond', (name) => {
    const { min, max } = APPROVAL_SETTINGS[name]
    for (const typed of [min - 1, max + 1])
      expect(refusedFields({ [name]: `${typed}` })).toEqual([name])
    // The ends themselves may disagree with another term, but are never out of range.
    for (const typed of [min, max]) {
      const read = readEntry({ ...entryOf(DEFAULT_APPROVAL_SETTINGS), [name]: `${typed}` })
      if ('errors' in read) expect(read.errors[name]).toContain('не может быть больше, чем')
    }
  })

  it.each(['', '  ', '2,5', '2.5', '-3', '1e1', 'два'])(
    'EARS-1047: «%s» is not a whole number',
    (typed) => {
      expect(refusedFields({ reactionDays: typed })).toEqual(['reactionDays'])
    },
  )

  it('EARS-1047: terms out of order name both fields, once each', () => {
    expect(refusedFields({ minVotingDays: '8' })).toEqual(['minVotingDays', 'votingDays'])
    expect(refusedFields({ maxVotingDays: '6' })).toEqual(['maxVotingDays', 'votingDays'])
    // The usual term says nothing by itself here, so the other two are compared.
    expect(refusedFields({ votingDays: '', minVotingDays: '9', maxVotingDays: '6' })).toEqual([
      'maxVotingDays',
      'minVotingDays',
      'votingDays',
    ])
  })

  it('EARS-1047: names only the places with too few voters, and nothing for an unusable number', () => {
    expect(shortageText(RECORD.places, '2')).toBeNull()
    const said = shortageText(RECORD.places, '4')
    expect(said?.title).toBe('Новое голосование не откроется: проект «Проект X», проект «Проект Y»')
    expect(said?.detail).toContain('проект «Проект X» — 3, проект «Проект Y» — 2')
    for (const typed of ['', '21', '3,5']) expect(shortageText(RECORD.places, typed)).toBeNull()
  })

  it('EARS-1047: says who changed them last and when, by the Moscow clock', () => {
    expect(plain(lastChangeText(CHANGED))).toBe(
      'Последнее изменение: Анна Примерова, 2 марта 2027 г. в 00:30 по Москве.',
    )
    expect(lastChangeText(RECORD)).toContain('по умолчанию')
    expect(lastChangeText({ ...CHANGED, changed: null })).toContain('не записано')
  })
})

describe('the form of the settings (spec 746 EARS-1047)', () => {
  type Answer = { status: number; message: string } | ApprovalSettingsRecord
  /** The readings and the saves are answered in turn, each list its last answer for good. */
  function serve(reads: Answer[], saves: Answer[] = []) {
    const sent: unknown[] = []
    const next = (list: Answer[]) => (list.length > 1 ? list.shift()! : list[0])
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      expect(String(url)).toBe('/api/p/finance/admin/approval-settings')
      if (init?.method === 'PUT') sent.push(JSON.parse(String(init.body)))
      const answer = next(init?.method === 'PUT' ? saves : reads)
      return 'status' in answer
        ? Response.json(
            { error: { code: 'refused', message: answer.message } },
            { status: answer.status },
          )
        : Response.json({ data: answer })
    })
    return sent
  }
  const field = (name: ApprovalSettingName) => screen.getByLabelText<HTMLInputElement>(label(name))
  const type = (name: ApprovalSettingName, value: string) =>
    fireEvent.change(field(name), { target: { value } })
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  const shown = async () => {
    render(h(ApprovalSettingsScreen))
    await screen.findByRole('form', { name: 'Настройки согласования' })
  }
  /** What a screen reader is told about a field: its hint, and the error when there is one. */
  const toldOf = (name: ApprovalSettingName) =>
    plain(
      (field(name).getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' '),
    )

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    vi.spyOn(toast, 'success')
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('EARS-1047: five fields, each with its default and its range', async () => {
    serve([CHANGED])
    await shown()
    expect(screen.getAllByRole('textbox')).toHaveLength(5)
    for (const name of NAMES) {
      const { default: usual, min, max } = APPROVAL_SETTINGS[name]
      expect(field(name).value).toBe(String(CHANGED.values[name]))
      expect(toldOf(name)).toContain(`По умолчанию ${usual}, можно от ${min} до ${max}.`)
    }
    expect(screen.getByText(/Последнее изменение: Анна Примерова/)).toBeTruthy()
  })

  it('EARS-1047: sends all five with the version read, then shows what was saved and by whom', async () => {
    const sent = serve([RECORD], [CHANGED])
    await shown()
    for (const name of NAMES) type(name, String(CHANGED.values[name]))
    save()
    await screen.findByText(/Последнее изменение: Анна Примерова/)
    expect(sent).toEqual([{ ...CHANGED.values, version: '100' }])
    expect(toast.success).toHaveBeenCalledWith('Настройки согласования сохранены')
    expect(field('maxVotingDays').value).toBe('21')
    expect(screen.getByRole('button', { name: 'Сохранить' }).hasAttribute('disabled')).toBe(true)
  })

  it('EARS-1047: a refused value is told at its field, nothing is sent and nothing is adjusted', async () => {
    const sent = serve([RECORD])
    await shown()
    type('minVoters', '1')
    save()
    await waitFor(() => expect(field('minVoters').getAttribute('aria-invalid')).toBe('true'))
    expect(toldOf('minVoters')).toContain('«Наименьшее число голосующих» — целое число от 2 до 20.')
    expect(NAMES.filter((name) => field(name).getAttribute('aria-invalid') === 'true')).toEqual([
      'minVoters',
    ])
    expect(field('minVoters').value).toBe('1')
    expect(document.activeElement).toBe(field('minVoters'))
    expect(sent).toEqual([])
  })

  it('EARS-1047: terms that disagree are told at both fields, and mending one clears both', async () => {
    const sent = serve([RECORD])
    await shown()
    type('maxVotingDays', '6')
    save()
    const said = `«${label('votingDays')}» (7) не может быть больше, чем «${label('maxVotingDays')}» (6).`
    await waitFor(() => expect(toldOf('maxVotingDays')).toContain(said))
    expect(toldOf('votingDays')).toContain(said)
    expect(sent).toEqual([])
    type('votingDays', '5')
    await waitFor(() =>
      expect(NAMES.map((name) => field(name).getAttribute('aria-invalid'))).toEqual(
        NAMES.map(() => 'false'),
      ),
    )
  })

  it('EARS-1047: too few voters is warned about before saving, and saves', async () => {
    const sent = serve([RECORD], [CHANGED])
    await shown()
    expect(screen.queryByRole('status')).toBeNull()
    type('minVoters', '3')
    const warning = await screen.findByRole('status')
    expect(plain(warning.textContent)).toContain('проект «Проект Y» — 2')
    expect(plain(warning.textContent)).not.toContain('Проект X')
    expect(sent).toEqual([])
    save()
    await waitFor(() => expect(sent).toHaveLength(1))
  })

  it('EARS-1047: somebody else’s save is told, what was typed stays until the new ones are loaded', async () => {
    const message = 'Настройки не сохранены: их изменили (Анна Примерова). (EARS-1047)'
    const sent = serve([RECORD, CHANGED], [{ status: 409, message }, CHANGED])
    await shown()
    type('votingDays', '9')
    save()
    const alert = await screen.findByRole('alert')
    expect(plain(alert.textContent)).toContain('их изменили (Анна Примерова)')
    expect(plain(alert.textContent)).not.toContain('EARS')
    expect(field('votingDays').value).toBe('9')
    fireEvent.click(within(alert).getByRole('button', { name: 'Загрузить заново' }))
    await waitFor(() => expect(field('votingDays').value).toBe('5'))
    expect(screen.queryByRole('alert')).toBeNull()
    type('votingDays', '6')
    save()
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]).toMatchObject({ votingDays: 6, version: '200' })
  })

  it('a refusal of the server or no answer at all keeps what was typed and offers no reload', async () => {
    serve([RECORD], [{ status: 403, message: 'Вас нет в реестре.' }])
    await shown()
    type('votingDays', '9')
    save()
    expect(plain((await screen.findByRole('alert')).textContent)).toBe('Вас нет в реестре.')
    vi.mocked(fetch).mockRejectedValue(new TypeError('no network'))
    save()
    await screen.findByText(/нет связи с сервером/)
    expect(field('votingDays').value).toBe('9')
  })

  it('settings that could not be read are asked for again', async () => {
    serve([{ status: 500, message: 'Ошибка на сервере.' }, RECORD])
    render(h(ApprovalSettingsScreen))
    fireEvent.click(await screen.findByRole('button', { name: 'Загрузить ещё раз' }))
    await screen.findByRole('form', { name: 'Настройки согласования' })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
