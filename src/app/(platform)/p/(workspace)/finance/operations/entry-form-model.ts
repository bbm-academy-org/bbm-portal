/**
 * The form of an operation as data — spec 736 §B/§C (issue #389), PURE: what is typed,
 * what it says to the finance module, and where a refusal of the module stands.
 *
 * No rule of money, dates or rights is decided here. What is missing is told by the
 * module's own list (`shapeFaults`); this file only reads typed text into its types.
 */
import type { FinanceProductBinding } from '@/lib/finance'
import {
  FIELDS_OF_KIND,
  normalizeValues,
  shapeFaults,
  type GivenValues,
  type OperationField,
  type OperationValues,
} from '@/lib/finance/intake/entry-shape'
import type { RegisterEntryKind } from '@/lib/finance/register/address'

import { formatMoney } from '../reports/budget/budget-view'
import type {
  EnterOperationBody,
  LastOperationBody,
  OperationFieldsBody,
} from '../api/operations/operation-contract'

/** «₽»: the sign the one money format writes after a figure; a code where it has none. */
export const currencySign = (currency: string): string => formatMoney(0n, currency, 0).slice(2)

// ── what the form chooses from ───────────────────────────────────────────────

type Archivable = { id: number; name: string; archived: boolean }
export type EntryOptions = {
  /** The day the register is read as of, Moscow. */
  today: string
  currencies: { code: string; precision: number; archived: boolean }[]
  accounts: (Archivable & { currency: string; balance: string })[]
  purposes: (Archivable & { article: string | null; binding: FinanceProductBinding })[]
  projects: Archivable[]
  products: (Archivable & { projectId: number })[]
  counterparties: { id: number; name: string }[]
  members: { id: number; name: string }[]
}

/** An operation as «Исправить» opens it. */
export type CorrectionView = {
  operationId: number
  kind: RegisterEntryKind
  /** «Расход, 12 декабря 2026». */
  lead: string
  values: OperationValues
  personalFunds: boolean
  /** Shown and not editable (EARS-945). */
  fixed: { label: string; value: string }[]
}

// ── what is typed ────────────────────────────────────────────────────────────

/** Ids are kept as text, as a list of options gives them; '' is «not chosen». */
export type EntryForm = {
  amount: string
  /** The document's currency of an expense; every other kind is in its account's. */
  currency: string
  account: string
  counterAccount: string
  paid: string
  fee: string
  /** Asked for an exchange alone: its fee may be in either of the two currencies. */
  feeCurrency: string
  /**
   * The currency each sum was typed or recorded in, '' while the form showed none. A sum
   * keeps it whatever account is chosen later: 100 000 ₽ never become dollars unsaid.
   */
  amountIn: string
  paidIn: string
  feeIn: string
  /** «c:5» a counterparty, «m:3» a member, «new:Имя» a payee to be added. */
  party: string
  purpose: string
  project: string
  product: string
  date: string
  note: string
  reason: string
}
export type SumControl = 'amount' | 'paid' | 'fee'
export type EntryControl = keyof EntryForm | 'documents'

export const emptyForm = (today: string): EntryForm => ({
  amount: '',
  currency: 'RUB',
  account: '',
  counterAccount: '',
  paid: '',
  fee: '',
  feeCurrency: '',
  amountIn: '',
  paidIn: '',
  feeIn: '',
  party: '',
  purpose: '',
  project: '',
  product: '',
  date: today,
  note: '',
  reason: '',
})

const idText = (id: number | null) => (id === null ? '' : String(id))
const precisionOf = (options: EntryOptions, code: string) =>
  options.currencies.find((one) => one.code === code)?.precision ?? 2

/** «1250,5» for 125050: as a person types it, with no kopecks where there are none. */
export function sumText(amount: bigint | null, precision: number): string {
  if (amount === null) return ''
  const digits = amount.toString().padStart(precision + 1, '0')
  const whole = precision === 0 ? digits : digits.slice(0, -precision)
  const part = precision === 0 ? '' : digits.slice(-precision)
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  if (!/[1-9]/.test(part)) return grouped
  // Two digits as people write money, and more only where they say something.
  return `${grouped},${part.slice(0, 2)}${part.slice(2).replace(/0+$/, '')}`
}

