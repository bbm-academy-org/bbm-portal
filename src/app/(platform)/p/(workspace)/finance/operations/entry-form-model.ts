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

import type {
  EnterOperationBody,
  LastOperationBody,
  OperationFieldsBody,
} from '../api/operations/operation-contract'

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
  /** «c:5» a counterparty, «m:3» a member, «new:Имя» a payee to be added. */
  party: string
  purpose: string
  project: string
  product: string
  date: string
  note: string
  reason: string
}
export type EntryControl = keyof EntryForm | 'documents'

export const emptyForm = (today: string): EntryForm => ({
  amount: '',
  currency: 'RUB',
  account: '',
  counterAccount: '',
  paid: '',
  fee: '',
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
  return /[1-9]/.test(part) ? `${grouped},${part}` : grouped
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
  correction: Pick<CorrectionView, 'values' | 'personalFunds'> | null = null,
): ReadForm {
  const has = (field: OperationField) => FIELDS_OF_KIND[kind].includes(field)
  const id = (field: OperationField, text: string) =>
    has(field) && text !== '' ? Number(text) : null
  const faults: FormFault[] = []
  const sum = (control: 'amount' | 'paid' | 'fee', code: string) => {
    const { amount, fault } = readSum(form[control], precisionOf(options, code), code)
    if (fault !== null) faults.push({ control, message: fault })
    return amount
  }
  const accountOf = (text: string) => options.accounts.find((one) => String(one.id) === text)
  const account = accountOf(form.account)
  const charged = chargedCurrency(form, options, correction?.values ?? null)
  // With no account chosen yet the module asks for the account, not for its currency.
  const currency = kind === 'expense' ? form.currency : (account?.currency ?? 'RUB')
  const second =
    kind === 'conversion'
      ? (accountOf(form.counterAccount)?.currency ?? null)
      : kind === 'expense' && charged !== currency
        ? charged
        : null
  const paid = second === null ? null : sum('paid', second)
  const feeCurrency =
    kind === 'conversion' && [currency, second].includes(form.feeCurrency)
      ? form.feeCurrency
      : kind === 'expense'
        ? (charged ?? currency)
        : currency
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
 * The empty fields the last operation with a payee may fill (EARS-932). A field the person
 * has filled is never touched; one this act filled before follows the new payee.
 */
export function fillFrom(
  kind: RegisterEntryKind,
  form: EntryForm,
  last: NonNullable<LastOperationBody>,
  before: Partial<Record<FilledControl, string>>,
): Partial<Record<FilledControl, string>> {
  const { accountId, purposeId, projectId, productId } = last.values
  const given: Record<FilledControl, number | null> = {
    purpose: purposeId,
    project: projectId,
    account: accountId,
    product: productId,
  }
  const asked: Record<FilledControl, OperationField> = {
    purpose: 'purposeId',
    project: 'projectId',
    account: 'accountId',
    product: 'productId',
  }
  const open = (control: FilledControl) =>
    FIELDS_OF_KIND[kind].includes(asked[control]) &&
    (form[control] === '' || form[control] === before[control])
  const filled = Object.fromEntries(
    FILLED.filter((control) => open(control) && given[control] !== null).map((control) => [
      control,
      String(given[control]),
    ]),
  ) as Partial<Record<FilledControl, string>>
  // A product belongs to the project of that operation and to no other.
  const project = filled.project ?? form.project
  if (filled.product !== undefined && project !== idText(projectId)) delete filled.product
  return filled
}

/** «Назначение, проект и счёт». */
export function filledWords(filled: Partial<Record<FilledControl, string>>): string | null {
  const words = FILLED.filter((control) => filled[control] !== undefined).map(
    (control) => FILLED_WORDS[control],
  )
  if (words.length === 0) return null
  const list =
    words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} и ${words[words.length - 1]}`
  return `${list[0]!.toUpperCase()}${list.slice(1)}`
}
