/**
 * The intake handlers — create, edit, transition, list (spec
 * `docs/specs/339-ledger-intake.md` §B/§H, issue #381).
 *
 * **Every source lands here.** A request, a manual entry, a backfill row and a
 * bank-statement line are the SAME write through the same validation, the same
 * duplicate check and the same status machine; what differs between them is one
 * producer row in `./sources.ts` (EARS-525). There is deliberately no
 * `createRequest` / `createBackfillRow` pair in this file: two entry points is
 * how «only intake items post» stops being true.
 *
 * **The gate lives here, not on the route** (EARS-501, spec 311 EARS-405): a
 * surface that forgets to check is a bug, not a hole. Which gate applies is a
 * property of the ACT, and the three are the ones #380 shipped —
 * `assertFinanceIntakeAccess` for filling the intake (with the EARS-502
 * own-request carve-out), `assertFinanceLedgerAccess` for the approve role's
 * decisions. No fourth guard is invented here.
 *
 * **What this file deliberately does not do.** Posting, including its document
 * gate, lives in `./posting.ts` (EARS-505/506); document lifecycle lives in
 * `../documents/` (#382), and request-flow acts belong to #386.
 * `approved → posted` is a transition the machine knows, but this generic
 * transition function refuses it by name so nobody can advance the status
 * without recording the operation atomically.
 */
import { and, eq, inArray, not } from 'drizzle-orm'