/** What «Исправить» opens with (EARS-945). */
export function correctionForm(
  { kind, values }: Pick<CorrectionView, 'kind' | 'values'>,
  options: EntryOptions,
): EntryForm {
  const text = (amount: bigint | null, code: string | null) =>
    sumText(amount, precisionOf(options, code ?? values.currency))
  return {
    ...emptyForm(options.today),
    amount: text(values.amount, values.currency),
    currency: values.currency,
    account: idText(values.accountId),
    counterAccount: idText(values.counterAccountId),
    paid: text(values.paidAmount, values.paidCurrency),
    fee: text(values.feeAmount, values.feeCurrency),
    feeCurrency: values.feeCurrency ?? '',
    amountIn: values.currency,
    paidIn: values.paidCurrency ?? '',
    feeIn: values.feeCurrency ?? '',
    party:
      kind === 'contribution' && values.memberId !== null
        ? `m:${values.memberId}`
        : values.counterpartyId !== null
          ? `c:${values.counterpartyId}`
          : '',
    purpose: idText(values.purposeId),
    project: idText(values.projectId),
    product: idText(values.productId),
    date: values.occurredOn,
  }
}

// ── what is typed, read ──────────────────────────────────────────────────────

type ReadSum = { amount: bigint | null; fault: string | null }

export function readSum(text: string, precision: number, code: string): ReadSum {
  const plain = text.replace(/[\s\u00a0]/g, '').replace(',', '.')
  if (plain === '') return { amount: null, fault: null }
  if (!/^\d{1,15}(\.\d*)?$/.test(plain)) {
    return { amount: null, fault: 'Введите сумму числом, например 1 250,50.' }
  }
  const [whole, part = ''] = plain.split('.') as [string, string?]
  if (part.length > precision) {
    return {
      amount: null,
      fault:
        precision === 0
          ? `У ${code} нет дробной части.`
          : `После запятой у ${code} не больше ${precision} знаков.`,
    }
  }
  return { amount: BigInt(whole + part.padEnd(precision, '0')), fault: null }
}

type Recorded = Pick<CorrectionView, 'values' | 'personalFunds'>

/**
 * The currency a sum of the form is in; null while nothing on the form says. The one answer
 * for the sign beside the number and for what is sent: nothing else may decide either.
 */
export function unitOf(
  kind: RegisterEntryKind,
  control: SumControl,
  form: EntryForm,
  options: EntryOptions,
  correction: Recorded | null = null,
): string | null {
  const currencyOf = (id: string) =>
    options.accounts.find((one) => String(one.id) === id)?.currency ?? null
  const from = currencyOf(form.account)
  const to = currencyOf(form.counterAccount)
  const charged = chargedCurrency(form, options, correction?.values ?? null)
  if (control === 'amount') return kind === 'expense' ? form.currency : from
  if (control === 'paid') {
    if (kind === 'conversion') return to
    return kind === 'expense' && charged !== form.currency ? charged : null
  }
  if (kind === 'conversion') {
    // What was typed keeps its currency while an account has it; an empty field, the chosen one.
    const typedIn = form.fee.trim() === '' ? '' : form.feeIn
    return [typedIn, form.feeCurrency].find((one) => one !== '' && [from, to].includes(one)) ?? from
  }
  // A member's own payment has no account: its fee is in the currency it was recorded in.
  if (kind === 'expense') return charged ?? (correction?.personalFunds ? form.currency : null)
  return from
}

const SUMS: readonly { control: SumControl; field: OperationField; was: string; it: string }[] = [
  { control: 'amount', field: 'amount', was: 'Сумма была', it: 'сумму' },
  { control: 'paid', field: 'paidAmount', was: 'Сумма была', it: 'сумму' },
  { control: 'fee', field: 'feeAmount', was: 'Комиссия была', it: 'её' },
]
const inOf = (control: SumControl) => `${control}In` as const

