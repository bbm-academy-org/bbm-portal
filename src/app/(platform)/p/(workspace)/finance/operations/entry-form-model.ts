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

/** A number and the currency it was typed or recorded in: one value, never one without the other. */
type Sum = {
  text: string
  /** '' only for what was typed before the form had a currency to show. */
  unit: string
}
/**
 * A sum of the form (EARS-932). `text` and `unit` are what is shown and what is sent; the
 * unit is given with the number and only a person replaces it (`saidIn`). Where the form comes to be
 * in another currency, the sum leaves the field for `held` and the field, empty, asks: an
 * empty field cannot be sent, whatever keys are pressed in it.
 */
export type TypedSum = Sum & { held: Sum | null }
export const NO_SUM: TypedSum = { text: '', unit: '', held: null }
const sumIn = (text: string, unit: string): TypedSum =>
  text === '' ? NO_SUM : { text, unit, held: null }

/** Ids are kept as text, as a list of options gives them; '' is «not chosen». */
export type EntryForm = {
  amount: TypedSum
  /** The document's currency of an expense; every other kind is in its account's. */
  currency: string
  account: string
  counterAccount: string
  paid: TypedSum
  fee: TypedSum
  /** Asked for an exchange alone: its fee may be in either of the two currencies. */
  feeCurrency: string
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
  amount: NO_SUM,
  currency: 'RUB',
  account: '',
  counterAccount: '',
  paid: NO_SUM,
  fee: NO_SUM,
  feeCurrency: '',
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

/** «1 250,50 ₽»: a sum of the module in the words of the form. */
export const sumWords = (amount: bigint, code: string, options: EntryOptions): string =>
  `${sumText(amount, precisionOf(options, code))} ${currencySign(code)}`

/** What «Исправить» opens with (EARS-945). */
export function correctionForm(
  { kind, values }: Pick<CorrectionView, 'kind' | 'values'>,
  options: EntryOptions,
): EntryForm {
  const recorded = (amount: bigint | null, code: string | null) =>
    amount === null || code === null
      ? NO_SUM
      : sumIn(sumText(amount, precisionOf(options, code)), code)
  return {
    ...emptyForm(options.today),
    amount: recorded(values.amount, values.currency),
    currency: values.currency,
    account: idText(values.accountId),
    counterAccount: idText(values.counterAccountId),
    paid: recorded(values.paidAmount, values.paidCurrency),
    fee: recorded(values.feeAmount, values.feeCurrency),
    feeCurrency: values.feeCurrency ?? '',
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
 * The currency the form asks a sum in; null while nothing on it says. What is typed next
 * is in it, and a sum already there that is in another one has to leave (`settle`).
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
    // A fee keeps its currency while an account has it, in the field or held; an empty
    // field that holds none is in the chosen one.
    const { text, unit, held } = form.fee
    const wanted = [
      text === '' ? '' : unit,
      text === '' ? (held?.unit ?? '') : '',
      form.feeCurrency,
    ]
    return wanted.find((one) => one !== '' && [from, to].includes(one)) ?? from
  }
  // A member's own payment has no account: its fee is in the currency it was recorded in.
  if (kind === 'expense') return charged ?? (correction?.personalFunds ? form.currency : null)
  return from
}

export const SUM_CONTROLS = ['amount', 'paid', 'fee'] as const satisfies readonly SumControl[]
const FIELD_OF_SUM: Record<SumControl, OperationField> = {
  amount: 'amount',
  paid: 'paidAmount',
  fee: 'feeAmount',
}

/** The currency beside a number: its own; beside an empty field, the one asked for. */
export const shownUnit = (sum: TypedSum, asked: string | null): string | null =>
  sum.text === '' || sum.unit === '' ? asked : sum.unit

/** What is typed into a sum: more of the same number, or a new one in the currency asked for. */
export function typeInto(sum: TypedSum, text: string, asked: string | null): TypedSum {
  if (text.trim() === '') return { text: '', unit: '', held: sum.held }
  return { ...sum, text, unit: sum.text === '' ? (asked ?? '') : sum.unit }
}

/**
 * The one act that gives a number another currency: a person says, in the list that belongs
 * to the sum, what it is in. It answers for a sum that had to leave its field as well.
 */
export const saidIn = (sum: TypedSum, unit: string): TypedSum =>
  sum.text === '' && sum.held === null
    ? sum
    : { text: sum.text === '' ? sum.held!.text : sum.text, unit, held: null }

/**
 * The sums after anything that may change what currency they are asked in: one in another
 * currency leaves its field and is held, a held one comes back with its own, and one typed
 * before there was any currency takes the first. Only what changes is returned.
 */
export function settle(
  kind: RegisterEntryKind,
  form: EntryForm,
  options: EntryOptions,
  correction: Recorded | null = null,
): Partial<Record<SumControl, TypedSum>> {
  const settled = (control: SumControl): TypedSum => {
    const sum = form[control]
    if (!FIELDS_OF_KIND[kind].includes(FIELD_OF_SUM[control])) return sum
    const asked = unitOf(kind, control, form, options, correction)
    if (sum.text !== '') {
      if (asked === null || sum.unit === asked) return sum
      const { text, unit, held } = sum
      if (unit === '') return { ...sum, unit: asked }
      const read = understood({ text, unit }, options)
      // What is no number is no sum, and does not take the place of the one held.
      const leaves = read.fault !== null && held !== null ? held : { text: read.text, unit }
      return leaves.unit === asked
        ? { ...leaves, held: null }
        : { text: '', unit: '', held: leaves }
    }
    const back = sum.held !== null && (asked === null || asked === sum.held.unit)
    return back ? { ...sum.held!, held: null } : sum
  }
  return Object.fromEntries(
    SUM_CONTROLS.map((control) => [control, settled(control)] as const).filter(
      ([control, sum]) => sum !== form[control],
    ),
  )
}

/** The words of an empty field that a sum in another currency had to leave; null where none did. */
export function askedAgain(
  kind: RegisterEntryKind,
  control: SumControl,
  form: EntryForm,
  options: EntryOptions,
  correction: Recorded | null = null,
): string | null {
  if (!FIELDS_OF_KIND[kind].includes(FIELD_OF_SUM[control])) return null
  const { text, held } = form[control]
  const asked = unitOf(kind, control, form, options, correction)
  if (text !== '' || held === null || asked === null) return null
  const sign = currencySign(asked)
  // Of an expense the sum is the document's; so is the fee of a member's own payment.
  const ofDocument =
    kind === 'expense' &&
    (control === 'amount' ||
      (control === 'fee' && chargedCurrency(form, options, correction?.values ?? null) === null))
  return (
    `Было ${held.text} ${currencySign(held.unit)}, а ${ofDocument ? 'документ' : 'счёт'} в ${sign}. ` +
    `Впишите ${control === 'fee' ? 'комиссию' : 'сумму'} в ${sign}.`
  )
}

/** A typed sum as it was understood (EARS-931): `14200` is written 14 200, `1,250` is 1,25. */
export function understood(
  { text, unit }: Sum,
  options: EntryOptions,
): { text: string; fault: string | null } {
  // With no currency yet nothing limits the digits after the comma.
  const precision = unit === '' ? 18 : precisionOf(options, unit)
  const { amount, fault } = readSum(text, precision, unit === '' ? '' : currencySign(unit))
  return { text: amount === null ? text : sumText(amount, precision), fault }
}

/** Everything the form holds, a sum by its number: `14200` and 14 200 are one form (EARS-931). */
export function heldBy(form: EntryForm): string {
  const plain = ({ text, unit }: Sum) =>
    `${text
      .replace(/\s/g, '')
      .replace(',', '.')
      .replace(/(\.\d*?)0+$/, '$1')
      .replace(/\.$/, '')} ${unit}`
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
  for (const control of SUM_CONTROLS) {
    const message = askedAgain(kind, control, form, options, correction)
    if (message !== null) faults.push({ control, message })
  }
  /** The number and the currency, both from the one value (EARS-932). */
  const sum = (control: SumControl): { amount: bigint | null; code: string } => {
    const { text, unit } = form[control]
    // With no account chosen yet the module asks for the account, not for its currency.
    const code = unit || (unitOf(kind, control, form, options, correction) ?? 'RUB')
    const { amount, fault } = readSum(text, precisionOf(options, code), currencySign(code))
    if (fault !== null) faults.push({ control, message: fault })
    return { amount, code }
  }
  const none = { amount: null, code: '' }
  const amount = sum('amount')
  const paid = unitOf(kind, 'paid', form, options, correction) === null ? none : sum('paid')
  const fee = has('feeAmount') ? sum('fee') : none
  const [party, name] = [form.party.slice(0, 2), form.party.slice(4)]

  const values: GivenValues = normalizeValues({
    occurredOn: form.date === '' ? null : form.date,
    accountId: id('accountId', form.account),
    counterAccountId: id('counterAccountId', form.counterAccount),
    amount: amount.amount,
    currency: amount.code,
    paidAmount: paid.amount,
    paidCurrency: paid.amount === null ? null : paid.code,
    feeAmount: fee.amount,
    feeCurrency: fee.amount === null ? null : fee.code,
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
    for (const control of SUM_CONTROLS) {
      const sum = form[control]
      if (sum.text !== '' && sum.unit === '') presumed[control] = { ...sum, unit: 'RUB' }
    }
    const moved = settle(kind, { ...presumed, account: filled.account }, options)
    const leaves = SUM_CONTROLS.some(
      (control) => presumed[control].text !== '' && moved[control]?.text === '',
    )
    if (leaves) delete filled.account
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