import { findMemberByEmail } from '@/lib/member'
import {
  financeIntakeItem,
  FINANCE_INTAKE_KINDS,
  FINANCE_INTAKE_SOURCES,
  type FinanceIntakeKind,
  type FinanceIntakeSource,
  type FinanceIntakeStatus,
} from '@/lib/platform/db/schema/finance/finance-intake-item'
import { getPlatformDb } from '@/lib/platform/db/client'
import { platformTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { assertNoPendingPurposeProposal, assertRequestPurposeReady } from '../purpose-proposals'
import {
  assertFinanceIntakeAccess,
  assertFinanceLedgerAccess,
  financeAuditContext,
  holdsFinanceFlowRole,
  FINANCE_APPROVE_ROLE,
  FINANCE_ENTRY_ROLE,
  type FinanceActor,
} from '../core/actor'
import { FinanceAccessRefusal, financeMemberRecordRefusal, FinanceRefusal } from '../core/errors'
import { assertIntakeAccountPlacement, assertIntakeSettlement } from './account-placement'
import { contributionItemRefusal } from './contribution'
import {
  resolveIntakeProducer,
  resolveIntakeSourceRef,
  type FinanceIntakeNaturalKey,
} from './sources'
import {
  assertIntakeTransition,
  planIntakeEdit,
  type FinanceIntakeTransitionAct,
  type FinanceIntakeTransition,
} from './status'

/** An intake item as the module hands it out. Column names, not row internals. */
export type FinanceIntakeItemView = {
  id: number
  source: FinanceIntakeSource
  sourceRef: string | null
  kind: FinanceIntakeKind
  status: FinanceIntakeStatus
  /** Null while an unposted pre-spend request has no money date yet (EARS-533). */
  occurredOn: string | null
  accountId: number | null
  counterAccountId: number | null
  amount: bigint
  currency: string
  paidAmount: bigint | null
  paidCurrency: string | null
  feeAmount: bigint | null
  feeCurrency: string | null
  purposeId: number | null
  projectId: number
  productId: number | null
  counterpartyId: number | null
  memberId: number | null
  note: string | null
  alreadyPaid: boolean
  personalFunds: boolean
  createdBy: number
  /**
   * WHEN THE REQUEST WAS FILED — the audit column `0016` added, and the one
   * thing the board calls «Подана» (#517). It is stamped by
   * `core.audit_columns_stamp()` and immutable afterwards; for the 47
   * reconstructed rows migration `0017` set it from the Mattermost post's own
   * instant, so it is the FILING moment rather than the import's clock.
   */
  createdAt: Date
  updatedAt: Date
  updatedBy: number | null
  /** What the SOURCE said, structured (#517). Immutable after submit (EARS-555). */
  provenance: Record<string, string> | null
  decidedBy: number | null
  decidedAt: Date | null
  refusalReason: string | null
  postedBy: number | null
  postedAt: Date | null
  operationId: number | null
  /** The `personal_funds` item this reimbursement settles (EARS-528/544). */
  settlesItemId: number | null
  /** The key the entry form was opened with (spec 736 EARS-927). */
  entryKey: string | null
  /**
   * Closed because its operation was reversed (spec 736 EARS-944): it reads «закрыта
   * после сторно» and never as refused, though `status` is `refused`.
   */
  closedByReversal: boolean
}

/**
 * EARS-504's refusal, and the reason it is its own class: the clause is «refuse
 * that item and answer with the existing one». A bare message cannot be answered
 * with — a bulk caller has to POINT at the original to report the skipped line —
 * so the existing item rides on the error itself.
 */
export class FinanceIntakeDuplicate extends FinanceRefusal {
  readonly existing: FinanceIntakeItemView

  constructor(
    existing: FinanceIntakeItemView,
    message = `Позиция с source = «${existing.source}» и source_ref = «${existing.sourceRef}» уже есть ` +
      `в приёмке — это заявка #${existing.id} в статусе «${existing.status}» (EARS-504). ` +
      'Повторный разбор той же истории ничего не проводит второй раз.',
  ) {
    super(message)
    this.name = 'FinanceIntakeDuplicate'
    this.existing = existing
  }
}

/**
 * THE SAME REFUSAL, SAID TO A PERSON (#525 review N2).
 *
 * The default text above is written for a backfill or a bank import — it names
 * `source_ref` and the existing item's number and status, which is exactly what
 * a re-run of a history needs. A member filing through the form is not
 * re-running anything, and the request holding the link may be someone else's,
 * which a member with the «мои» scope may not see. So the number is named only
 * to the member who filed that request, and its status to no one: the member
 * already sees their own request's status on the board.
 */
export function sourceRefTakenMessage(
  existing: Pick<FinanceIntakeItemView, 'id' | 'createdBy'>,
  actorMemberId: number,
): string {
  return existing.createdBy === actorMemberId
    ? `Эта ссылка на источник уже указана в вашей заявке №${existing.id}: одна ссылка — ` +
        'одна заявка. Откройте ту заявку или подайте эту без ссылки.'
    : 'Эта ссылка на источник уже указана в другой заявке: одна ссылка — одна заявка. ' +
        'Подайте заявку без ссылки, а источник опишите в комментарии.'
}

/**
 * The race behind EARS-504: two arrivals both pass the read in `createIntakeItem`
 * and the second insert hits `finance_intake_item_source_ref_unique`. Recognised
 * by SQLSTATE and constraint name through the driver's `cause` chain, so any
 * other unique violation (the operation link, say) still surfaces as itself.
 */
export function isSourceRefCollision(error: unknown): boolean {
  const node = error as { code?: unknown; constraint?: unknown; cause?: unknown } | undefined
  if (node === null || typeof node !== 'object') return false
  if (node.code === '23505') return node.constraint === 'finance_intake_item_source_ref_unique'
  return node.cause === undefined ? false : isSourceRefCollision(node.cause)
}

export type CreateIntakeItemInput = {
  source: FinanceIntakeSource
  kind: FinanceIntakeKind
  /** Omitted (or null) only by a pre-spend request — EARS-533. */
  occurredOn?: string | null
  amount: bigint
  currency: string
  projectId: number
  accountId?: number | null
  counterAccountId?: number | null
  paidAmount?: bigint | null
  paidCurrency?: string | null
  feeAmount?: bigint | null
  feeCurrency?: string | null
  purposeId?: number | null
  productId?: number | null
  counterpartyId?: number | null
  memberId?: number | null
  note?: string | null
  alreadyPaid?: boolean
  personalFunds?: boolean
  /** EARS-528: the posted `personal_funds` item a reimbursement transfer settles. */
  settlesItemId?: number | null
  /** EARS-503 ref material — what the producer composes the ref from. */
  sourceRef?: string | null
  documentNumber?: string | null
  mattermostPostId?: string | null
  natural?: FinanceIntakeNaturalKey
}

/** The generic public intake door owns machine/direct sources, never member requests. */
export type CreateDirectIntakeItemInput = Omit<CreateIntakeItemInput, 'source'> & {
  source: Exclude<FinanceIntakeSource, 'request'>
}

export type CreateIntakeItemOptions = {
  /** Source-specific checks that must see the same transaction as the insert. */
  validate?: (tx: PlatformTx) => Promise<void>
}

type PublicRequestGuard = Readonly<{ facade: string; ears: 508 | 510 }>

/** The keys an intake line accepts — and the ONLY ones (the `operations.ts` habit). */
const CREATE_INPUT_KEYS = new Set([
  'source',
  'kind',
  'occurredOn',
  'amount',
  'currency',
  'projectId',
  'accountId',
  'counterAccountId',
  'paidAmount',
  'paidCurrency',
  'feeAmount',
  'feeCurrency',
  'purposeId',
  'productId',
  'counterpartyId',
  'memberId',
  'note',
  'alreadyPaid',
  'personalFunds',
  'settlesItemId',
  'sourceRef',
  'documentNumber',
  'mattermostPostId',
  'natural',
])

/** The fields an edit may name. Status is NOT one: a status moves by an act. */
export type EditIntakeItemPatch = Partial<
  Pick<
    CreateIntakeItemInput,
    | 'kind'
    | 'occurredOn'
    | 'accountId'
    | 'counterAccountId'
    | 'amount'
    | 'currency'
    | 'paidAmount'
    | 'paidCurrency'
    | 'feeAmount'
    | 'feeCurrency'
    | 'purposeId'
    | 'projectId'
    | 'productId'
    | 'counterpartyId'
    | 'memberId'
    | 'note'
    | 'alreadyPaid'
    | 'personalFunds'
  >
>

const EDIT_PATCH_KEYS = new Set([
  'kind',
  'occurredOn',
  'accountId',
  'counterAccountId',
  'amount',
  'currency',
  'paidAmount',
  'paidCurrency',
  'feeAmount',
  'feeCurrency',
  'purposeId',
  'projectId',
  'productId',
  'counterpartyId',
  'memberId',
  'note',
  'alreadyPaid',
  'personalFunds',
])

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function intakeItemToView(
  row: typeof financeIntakeItem.$inferSelect,
): FinanceIntakeItemView {
  return {
    ...row,
    source: row.source as FinanceIntakeSource,
    kind: row.kind as FinanceIntakeKind,
    status: row.status as FinanceIntakeStatus,
  }
}

/** What EARS-533 reads: who paid, when, and whether either may still be unknown. */
export type IntakeMoneyFactsState = {
  source: string
  alreadyPaid: boolean
  personalFunds: boolean
  accountId: number | null
  occurredOn: string | null
}

/**
 * EARS-533 as ONE predicate, used at filing, at editing and at posting.
 *
 * Owner ruling (Антон, 2026-09-03, #388): «заявка — это намерение, а не
 * платёж». A pre-spend request therefore knows neither the paying account nor
 * the date money moved, and both are entered by the finance role at the posting
 * act. Everything else — a manual line, a backfill row, an «уже потрачено»
 * request, and ANY item about to post — names both.
 *
 * Written as a returned message rather than a thrown refusal because the same
 * sentence has three callers with three different verbs (validate a create,
 * validate a merged edit, refuse a posting), and a rule copied into three
 * `if` ladders is a rule that drifts. Null means «nothing missing».
 */
/**
 * The charged pair is ONE fact (spec 339, Cross-currency payments): a sum in the
 * account's currency and that currency are entered together or not at all.
 *
 * Pure and exported because the rule has two moments, not one — filing, where
 * `assertItemShape` raises it, and the posting act, where the money facts arrive
 * from the poster and the row invariant `finance_intake_item_paid_pair` would
 * otherwise abort the transaction with a constraint name instead of a sentence
 * (#388 review round 2).
 */
export function intakePaidPairRefusal(state: {
  paidAmount: bigint | null
  paidCurrency: string | null
}): string | null {
  if ((state.paidAmount === null) === (state.paidCurrency === null)) return null
  return (
    'Вторая сумма записывается парой «сумма + валюта»: обе стороны кросс-валютного платежа — ' +
    'факты, и ни одна не вычисляется по курсу (спека 339, Cross-currency payments).'
  )
}

export function intakeMoneyFactsRefusal(
  state: IntakeMoneyFactsState,
  options: { posting?: boolean } = {},
): string | null {
  if (state.personalFunds && state.accountId !== null) {
    return (
      'Позиция с «оплачено своими средствами» не называет счёт компании: деньги ушли не с ' +
      'него, а встречной ногой станет системный счёт обязательства (EARS-513).'
    )
  }
  const preSpendRequest = state.source === 'request' && !state.alreadyPaid
  if (preSpendRequest && options.posting !== true) return null

  const missing: string[] = []
  if (!state.personalFunds && state.accountId === null) missing.push('счёт списания')
  if (state.occurredOn === null) missing.push('дата движения денег')
  if (missing.length === 0) return null

  return options.posting === true
    ? `Провести нечего, пока не названы: ${missing.join(', ')}. Эти факты вводит финансовая ` +
        'роль в момент проведения — заявка их не знает (EARS-533).'
    : `Позиция обязана назвать: ${missing.join(', ')}. Пустыми они бывают только у заявки на ` +
        'будущую трату — той, где «уже потрачено» не отмечено (EARS-508/533).'
}

/**
 * The money/dimension shape every intake item must satisfy, whatever the source.
 *
 * Raised in the module BEFORE the write (spec 338 EARS-326); the CHECK
 * constraints behind each of these are the accident guard, not the message the
 * person reads.
 */
function assertItemShape(state: {
  source: string
  kind: string
  occurredOn: string | null
  amount: bigint
  currency: string
  accountId: number | null
  memberId: number | null
  paidAmount: bigint | null
  paidCurrency: string | null
  feeAmount: bigint | null
  feeCurrency: string | null
  alreadyPaid: boolean
  personalFunds: boolean
}): void {
  if (!(FINANCE_INTAKE_KINDS as readonly string[]).includes(state.kind)) {
    throw new FinanceRefusal(
      `Вид позиции «${state.kind}» не из набора приёмки: ${FINANCE_INTAKE_KINDS.join(', ')}.`,
    )
  }
  if (state.occurredOn !== null && !ISO_DATE.test(String(state.occurredOn))) {
    throw new FinanceRefusal(
      `Дата «${String(state.occurredOn)}» записана не в формате ГГГГ-ММ-ДД. В приёмке это ` +
        'ВСЕГДА дата движения денег, а не дата документа (EARS-508).',
    )
  }
  if (typeof state.amount !== 'bigint') {
    throw new FinanceRefusal(
      'Сумма — целое число минимальных единиц валюты (bigint): у денег в этом леджере нет ' +
        'округления, которое можно потерять (спека 338, EARS-310).',
    )
  }
  if (state.amount <= 0n) {
    throw new FinanceRefusal(
      'Сумма позиции приёмки — положительная: направление задаёт вид позиции (kind), ' +
        'а знак появляется только у проводок при проведении.',
    )
  }
  if (typeof state.currency !== 'string' || state.currency.trim() === '') {
    throw new FinanceRefusal('Валюта документа обязательна.')
  }
  const paidPair = intakePaidPairRefusal(state)
  if (paidPair !== null) throw new FinanceRefusal(paidPair)
  if ((state.feeAmount === null) !== (state.feeCurrency === null)) {
    throw new FinanceRefusal('Комиссия записывается парой «сумма + валюта».')
  }
  if (state.personalFunds && !state.alreadyPaid) {
    throw new FinanceRefusal(
      '«Оплачено своими средствами» принимается только вместе с «уже оплачено» (EARS-508): ' +
        'своими средствами платят по факту, а не заранее.',
    )
  }
  if (state.personalFunds && state.memberId === null) {
    throw new FinanceRefusal(
      'Позиция «оплачено своими средствами» обязана назвать участника, чьими средствами ' +
        'заплатили (спека 339, строка модели: «required for personal_funds»): без него долг ' +
        'компании записан никому, и обязательство перед человеком (EARS-513) не прочитать.',
    )
  }
  const moneyFacts = intakeMoneyFactsRefusal(state)
  if (moneyFacts !== null) throw new FinanceRefusal(moneyFacts)
}

/** Who this actor is in `core.member` — every intake row names its author. */
async function requireMemberId(actor: FinanceActor): Promise<number> {
  const member = await findMemberByEmail(actor.email)
  if (member === null) {
    throw financeMemberRecordRefusal(actor.email, 'позиция приёмки обязана называть автора')
  }
  return member.id
}

function assertKnownSource(source: string): void {
  if (!(FINANCE_INTAKE_SOURCES as readonly string[]).includes(source)) {
    throw new FinanceRefusal(
      `Источник «${source}» не входит в набор, зафиксированный спекой 339 ` +
        `(${FINANCE_INTAKE_SOURCES.join(', ')}). Новый источник — это producer ПЛЮС миграция, ` +
        'расширяющая CHECK на колонке source (EARS-503/525).',
    )
  }
}

/**
 * Create one intake item (EARS-503/504).
 *
 * Order: the gate, then the shape, then the ref, then the duplicate check inside
 * the transaction that does the insert — so the check and the write cannot be
 * separated by a racing producer. The partial unique index is the backstop the
 * readable refusal sits in front of.
 */
export async function createIntakeItem(
  actor: FinanceActor,
  input: CreateIntakeItemInput,
  options: CreateIntakeItemOptions = {},
): Promise<FinanceIntakeItemView> {
  assertCreateInputKeys(input)
  assertKnownSource(input.source)
  // EARS-502: filing a request is the submitter's own act and needs no flow
  // role; every other source is direct entry and demands `finance-entry`.
  assertFinanceIntakeAccess(actor, { ownRequest: input.source === 'request' })
  const prepared = prepareIntakeInsert(input)
  const { sourceRef } = prepared
  const createdBy = await requireMemberId(actor)

  // A human source (`request`/`manual`: the ref is optional) hears the refusal
  // in words meant for a person; a backfill or an import keeps the EARS-504
  // text that points at the original (#525 review N2).
  const duplicate = duplicateRefusalFor(input.source, createdBy)

  try {
    return await platformTransaction(financeAuditContext(actor), async (tx) => {
      await options.validate?.(tx)
      return insertPreparedIntakeItem(tx, prepared, createdBy, duplicate)
    })
  } catch (error) {
    // Lost the race between the read above and the insert: the winner is
    // committed by now, so answer with it exactly as the read would have.
    if (sourceRef === null || !isSourceRefCollision(error)) throw error
    const winner = await platformTransaction(financeAuditContext(actor), (tx) =>
      findBySourceRef(tx, input.source, sourceRef),
    )
    if (winner === undefined) throw error
    throw duplicate(intakeItemToView(winner))
  }
}

function duplicateRefusalFor(
  source: FinanceIntakeSource,
  createdBy: number,
): (existing: FinanceIntakeItemView) => FinanceIntakeDuplicate {
  const humanSource = resolveIntakeProducer(source).sourceRefPolicy === 'optional'
  return (existing) =>
    humanSource
      ? new FinanceIntakeDuplicate(existing, sourceRefTakenMessage(existing, createdBy))
      : new FinanceIntakeDuplicate(existing)
}

function assertCreateInputKeys(input: CreateIntakeItemInput): void {
  for (const key of Object.keys(input)) {
    if (!CREATE_INPUT_KEYS.has(key)) {
      throw new FinanceRefusal(`Поле «${key}» позиция приёмки не принимает.`)
    }
  }
}

type PreparedIntakeInsert = ReturnType<typeof prepareIntakeInsert>

/** The row's values, its shape asserted and its EARS-503 ref resolved — no database yet. */
function prepareIntakeInsert(input: CreateIntakeItemInput) {
  const values = {
    source: input.source,
    kind: input.kind,
    occurredOn: input.occurredOn ?? null,
    accountId: input.accountId ?? null,
    counterAccountId: input.counterAccountId ?? null,
    amount: input.amount,
    currency: input.currency,
    paidAmount: input.paidAmount ?? null,
    paidCurrency: input.paidCurrency ?? null,
    feeAmount: input.feeAmount ?? null,
    feeCurrency: input.feeCurrency ?? null,
    purposeId: input.purposeId ?? null,
    projectId: input.projectId,
    productId: input.productId ?? null,
    counterpartyId: input.counterpartyId ?? null,
    memberId: input.memberId ?? null,
    note: input.note ?? null,
    alreadyPaid: input.alreadyPaid ?? false,
    personalFunds: input.personalFunds ?? false,
    settlesItemId: input.settlesItemId ?? null,
  }
  assertItemShape(values)
  const contribution = contributionItemRefusal(values)
  if (contribution !== null) throw new FinanceRefusal(contribution)
  const sourceRef = resolveIntakeSourceRef(input.source, {
    sourceRef: input.sourceRef,
    documentNumber: input.documentNumber,
    mattermostPostId: input.mattermostPostId,
    natural: input.natural,
  })
  return { values, sourceRef }
}

/** An act may file in one step what a form keeps as a draft first (spec 736 EARS-924/927). */
type IntakeFiling = { status: 'draft' | 'submitted'; entryKey?: string }

async function insertPreparedIntakeItem(
  tx: PlatformTx,
  { values, sourceRef }: PreparedIntakeInsert,
  createdBy: number,
  duplicate: (existing: FinanceIntakeItemView) => FinanceIntakeDuplicate,
  filing: IntakeFiling = { status: 'draft' },
): Promise<FinanceIntakeItemView> {
  await assertIntakeAccountPlacement(tx, values)
  await assertIntakeSettlement(tx, { ...values, id: null, status: 'draft' })
  if (sourceRef !== null) {
    const existing = await findBySourceRef(tx, values.source, sourceRef)
    if (existing !== undefined) throw duplicate(intakeItemToView(existing))
  }
  const [row] = await tx
    .insert(financeIntakeItem)
    .values({ ...values, sourceRef, ...filing, createdBy })
    .returning()
  return intakeItemToView(row)
}

/**
 * The insert inside the CALLER's transaction — so an act that files and posts
 * in one go (the EARS-544 refund: the request and its reimbursement in one
 * `platformTransaction`) gets the same shape, placement, settlement and
 * duplicate checks as any other filing. It asks no ROLE: whoever calls it has
 * already gated the act it belongs to.
 */
export async function createIntakeItemInTransaction(
  tx: PlatformTx,
  input: CreateIntakeItemInput,
  createdBy: number,
  filing?: IntakeFiling,
): Promise<FinanceIntakeItemView> {
  assertCreateInputKeys(input)
  assertKnownSource(input.source)
  return insertPreparedIntakeItem(
    tx,
    prepareIntakeInsert(input),
    createdBy,
    duplicateRefusalFor(input.source, createdBy),
    filing,
  )
}

/** Public callers create requests only through `createExpenseRequest` (EARS-508). */
export async function createIntakeItemPublic(
  actor: FinanceActor,
  input: CreateDirectIntakeItemInput,
): Promise<FinanceIntakeItemView> {
  assertDirectIntakeSource((input as CreateIntakeItemInput).source, 'createExpenseRequest', 508)
  return createIntakeItem(actor, input)
}

async function findBySourceRef(tx: PlatformTx, source: string, sourceRef: string) {
  const [row] = await tx
    .select()
    .from(financeIntakeItem)
    .where(
      and(
        eq(financeIntakeItem.source, source),
        eq(financeIntakeItem.sourceRef, sourceRef),
        // A `manual` item closed by a reversal has freed its reference (spec 736 EARS-944).
        not(and(eq(financeIntakeItem.source, 'manual'), financeIntakeItem.closedByReversal)!),
      ),
    )
  return row
}

/** One line of a bulk arrival that was skipped, with the item it collided with. */
export type FinanceIntakeDuplicateLine = {
  index: number
  sourceRef: string | null
  existing: FinanceIntakeItemView
}

export type FinanceIntakeBulkOutcome = {
  created: FinanceIntakeItemView[]
  duplicates: FinanceIntakeDuplicateLine[]
}

/**
 * A bulk arrival — an import file, a backfill batch (EARS-504, US-8).
 *
 * **The refusal is per LINE, and that is the whole clause.** Lines run one at a
 * time in their own transactions, so a duplicate is skipped and reported while
 * every other row lands; one shared transaction would make a single duplicate
 * discard a whole statement, which is precisely the behaviour the spec rules
 * out. It also makes a batch deduplicate against ITSELF: line 2 sees line 1
 * committed.
 *
 * Only duplicates are collected. A malformed line is a refusal of the batch —
 * the caller fixes their file rather than discovering later that three rows they
 * believed in were dropped.
 */
export async function createIntakeItems(
  actor: FinanceActor,
  inputs: readonly CreateIntakeItemInput[],
): Promise<FinanceIntakeBulkOutcome> {
  const created: FinanceIntakeItemView[] = []
  const duplicates: FinanceIntakeDuplicateLine[] = []
  for (const [index, input] of inputs.entries()) {
    try {
      created.push(await createIntakeItem(actor, input))
    } catch (error) {
      if (error instanceof FinanceIntakeDuplicate) {
        duplicates.push({ index, sourceRef: error.existing.sourceRef, existing: error.existing })
        continue
      }
      throw error
    }
  }
  return { created, duplicates }
}

/** Bulk intake remains public for producers; human requests remain facade-only. */
export async function createIntakeItemsPublic(
  actor: FinanceActor,
  inputs: readonly CreateDirectIntakeItemInput[],
): Promise<FinanceIntakeBulkOutcome> {
  for (const input of inputs) {
    assertDirectIntakeSource((input as CreateIntakeItemInput).source, 'createExpenseRequest', 508)
  }
  return createIntakeItems(actor, inputs)
}

/**
 * The row, locked, INSIDE the caller's transaction (`select … for update`).
 *
 * This is the whole answer to «the status machine is guarded in memory but not
 * in the database». Reading in autocommit and then writing by `id` in a separate
 * transaction leaves the status a decision was made on un-asserted at write
 * time: two callers both read `submitted`, both write, and the row lands in a
 * state no listed transition produced — `cancelled` carrying an approval's
 * decider, or a plain `cancelled → approved`. There is no CHECK that can catch
 * that, unlike EARS-504's unique index.
 *
 * The lock, rather than a compare-and-swap, because the decision needs the row
 * anyway: the gate reads `created_by` and `source`, the edit plan reads the
 * status, and `assertItemShape` validates the MERGED row. F1's
 * `reverseOperation` reads inside its transaction for exactly this reason, and
 * `createIntakeItem` already argues the point in its own docstring.
 */
export async function lockIntakeItem(
  tx: PlatformTx,
  id: number,
): Promise<typeof financeIntakeItem.$inferSelect> {
  const [row] = await tx
    .select()
    .from(financeIntakeItem)
    .where(eq(financeIntakeItem.id, id))
    .for('update')
  if (row === undefined) {
    throw new FinanceRefusal(`Позиции приёмки #${id} не существует.`)
  }
  return row
}

/**
 * Can this actor see the item AT ALL (EARS-502)?
 *
 * Asked before the machine and before the act gate, and the order is the fix for
 * an oracle: checking the machine first is right for someone who may act on the
 * item — «отзовите» beats «недостаточно прав» — but a stranger must not read
 * another person's status out of the refusal text on the way to being refused.
 */
function assertItemVisible(
  actor: FinanceActor,
  row: typeof financeIntakeItem.$inferSelect,
  actorMemberId: number,
): void {
  if (holdsFinanceFlowRole(actor)) return
  if (row.createdBy === actorMemberId) return
  throw new FinanceAccessRefusal(
    `Позиция приёмки #${row.id} не ваша: чужие заявки видят роли ${FINANCE_ENTRY_ROLE} и ` +
      `${FINANCE_APPROVE_ROLE} (EARS-501/502).`,
  )
}

/** The fields this patch actually CHANGES — a re-save of the same value is not an edit. */
function changedFields(
  row: typeof financeIntakeItem.$inferSelect,
  patch: EditIntakeItemPatch,
): string[] {
  const current = row as unknown as Record<string, unknown>
  return Object.keys(patch).filter((key) => {
    const next = (patch as Record<string, unknown>)[key]
    return (next ?? null) !== (current[key] ?? null)
  })
}

/**
 * Edit an item (EARS-524).
 *
 * The status machine decides what the edit DOES to the status; this function
 * decides who may attempt it. A bounce clears the decision fields as well as the
 * status: an approval that no longer covers the data is not a decision worth
 * keeping a name on — and it fires on a real change only, because re-saving the
 * same amount is not data the approval has not seen.
 */
export async function editIntakeItem(
  actor: FinanceActor,
  id: number,
  patch: EditIntakeItemPatch,
  options: {
    /** Source-specific validation of the final merged row while its lock is held. */
    validate?: (tx: PlatformTx, next: FinanceIntakeItemView) => Promise<void>
    /** Public barrel guard; internal source-specific facades omit it. */
    publicRequestGuard?: PublicRequestGuard
  } = {},
): Promise<FinanceIntakeItemView> {
  for (const key of Object.keys(patch)) {
    if (!EDIT_PATCH_KEYS.has(key)) {
      throw new FinanceRefusal(`Поле «${key}» правкой позиции приёмки не меняется.`)
    }
  }
  const actorMemberId = await requireMemberId(actor)

  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const row = await lockIntakeItem(tx, id)
    assertItemVisible(actor, row, actorMemberId)
    if (options.publicRequestGuard !== undefined) {
      assertDirectIntakeSource(
        row.source as FinanceIntakeSource,
        options.publicRequestGuard.facade,
        options.publicRequestGuard.ears,
      )
    }

    const plan = planIntakeEdit(row.status as FinanceIntakeStatus, changedFields(row, patch))
    assertFinanceIntakeAccess(actor, { ownRequest: isOwnEditableRequest(row, actorMemberId) })

    const next = { ...row, ...patch }
    assertItemShape({
      source: next.source,
      kind: next.kind,
      occurredOn: next.occurredOn,
      amount: next.amount,
      currency: next.currency,
      accountId: next.accountId ?? null,
      memberId: next.memberId ?? null,
      paidAmount: next.paidAmount ?? null,
      paidCurrency: next.paidCurrency ?? null,
      feeAmount: next.feeAmount ?? null,
      feeCurrency: next.feeCurrency ?? null,
      alreadyPaid: next.alreadyPaid,
      personalFunds: next.personalFunds,
    })
    await assertIntakeAccountPlacement(tx, {
      kind: next.kind,
      currency: next.currency,
      accountId: next.accountId ?? null,
      counterAccountId: next.counterAccountId ?? null,
      memberId: next.memberId ?? null,
      paidAmount: next.paidAmount ?? null,
      paidCurrency: next.paidCurrency ?? null,
      personalFunds: next.personalFunds,
    })
    await assertIntakeSettlement(tx, {
      id: next.id,
      source: next.source,
      kind: next.kind,
      status: next.status,
      amount: next.amount,
      currency: next.currency,
      memberId: next.memberId ?? null,
      counterAccountId: next.counterAccountId ?? null,
      settlesItemId: next.settlesItemId ?? null,
    })
    await options.validate?.(tx, intakeItemToView(next))

    const [updated] = await tx
      .update(financeIntakeItem)
      .set({
        ...patch,
        status: plan.nextStatus,
        ...(plan.bounced ? { decidedBy: null, decidedAt: null } : {}),
      })
      .where(eq(financeIntakeItem.id, id))
      .returning()
    return intakeItemToView(updated)
  })
}