/** The sums whose account is now in another currency than they were typed in. */
export function unitFaults(
  kind: RegisterEntryKind,
  form: EntryForm,
  options: EntryOptions,
  correction: Recorded | null = null,
): { control: SumControl; message: string }[] {
  return SUMS.flatMap(({ control, field, was, it }) => {
    const before = form[inOf(control)]
    const now = unitOf(kind, control, form, options, correction)
    if (!FIELDS_OF_KIND[kind].includes(field) || form[control].trim() === '') return []
    if (before === '' || now === null || before === now) return []
    const [old, sign] = [currencySign(before), currencySign(now)]
    return [{ control, message: `${was} в ${old}, а счёт в ${sign}. Впишите ${it} в ${sign}.` }]
  })
}

/** A sum typed before any currency was shown takes the first one the form comes to show. */
export function adoptUnits(
  kind: RegisterEntryKind,
  form: EntryForm,
  options: EntryOptions,
  correction: Recorded | null = null,
): Partial<EntryForm> {
  return Object.fromEntries(
    SUMS.flatMap(({ control }) => {
      const now = unitOf(kind, control, form, options, correction)
      const open = form[control].trim() !== '' && form[inOf(control)] === '' && now !== null
      return open ? [[inOf(control), now]] : []
    }),
  )
}

/** A typed sum as it was understood (EARS-931): `14200` is written 14 200, `1,250` is 1,25. */
export function understood(
  text: string,
  unit: string | null,
  options: EntryOptions,
): { text: string; fault: string | null } {
  // With no currency yet nothing limits the digits after the comma.
  const precision = unit === null ? 18 : precisionOf(options, unit)
  const { amount, fault } = readSum(text, precision, unit === null ? '' : currencySign(unit))
  return { text: amount === null ? text : sumText(amount, precision), fault }
}

/** Everything the form holds, a sum by its number: `14200` and 14 200 are one form (EARS-931). */
export function heldBy(form: EntryForm): string {
  const plain = (text: string) =>
    text
      .replace(/\s/g, '')
      .replace(',', '.')
      .replace(/(\.\d*?)0+$/, '$1')
      .replace(/\.$/, '')
  return JSON.stringify({
    ...form,
    amount: plain(form.amount),
    paid: plain(form.paid),
    fee: plain(form.fee),
  })
}

/** The fields the last operation filled that still hold what it gave (EARS-932). */
export function stillFilled(
  form: EntryForm,
  by: Partial<Record<FilledControl, string>>,
): Partial<Record<FilledControl, string>> {
  return Object.fromEntries(
    Object.entries(by).filter(([name, value]) => form[name as FilledControl] === value),
  )
}

export type FormFault = { control: EntryControl | null; message: string }
export type ReadForm = {
  values: GivenValues
  /** A payee typed in, not picked. */
  counterpartyName: string | undefined
  faults: FormFault[]
}

/** The currency an expense is charged in; the other kinds have no second one to ask. */
export function chargedCurrency(
  form: Pick<EntryForm, 'account'>,
  options: EntryOptions,
  recorded: OperationValues | null,
): string | null {
  const account = options.accounts.find(({ id }) => String(id) === form.account)
  // A member's own payment names no account, and keeps the currency it was recorded in.
  return account?.currency ?? recorded?.paidCurrency ?? null
}

/** Where a field of the module stands on the form of this kind. */
export function controlOf(kind: RegisterEntryKind, field: string | null): EntryControl | null {
  switch (field) {
    case 'occurredOn':
      return 'date'
    case 'accountId':
      return 'account'
    case 'counterAccountId':
      return 'counterAccount'
    case 'amount':
      return 'amount'
    case 'currency':
      // The currency of these is their account's: that is what a person can change.
      return kind === 'expense' ? 'amount' : 'account'
    case 'paidAmount':
      return 'paid'
    case 'paidCurrency':
      return kind === 'conversion' ? 'counterAccount' : 'paid'
    case 'feeAmount':
    case 'feeCurrency':
      return 'fee'
    case 'purposeId':
      return 'purpose'
    case 'projectId':
      return 'project'
    case 'productId':
      return 'product'
    case 'counterpartyId':
    case 'memberId':
      return 'party'
    case 'documentIds':
      return 'documents'
    case 'reason':
      return 'reason'
    default:
      return null
  }
}

