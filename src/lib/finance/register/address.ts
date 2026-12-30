/**
 * The address of the operations register — spec 736 EARS-908, PURE.
 *
 * Filters, sorting, grouping, page and the open card live in the address. A value
 * that cannot be read is never dropped in silence: it lands in `invalid`, and the
 * register answers it with no rows and the name of the filter. Whether a
 * well-formed id exists is the query's question (`./register.ts`).
 *
 * It imports nothing, so a screen may use it on either side of the wire.
 */
export const REGISTER_KINDS = [
  'expense',
  'income',
  'transfer',
  'conversion',
  'contribution',
  'reimbursement',
] as const
export type RegisterKind = (typeof REGISTER_KINDS)[number]

/** Spec 338 EARS-316 — mirrors `FINANCE_OPERATION_SOURCES`; a unit test pins the two together. */
export const REGISTER_SOURCES = [
  'request',
  'bank_import',
  'hours',
  'manual',
  'backfill',
  'reversal',
] as const
export type RegisterSource = (typeof REGISTER_SOURCES)[number]

/** What the entry form offers (EARS-921); a reimbursement is not entered. */
export const REGISTER_ENTRY_KINDS = [
  'expense',
  'income',
  'transfer',
  'conversion',
  'contribution',
] as const
export type RegisterEntryKind = (typeof REGISTER_ENTRY_KINDS)[number]

export const REGISTER_FIGURES = [
  'spent',
  'expenses',
  'fx-result',
  'provisional',
  'income',
  'contributed',
] as const
export type RegisterFigure = (typeof REGISTER_FIGURES)[number]

export const REGISTER_GROUPS = ['none', 'month', 'article'] as const
export type RegisterGroup = (typeof REGISTER_GROUPS)[number]

export const REGISTER_SORTS = ['date-desc', 'date-asc', 'amount-desc', 'amount-asc'] as const
export type RegisterSort = (typeof REGISTER_SORTS)[number]

export const REGISTER_SIZES = [50, 100, 200] as const
export type RegisterSize = (typeof REGISTER_SIZES)[number]

/** The three lines after the articles (EARS-905): «Без статьи», «Доходы», «Переводы и взносы». */
export const REGISTER_ARTICLE_LINES = ['none', 'income', 'internal'] as const
export type RegisterArticleLine = (typeof REGISTER_ARTICLE_LINES)[number]

export type RegisterFilters = {
  from: string | null
  to: string | null
  kind: RegisterKind | null
  article: number | RegisterArticleLine | null
  project: number | 'none' | null
  product: number | null
  counterparty: number | 'none' | null
  account: number | null
  currency: string | null
  source: RegisterSource | null
  q: string | null
}
export type RegisterFilterName = keyof RegisterFilters

/** A parameter whose value names nothing: the register says so and lists nothing. */
export type RegisterInvalidParam = { param: RegisterFilterName | 'figure' | 'cur'; value: string }

export type RegisterAddress = {
  filters: RegisterFilters
  group: RegisterGroup
  sort: RegisterSort
  page: number
  size: RegisterSize
  /** At most one of the four is set: `correct` wins over `new`, `new` over `op`, `op` over `view`. */
  op: number | null
  new: RegisterEntryKind | null
  correct: number | null
  /** «Ждут проведения» in the place of the list (EARS-925). */
  view: 'waiting' | null
  /** Figure mode (EARS-909); null outside it. */
  figure: RegisterFigure | null
  cur: string | null
  invalid: RegisterInvalidParam[]
}

export const EMPTY_REGISTER_FILTERS: RegisterFilters = {
  from: null,
  to: null,
  kind: null,
  article: null,
  project: null,
  product: null,
  counterparty: null,
  account: null,
  currency: null,
  source: null,
  q: null,
}

export const DEFAULT_REGISTER_ADDRESS: RegisterAddress = {
  filters: EMPTY_REGISTER_FILTERS,
  group: 'month',
  sort: 'date-desc',
  page: 1,
  size: 50,
  op: null,
  new: null,
  correct: null,
  view: null,
  figure: null,
  cur: null,
  invalid: [],
}

const MAX_ID = 2_147_483_647

function idOf(value: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(value)) return null
  const id = Number(value)
  return id <= MAX_ID ? id : null
}

function dateOf(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value &&
    value >= '0001-01-01'
    ? value
    : null
}

/** PostgreSQL text cannot hold U+0000, so such a value cannot be looked for at all. */
const textOf = (value: string): string | null => (value.includes('\u0000') ? null : value)

const oneOf =
  <T extends string>(allowed: readonly T[]) =>
  (value: string): T | null =>
    allowed.find((candidate) => candidate === value) ?? null

/**
 * The filters each figure of EARS-909 is made of. Any other filter set by hand
 * means the list is no longer that figure (EARS-910).
 */
function figureAdmits(figure: RegisterFigure, name: RegisterFilterName): boolean {
  if (name === 'from' || name === 'to') return true
  return (
    figure === 'expenses' && (name === 'project' || name === 'article' || name === 'counterparty')
  )
}

type AddressSource = URLSearchParams | Record<string, string | string[] | undefined>