/** Public generic edits cannot skip the request-specific locked validator. */
export async function editIntakeItemPublic(
  actor: FinanceActor,
  id: number,
  patch: EditIntakeItemPatch,
): Promise<FinanceIntakeItemView> {
  return editIntakeItem(actor, id, patch, {
    publicRequestGuard: { facade: 'editExpenseRequest', ears: 508 },
  })
}

/** EARS-502: own request, still in a status the carve-out covers. */
function isOwnEditableRequest(
  row: typeof financeIntakeItem.$inferSelect,
  actorMemberId: number,
): boolean {
  return (
    row.source === 'request' &&
    row.createdBy === actorMemberId &&
    (row.status === 'draft' || row.status === 'submitted')
  )
}

/**
 * Move an item along the machine (EARS-524).
 *
 * **The transition is checked BEFORE the act's role gate**, and the order is
 * deliberate: a submitter asking to delete a `submitted` request has made a
 * machine mistake, not an authorization one, and «отзовите» is the answer they
 * need. Telling them «недостаточно прав» would send them looking for a grant
 * that would not help. VISIBILITY is asked before both, so that ordering does
 * not turn the refusal text into a status oracle for a stranger.
 *
 * The row is read and written inside ONE transaction, locked — see `lockIntakeItem`.
 *
 * Returns `null` for the one act that ends with no row — `delete` from `draft`.
 */