export function readForm(
  kind: RegisterEntryKind,
  form: EntryForm,
  options: EntryOptions,
  correction: Recorded | null = null,
): ReadForm {
  const has = (field: OperationField) => FIELDS_OF_KIND[kind].includes(field)
  const id = (field: OperationField, text: string) =>
    has(field) && text !== '' ? Number(text) : null
  const faults: FormFault[] = []
  const sum = (control: SumControl, code: string) => {
    const { amount, fault } = readSum(form[control], precisionOf(options, code), currencySign(code))
    if (fault !== null) faults.push({ control, message: fault })
    return amount
  }
  const unit = (control: SumControl) => unitOf(kind, control, form, options, correction)
  faults.push(...unitFaults(kind, form, options, correction))
  // With no account chosen yet the module asks for the account, not for its currency.
  const currency = unit('amount') ?? 'RUB'
  const second = unit('paid')
  const paid = second === null ? null : sum('paid', second)
  const feeCurrency = unit('fee') ?? currency
  const fee = has('feeAmount') ? sum('fee', feeCurrency) : null
  const [party, name] = [form.party.slice(0, 2), form.party.slice(4)]

  const values: GivenValues = normalizeValues({
    occurredOn: form.date === '' ? null : form.date,
    accountId: id('accountId', form.account),
    counterAccountId: id('counterAccountId', form.counterAccount),
    amount: sum('amount', currency),
    currency,
    paidAmount: paid,
    paidCurrency: paid === null ? null : second,
    feeAmount: fee,
    feeCurrency: fee === null ? null : feeCurrency,
    purposeId: id('purposeId', form.purpose),
    projectId: id('projectId', form.project),
    productId: id('productId', form.product),
    counterpartyId: party === 'c:' && has('counterpartyId') ? Number(form.party.slice(2)) : null,
    memberId: party === 'm:' && has('memberId') ? Number(form.party.slice(2)) : null,
  })
  const counterpartyName =
    form.party.startsWith('new:') && has('counterpartyId') ? name.trim() : undefined

  const kept = new Set(
    correction === null
      ? []
      : FIELDS_OF_KIND[kind].filter((field) => values[field] === correction.values[field]),
  )
  for (const { field, message } of shapeFaults(kind, values, {
    kept,
    personalFunds: correction?.personalFunds ?? false,
  })) {
    // The payee being added has no id yet, and an unread sum has its own words already.
    if (field === 'memberId' && counterpartyName !== undefined) continue
    const control = controlOf(kind, field)
    if (faults.some((one) => one.control === control)) continue
    faults.push({ control, message })
  }
  return { values, counterpartyName, faults }
}

const wire = (values: Partial<GivenValues>): OperationFieldsBody =>
  Object.fromEntries(
    Object.entries(values).map(([field, value]) => [
      field,
      typeof value === 'bigint' ? value.toString() : value,
    ]),
  )

export function entryBody(
  kind: RegisterEntryKind,
  { values, counterpartyName }: ReadForm,
  rest: Pick<EnterOperationBody, 'entryKey' | 'documentIds' | 'confirmSimilar'> & { note: string },
): EnterOperationBody {
  const asked = Object.fromEntries(FIELDS_OF_KIND[kind].map((field) => [field, values[field]]))
  return {
    ...rest,
    kind,
    note: rest.note.trim() || null,
    values: wire(asked),
    ...(counterpartyName === undefined ? {} : { counterpartyName }),
  }
}

/** Only what differs from the operation as it was posted: the rest is copied (EARS-946). */
export function changesOf(
  { kind, values: recorded }: Pick<CorrectionView, 'kind' | 'values'>,
  { values, counterpartyName }: ReadForm,
): { changes: OperationFieldsBody; counterpartyName?: string } {
  const changed = FIELDS_OF_KIND[kind].filter(
    (field) =>
      values[field] !== recorded[field] &&
      !(field === 'counterpartyId' && counterpartyName !== undefined),
  )
  return {
    changes: wire(Object.fromEntries(changed.map((field) => [field, values[field]]))),
    ...(counterpartyName === undefined ? {} : { counterpartyName }),
  }
}

