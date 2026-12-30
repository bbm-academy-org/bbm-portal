// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_REGISTER_ADDRESS,
  EMPTY_REGISTER_FILTERS,
  parseRegisterAddress,
  REGISTER_SOURCES,
  serializeRegisterAddress,
  withRegisterFilters,
  withRegisterPanel,
  withRegisterView,
} from '@/lib/finance/register/address'
import { FINANCE_OPERATION_SOURCES } from '@/lib/platform/db/schema/finance/finance-operation'

const parse = (query: string) => parseRegisterAddress(new URLSearchParams(query))
const round = (query: string) => serializeRegisterAddress(parse(query)).toString()

describe('the register address (spec 736 EARS-908)', () => {
  it('EARS-908: an empty address is the default view — by month, newest first, 50 rows', () => {
    expect(parse('')).toEqual(DEFAULT_REGISTER_ADDRESS)
    expect(round('')).toBe('')
  })

  it('EARS-908: every parameter of the contract survives a round trip', () => {
    const query =
      'from=2026-01-01&to=2026-02-28&kind=expense&article=7&project=none&product=3&counterparty=9' +
      '&account=4&currency=USD&source=request&q=%D0%A1%D0%B5%D1%80%D0%B2%D0%B8%D1%81' +
      '&group=article&sort=amount-asc&page=3&size=200&op=12'
    expect(round(query)).toBe(query)
    for (const line of ['none', 'income', 'internal']) {
      expect(parse(`article=${line}`).filters.article).toBe(line)
    }
  })

  it('EARS-908: a filter that cannot be read is named and kept, never dropped', () => {
    const address = parse('account=abc&kind=gift&from=2026-02-31&source=x&article=-1')
    expect(address.invalid.map((entry) => entry.param)).toEqual([
      'from',
      'kind',
      'article',
      'account',
      'source',
    ])
    expect(serializeRegisterAddress(address).get('account')).toBe('abc')
    expect(parse('account=99999999999').invalid).toHaveLength(1)
    // Clearing that filter by hand clears the complaint with it.
    expect(withRegisterFilters(address, { account: null }).invalid).not.toContainEqual(
      expect.objectContaining({ param: 'account' }),
    )
  })

  it('EARS-908: text the database cannot hold is named and kept, like any unread value', () => {
    for (const param of ['q', 'currency']) {
      const address = parse(`${param}=a%00b`)
      expect(address.invalid).toEqual([{ param, value: 'a\u0000b' }])
      expect(address.filters).toEqual(EMPTY_REGISTER_FILTERS)
      expect(round(`${param}=a%00b`)).toBe(`${param}=a%00b`)
    }
    expect(parse('q=%D0%B1%F0%9F%99%82&currency=USD').invalid).toEqual([])
  })

  it('EARS-908: view parameters outside the contract fall back to the default', () => {
    expect(parse('group=week&sort=name&page=0&size=7')).toEqual(DEFAULT_REGISTER_ADDRESS)
    expect(parse('group=none').group).toBe('none')
  })

  it('EARS-908: op, new, correct and the waiting view are never open together', () => {
    expect(parse('op=1&new=expense')).toMatchObject({ op: null, new: 'expense', correct: null })
    expect(parse('op=1&new=expense&correct=5&view=waiting')).toMatchObject({
      op: null,
      new: null,
      correct: 5,
      view: null,
    })
    expect(parse('op=1&view=waiting')).toMatchObject({ op: 1, view: null })
    expect(parse('new=reimbursement').new).toBeNull()
  })

  it('EARS-908/925: the waiting view has an address, and what opens replaces what stood there', () => {
    const waiting = parse('view=waiting&project=3')
    expect(waiting.view).toBe('waiting')
    expect(serializeRegisterAddress(waiting).toString()).toBe('project=3&view=waiting')
    expect(parse('view=other').view).toBeNull()
    const entering = withRegisterPanel(waiting, { new: 'income' })
    expect(serializeRegisterAddress(entering).toString()).toBe('project=3&new=income')
    expect(serializeRegisterAddress(withRegisterPanel(entering, { correct: 7 })).toString()).toBe(
      'project=3&correct=7',
    )
    expect(serializeRegisterAddress(withRegisterPanel(entering, {})).toString()).toBe('project=3')
  })

  it('EARS-910: a filter changed by hand leaves figure mode, grouping and sorting do not', () => {
    const figure = parse('figure=expenses&cur=USD&article=none&from=2026-01-01&page=2&op=8')
    expect(figure).toMatchObject({ figure: 'expenses', cur: 'USD' })
    expect(withRegisterView(figure, { group: 'article' })).toMatchObject({
      figure: 'expenses',
      cur: 'USD',
      page: 1,
      op: 8,
    })
    const left = withRegisterFilters(figure, { from: '2026-02-01' })
    expect(left).toMatchObject({ figure: null, cur: null, page: 1, op: 8 })
    expect(left.filters.article).toBe('none')
  })

  it('EARS-910: a filter the figure is not made of takes the address out of figure mode', () => {
    expect(parse('figure=expenses&kind=expense')).toMatchObject({
      figure: null,
      filters: { ...EMPTY_REGISTER_FILTERS, kind: 'expense' },
    })
    expect(parse('figure=spent&project=3').figure).toBeNull()
    expect(parse('figure=runway').invalid).toEqual([{ param: 'figure', value: 'runway' }])
  })

  it('EARS-908: the sources are those of the ledger (spec 338 EARS-316)', () => {
    expect(REGISTER_SOURCES).toEqual(FINANCE_OPERATION_SOURCES)
  })
})