export async function transitionIntakeItem(
  actor: FinanceActor,
  id: number,
  act: FinanceIntakeTransitionAct,
  options: {
    reason?: string | null
    /** Source-specific precondition checked on the locked transition row. */
    validate?: (tx: PlatformTx, current: FinanceIntakeItemView) => Promise<void>
    /** Public barrel guard; internal source-specific facades omit it. */
    publicRequestGuard?: PublicRequestGuard
  } = {},
): Promise<FinanceIntakeItemView | null> {
  const actorMemberId = await requireMemberId(actor)

  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const row = await lockIntakeItem(tx, id)
    assertItemVisible(actor, row, actorMemberId)
    if (options.publicRequestGuard !== undefined) {
      assertDirectIntakeSource(
        row.source as FinanceIntakeSource,
        options.publicRequestGuard.facade,
        options.publicRequestGuard.ears,
      )
    }

    const transition = assertIntakeTransition({
      act,
      from: row.status as FinanceIntakeStatus,
      reason: options.reason,
    })
    assertTransitionGate(actor, transition, row, actorMemberId)
    await options.validate?.(tx, intakeItemToView(row))

    if (act === 'submit' || act === 'post') {
      await assertRequestPurposeReady(tx, row.id)
    }

    if (act === 'post') {
      throw new FinanceRefusal(
        'Статус posted нельзя поставить обычным переходом: используйте postIntakeItem — он в одной ' +
          'транзакции проверяет документ, записывает операцию и связывает её с позицией (EARS-505/506).',
      )
    }

    if (transition.to === null) {
      await assertNoPendingPurposeProposal(tx, row.id)
      await tx.delete(financeIntakeItem).where(eq(financeIntakeItem.id, id))
      return null
    }
    const decision =
      act === 'approve' || act === 'refuse'
        ? { decidedBy: actorMemberId, decidedAt: new Date() }
        : {}
    const [updated] = await tx
      .update(financeIntakeItem)
      .set({
        status: transition.to,
        ...decision,
        ...(act === 'refuse' ? { refusalReason: (options.reason ?? '').trim() } : {}),
      })
      .where(eq(financeIntakeItem.id, id))
      .returning()
    return intakeItemToView(updated)
  })
}