/** Read an address. Unknown view parameters fall back to their default; filters never do. */
export function parseRegisterAddress(source: AddressSource): RegisterAddress {
  const read = (name: string): string | null => {
    const raw = source instanceof URLSearchParams ? source.get(name) : source[name]
    const value = (Array.isArray(raw) ? raw[0] : raw)?.trim()
    return value === undefined || value === '' ? null : value
  }
  const invalid: RegisterInvalidParam[] = []
  const filter = <T>(
    param: RegisterInvalidParam['param'],
    parse: (value: string) => T | null,
  ): T | null => {
    const value = read(param)
    if (value === null) return null
    const parsed = parse(value)
    if (parsed === null) invalid.push({ param, value })
    return parsed
  }
  const idOr =
    <T extends string>(words: readonly T[]) =>
    (value: string): number | T | null =>
      oneOf(words)(value) ?? idOf(value)

  const filters: RegisterFilters = {
    from: filter('from', dateOf),
    to: filter('to', dateOf),
    kind: filter('kind', oneOf(REGISTER_KINDS)),
    article: filter('article', idOr(REGISTER_ARTICLE_LINES)),
    project: filter('project', idOr(['none'] as const)),
    product: filter('product', idOf),
    counterparty: filter('counterparty', idOr(['none'] as const)),
    account: filter('account', idOf),
    currency: filter('currency', textOf),
    source: filter('source', oneOf(REGISTER_SOURCES)),
    q: filter('q', textOf),
  }

  let figure = filter('figure', oneOf(REGISTER_FIGURES))
  if (figure !== null) {
    const chosen = figure
    const foreign = (Object.keys(filters) as RegisterFilterName[]).some(
      (name) => filters[name] !== null && !figureAdmits(chosen, name),
    )
    if (foreign) figure = null
  }

  const view = <T>(name: string, parse: (value: string) => T | null): T | null => {
    const value = read(name)
    return value === null ? null : parse(value)
  }
  const correct = view('correct', idOf)
  const entry = correct === null ? view('new', oneOf(REGISTER_ENTRY_KINDS)) : null
  const op = correct === null && entry === null ? view('op', idOf) : null
  const size = view('size', idOf)
  return {
    filters,
    group: view('group', oneOf(REGISTER_GROUPS)) ?? DEFAULT_REGISTER_ADDRESS.group,
    sort: view('sort', oneOf(REGISTER_SORTS)) ?? DEFAULT_REGISTER_ADDRESS.sort,
    page: view('page', idOf) ?? 1,
    size: REGISTER_SIZES.find((candidate) => candidate === size) ?? DEFAULT_REGISTER_ADDRESS.size,
    op,
    new: entry,
    correct,
    view:
      correct === null && entry === null && op === null
        ? view('view', oneOf(['waiting'] as const))
        : null,
    figure,
    cur: figure === null ? null : read('cur'),
    invalid,
  }
}

/** Write an address: defaults are left out, and an unread value stays as it was given. */
export function serializeRegisterAddress(address: RegisterAddress): URLSearchParams {
  const params = new URLSearchParams()
  const unread = new Map(address.invalid.map(({ param, value }) => [param as string, value]))
  const set = (name: string, value: string | number | null, byDefault?: string | number) => {
    if (value !== null && value !== byDefault) params.set(name, String(value))
    else if (value === null && unread.has(name)) params.set(name, unread.get(name) as string)
  }
  set('figure', address.figure)
  if (address.figure !== null) set('cur', address.cur)
  for (const name of Object.keys(EMPTY_REGISTER_FILTERS) as RegisterFilterName[]) {
    set(name, address.filters[name])
  }
  set('group', address.group, DEFAULT_REGISTER_ADDRESS.group)
  set('sort', address.sort, DEFAULT_REGISTER_ADDRESS.sort)
  set('page', address.page, 1)
  set('size', address.size, DEFAULT_REGISTER_ADDRESS.size)
  if (address.correct !== null) set('correct', address.correct)
  else if (address.new !== null) set('new', address.new)
  else if (address.op !== null) set('op', address.op)
  else set('view', address.view)
  return params
}

/** What stands beside the list or in its place, and nothing else of the four. */
export function withRegisterPanel(
  address: RegisterAddress,
  panel: Partial<Pick<RegisterAddress, 'op' | 'new' | 'correct' | 'view'>>,
): RegisterAddress {
  return { ...address, op: null, new: null, correct: null, view: null, ...panel }
}

/** A filter changed by hand: first page, and out of figure mode (EARS-910). */
export function withRegisterFilters(
  address: RegisterAddress,
  patch: Partial<RegisterFilters>,
): RegisterAddress {
  return {
    ...address,
    filters: { ...address.filters, ...patch },
    page: 1,
    figure: null,
    cur: null,
    invalid: address.invalid.filter(
      ({ param }) => param !== 'figure' && param !== 'cur' && !(param in patch),
    ),
  }
}

/** Grouping and sorting keep the filters, the open card and figure mode (EARS-910, 915). */
export function withRegisterView(
  address: RegisterAddress,
  patch: Partial<Pick<RegisterAddress, 'group' | 'sort' | 'size'>>,
): RegisterAddress {
  return { ...address, ...patch, page: 1 }
}