// ── the parts of the form ────────────────────────────────────────────────────

/** A product is asked where the purpose takes one, and stays while one is recorded. */
export function productAsked(form: EntryForm, options: EntryOptions): boolean {
  if (form.product !== '') return true
  const purpose = options.purposes.find(({ id }) => String(id) === form.purpose)
  if (purpose === undefined || purpose.binding === 'forbidden') return false
  return (
    purpose.binding === 'required' ||
    options.products.some((one) => !one.archived && String(one.projectId) === form.project)
  )
}

/** «81,9 ₽ за 1 $»: the rate of an exchange as its two sums make it, the dearer unit as one. */
export function rateOf(
  from: { amount: bigint; code: string; precision: number },
  to: { amount: bigint; code: string; precision: number },
): { rate: string; per: string; of: string } | null {
  if (from.amount <= 0n || to.amount <= 0n) return null
  const major = ({ amount, precision }: typeof from) => Number(amount) / 10 ** precision
  const [many, one] = major(from) >= major(to) ? [from, to] : [to, from]
  return {
    rate: (major(many) / major(one)).toLocaleString('ru-RU', { maximumFractionDigits: 4 }),
    per: one.code,
    of: many.code,
  }
}

const FILLED = ['purpose', 'project', 'account', 'product'] as const
export type FilledControl = (typeof FILLED)[number]
const FILLED_WORDS: Record<FilledControl, string> = {
  purpose: 'назначение',
  project: 'проект',
  account: 'счёт',
  product: 'продукт',
}

/**
 * The empty fields the last operation with a payee may fill (EARS-932). A field that holds
 * anything is never touched, and an account that would change the currency of a sum already
 * typed is left for the person to choose.
 */
export function fillFrom(
  kind: RegisterEntryKind,
  form: EntryForm,
  last: NonNullable<LastOperationBody>,
  options: EntryOptions,
): Partial<Record<FilledControl, string>> {
  const { accountId, purposeId, projectId, productId } = last.values
  const given: Record<FilledControl, [OperationField, number | null]> = {
    purpose: ['purposeId', purposeId],
    project: ['projectId', projectId],
    account: ['accountId', accountId],
    product: ['productId', productId],
  }
  const filled = Object.fromEntries(
    FILLED.filter((control) => {
      const [field, id] = given[control]
      return FIELDS_OF_KIND[kind].includes(field) && form[control] === '' && id !== null
    }).map((control) => [control, String(given[control][1])]),
  ) as Partial<Record<FilledControl, string>>
  if (filled.account !== undefined) {
    // A sum typed before the form showed a currency is taken for roubles here: another
    // currency is for the person to choose, with the sum in sight.
    const presumed = { ...form }
    for (const { control } of SUMS) presumed[inOf(control)] ||= 'RUB'
    const before = new Set(unitFaults(kind, presumed, options).map(({ control }) => control))
    const after = unitFaults(kind, { ...presumed, account: filled.account }, options)
    if (after.some(({ control }) => !before.has(control))) delete filled.account
  }
  // A product belongs to the project of that operation and to no other.
  const project = filled.project ?? form.project
  if (filled.product !== undefined && project !== idText(projectId)) delete filled.product
  return filled
}

/** Another payee takes back what the one before had filled and nobody has changed since. */
export function unfill(
  form: EntryForm,
  by: Partial<Record<FilledControl, string>>,
): Partial<Record<FilledControl, string>> {
  return Object.fromEntries(
    FILLED.filter((control) => by[control] !== undefined && form[control] === by[control]).map(
      (control) => [control, ''],
    ),
  )
}

/** «назначение, проект и счёт». */
export function filledWords(filled: Partial<Record<FilledControl, string>>): string | null {
  const words = FILLED.filter((control) => filled[control] !== undefined).map(
    (control) => FILLED_WORDS[control],
  )
  return words.length < 2
    ? (words[0] ?? null)
    : `${words.slice(0, -1).join(', ')} и ${words[words.length - 1]}`
}