/** Public generic transitions cannot skip request submission, decision or verifier acts. */
export async function transitionIntakeItemPublic(
  actor: FinanceActor,
  id: number,
  act: FinanceIntakeTransitionAct,
  options: { reason?: string | null } = {},
): Promise<FinanceIntakeItemView | null> {
  const facade =
    act === 'approve'
      ? 'approveExpenseRequest'
      : act === 'refuse'
        ? 'refuseExpenseRequest'
        : act === 'submit'
          ? 'submitExpenseRequest'
          : act === 'cancel'
            ? 'cancelExpenseRequest'
            : 'expense-request facade'
  return transitionIntakeItem(actor, id, act, {
    ...options,
    publicRequestGuard: { facade, ears: act === 'approve' ? 510 : 508 },
  })
}

function assertDirectIntakeSource(
  source: FinanceIntakeSource,
  facade: string,
  ears: 508 | 510,
): void {
  if (source === 'request') {
    throw new FinanceRefusal(
      `Заявка на расход изменяется только через ${facade}; generic intake API не обходит ` +
        `request validator или verifier (EARS-${ears}/531).`,
    )
  }
}

function assertTransitionGate(
  actor: FinanceActor,
  transition: FinanceIntakeTransition,
  row: typeof financeIntakeItem.$inferSelect,
  actorMemberId: number,
): void {
  if (transition.gate === 'approve') {
    assertFinanceLedgerAccess(actor)
    return
  }
  if (transition.gate === 'submitter') {
    if (row.createdBy !== actorMemberId) {
      throw new FinanceAccessRefusal(
        `Отзыв позиции приёмки #${row.id} принадлежит её автору: это заявление о ` +
          'собственном намерении, а не роль (EARS-524). Удаление черновика — шире: ' +
          `автор или роль «${FINANCE_ENTRY_ROLE}» (решение владельца, Антон, 2026-08-27).`,
      )
    }
    return
  }
  assertFinanceIntakeAccess(actor, {
    ownRequest: row.source === 'request' && row.createdBy === actorMemberId,
  })
}

export type ListIntakeItemsFilter = {
  status?: readonly FinanceIntakeStatus[]
  source?: readonly FinanceIntakeSource[]
}

/**
 * Who a list is read FOR.
 *
 * `flow-role-or-own` is the original rule of this module: a flow-role holder
 * reads every item, a role-less member reads their OWN and nothing else.
 * `every-member` widens it to every signed-in platform member and exists for
 * ONE list — expense requests, which owner decision 35 (Антон, 2026-09-14,
 * #115) makes a shared table: «everyone sees every request in every status».
 * Nothing else in intake takes it, and the widening carries no documents with
 * it: `listFinanceDocumentsByItems` applies its own, unchanged restriction
 * (EARS-523) — a member still reads only the documents of their own requests.
 */
export type IntakeListAudience = 'flow-role-or-own' | 'every-member'

/**
 * The intake list (spec 339's CRUD table).
 *
 * Two audiences, one query — see `IntakeListAudience`. The default stays the
 * narrow rule; `every-member` is passed in by the one list decision 35 opened.
 */
export async function listIntakeItems(
  actor: FinanceActor,
  filter: ListIntakeItemsFilter = {},
  audience: IntakeListAudience = 'flow-role-or-own',
): Promise<FinanceIntakeItemView[]> {
  const conditions = []
  if (audience === 'flow-role-or-own' && !holdsFinanceFlowRole(actor)) {
    conditions.push(eq(financeIntakeItem.createdBy, await requireMemberId(actor)))
  }
  if (filter.status !== undefined && filter.status.length > 0) {
    conditions.push(inArray(financeIntakeItem.status, [...filter.status]))
  }
  if (filter.source !== undefined && filter.source.length > 0) {
    conditions.push(inArray(financeIntakeItem.source, [...filter.source]))
  }
  // Ordered in SQL, not in JS. There is deliberately no LIMIT: paging is the
  // consuming surface's decision (#386/#389), and inventing one here would give
  // that surface a silent truncation instead of a contract.
  const rows = await getPlatformDb()
    .select()
    .from(financeIntakeItem)
    .where(conditions.length === 0 ? undefined : and(...conditions))
    .orderBy(financeIntakeItem.id)
  return rows.map(intakeItemToView)
}

/** One item, subject to the same visibility rule as the list. */
export async function getIntakeItem(
  actor: FinanceActor,
  id: number,
): Promise<FinanceIntakeItemView | null> {
  const [row] = await getPlatformDb()
    .select()
    .from(financeIntakeItem)
    .where(eq(financeIntakeItem.id, id))
  if (row === undefined) return null
  if (!holdsFinanceFlowRole(actor)) {
    assertItemVisible(actor, row, await requireMemberId(actor))
  }
  return intakeItemToView(row)
}
