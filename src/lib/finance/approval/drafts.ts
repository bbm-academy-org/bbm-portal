/**
 * Creating a budget and keeping its draft — spec 746 §A, EARS-1042 (issue #766).
 *
 * A budget is created with an empty draft: an initial proposal without a round.
 * Nothing here opens a vote, and nothing here touches a line that was voted on.
 *
 * Every act locks first and only then takes the moment it asks `./result` about.
 * The order of the locks is always the node's project row, then the budget: a
 * creation holds the node while it reads the other budgets there, so two of them
 * cannot both take the same days (EARS-1002).
 */
import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm'
import { z } from 'zod'

import { findMemberByEmail, getMemberById } from '@/lib/member'
import {
  financeBudget,
  type FinanceBudgetRow,
} from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetLine,
  financeBudgetProposal,
  financeBudgetRound,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { financeCategory } from '@/lib/platform/db/schema/finance/finance-category'
import {
  financeProject,
  type FinanceProjectRow,
} from '@/lib/platform/db/schema/finance/finance-project'
import { platformTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { getLiveBudget } from '../budget/budgets'
import {
  assertBudgetAuthorAccess,
  assertVotedBudgetCreateAccess,
  assertVotedBudgetReadAccess,
  financeAuditContext,
  type FinanceActor,
} from '../core/actor'
import { FinanceAccessRefusal, financeMemberRecordRefusal, FinanceRefusal } from '../core/errors'
import { formatMinorUnits } from '../intake/account-placement'
import { moscowDayEnd } from './result'
import { evaluateStored, findDraftProposal, readVotedBudget, type VotedBudgetView } from './views'

/** The draft was changed after it was opened: reload it, nothing is merged (EARS-1011). */
export class FinanceStaleDraftRefusal extends FinanceRefusal {
  constructor(message: string) {
    super(message)
    this.name = 'FinanceStaleDraftRefusal'
  }
}

// ── the shape of what comes in ───────────────────────────────────────────────

/** The largest values of the columns these are kept in. */
const MAX_ID = 2_147_483_647
const MAX_AMOUNT = 2n ** 63n - 1n

const id = (error: string) => z.number({ error }).int(error).positive(error).max(MAX_ID, error)

/** Far wider than any real budget; a year outside it is a slip of the keyboard. */
const EARLIEST_DAY = '2000-01-01'
const LATEST_DAY = '2100-12-31'
const day = (field: string) => {
  const error = `${field} — календарный день в виде ГГГГ-ММ-ДД, с ${EARLIEST_DAY} по ${LATEST_DAY}.`
  return z.iso
    .date({ error })
    .refine((value) => value >= EARLIEST_DAY && value <= LATEST_DAY, { error })
}

const amount = (field: string) => {
  const error = `${field} — целое число минимальных единиц валюты, от нуля до ${MAX_AMOUNT}.`
  return z
    .union([z.bigint(), z.string().trim().regex(/^\d+$/, error), z.number().int(error)], { error })
    .transform((value) => BigInt(value))
    .refine((value) => value >= 0n && value <= MAX_AMOUNT, { error })
}

const NAME_ERROR = 'Укажите название бюджета.'
const CURRENCY_ERROR = 'Укажите валюту бюджета.'
const createSchema = z
  .strictObject({
    name: z.string({ error: NAME_ERROR }).trim().min(1, NAME_ERROR),
    /** A project, or the root row for BBM as a whole. */
    projectId: id('Укажите проект бюджета.'),
    startsOn: day('Первый день'),
    endsOn: day('Последний день'),
    currency: z.string({ error: CURRENCY_ERROR }).trim().min(1, CURRENCY_ERROR),
    authorMemberId: id('Укажите автора бюджета.'),
  })
  .refine((value) => value.endsOn >= value.startsOn, 'Последний день раньше первого.')

const saveSchema = z.strictObject({
  version: z.string({ error: 'Не указано, какая версия черновика была открыта.' }),
  total: amount('Сумма бюджета'),
  lines: z.array(
    z.strictObject({
      /** Null: «Резерв». */
      categoryId: id('Укажите статью строки.').nullable(),
      amount: amount('Сумма статьи'),
      note: z
        .string({ error: 'Примечание к строке — текст.' })
        .trim()
        .nullish()
        .transform((note) => note || null),
    }),
    { error: 'Передайте строки черновика списком.' },
  ),
})

export type CreateVotedBudgetInput = z.input<typeof createSchema>
export type SaveBudgetDraftInput = z.input<typeof saveSchema>
type DraftLine = z.output<typeof saveSchema>['lines'][number]

function parseOrRefuse<T extends z.ZodType>(schema: T, input: unknown, what: string): z.output<T> {
  const parsed = schema.safeParse(input, {
    error: (issue) =>
      issue.code === 'unrecognized_keys'
        ? `лишние поля: ${issue.keys.join(', ')}.`
        : 'Передайте данные бюджета объектом.',
  })
  if (parsed.success) return parsed.data
  const reasons = [...new Set(parsed.error.issues.map((issue) => issue.message))]
  throw new FinanceRefusal(`${what}: ${reasons.join(' ')}`)
}

// ── the acts ─────────────────────────────────────────────────────────────────

/**
 * Create a budget of one project, or of BBM as a whole, for a period. Its draft is
 * empty: the total is the author's to set (EARS-1005).
 */
export async function createVotedBudget(
  actor: FinanceActor,
  input: CreateVotedBudgetInput,
): Promise<VotedBudgetView> {
  assertVotedBudgetCreateAccess(actor)
  const values = parseOrRefuse(createSchema, input, 'Бюджет не записан')
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const project = await lockNode(tx, values.projectId)
    const now = new Date()
    if (moscowDayEnd(values.endsOn) <= now) {
      throw new FinanceRefusal(
        `Последний день ${values.endsOn} уже прошёл: такой бюджет был бы закрыт с самого начала ` +
          '(EARS-1040).',
      )
    }
    const limit = await getLiveBudget(actor, { db: tx })
    if (limit === null) {
      throw new FinanceRefusal(
        'Общего лимита BBM нет, а бюджет ведётся в его валюте. Сначала задайте общий лимит ' +
          '(EARS-1003).',
      )
    }
    if (values.currency !== limit.currency) {
      throw new FinanceRefusal(
        `Бюджет ведётся в валюте общего лимита — ${limit.currency}, а не ${values.currency}. ` +
          'Расход в другой валюте внесите оценкой, с примечанием к строке (EARS-1003).',
      )
    }
    await requireActiveAuthor(tx, values.authorMemberId)
    await assertDaysFree(tx, project, values, now)

    const [budget] = await tx
      .insert(financeBudget)
      .values({ ...values, mode: 'voted' })
      .returning({ id: financeBudget.id })
    await tx.insert(financeBudgetProposal).values({
      kind: 'initial',
      budgetId: budget.id,
      authorMemberId: values.authorMemberId,
      totalAmount: 0n,
    })
    return viewOf(tx, budget.id)
  })
}

/**
 * Save the whole draft over the version it was opened from (EARS-1005, 1008, 1011).
 * The amounts are kept as given; nothing is distributed on the author's behalf.
 */
export async function saveBudgetDraft(
  actor: FinanceActor,
  budgetId: number,
  input: SaveBudgetDraftInput,
): Promise<VotedBudgetView> {
  assertVotedBudgetReadAccess(actor)
  const values = parseOrRefuse(saveSchema, input, 'Черновик не сохранён')
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const budget = await lockOwnBudget(tx, actor, budgetId)
    const draft = await findDraftProposal(tx, budget.id)
    if (draft === null) {
      throw new FinanceRefusal(
        `Бюджет «${budget.name}» уже выносился на голосование, и черновика у него нет: ` +
          'его суммы напрямую не меняются (EARS-1040).',
      )
    }
    if (draft.version !== values.version) {
      throw new FinanceStaleDraftRefusal(
        `Черновик бюджета «${budget.name}» изменили после того, как вы его открыли. Ваши ` +
          'правки не записаны: загрузите черновик заново (EARS-1011).',
      )
    }
    await assertArticles(tx, values.lines)
    assertWithinTotal(values, budget.currency)
    // Written even when the total is the same: the write is what makes a new version.
    await tx
      .update(financeBudgetProposal)
      .set({ totalAmount: values.total })
      .where(eq(financeBudgetProposal.id, draft.id))
    await writeLines(tx, draft.id, values.lines)
    return viewOf(tx, budget.id)
  })
}

/** Delete a budget that never opened a round, with its draft; any other one closes instead. */
export async function deleteBudgetDraft(actor: FinanceActor, budgetId: number): Promise<void> {
  assertVotedBudgetReadAccess(actor)
  await platformTransaction(financeAuditContext(actor), async (tx) => {
    const budget = await lockOwnBudget(tx, actor, budgetId)
    const proposals = await tx
      .select({ id: financeBudgetProposal.id })
      .from(financeBudgetProposal)
      .where(eq(financeBudgetProposal.budgetId, budget.id))
    const ids = proposals.map((proposal) => proposal.id)
    if ((await tx.$count(financeBudgetRound, inArray(financeBudgetRound.proposalId, ids))) > 0) {
      throw new FinanceRefusal(
        `Бюджет «${budget.name}» уже выносился на голосование: он не удаляется, а закрывается ` +
          '(EARS-1040).',
      )
    }
    await tx.delete(financeBudgetLine).where(inArray(financeBudgetLine.proposalId, ids))
    await tx.delete(financeBudgetProposal).where(inArray(financeBudgetProposal.id, ids))
    await tx.delete(financeBudget).where(eq(financeBudget.id, budget.id))
  })
}

/**
 * Appoint another author of the budget (EARS-1042). A draft passes to them; a
 * proposal that has opened a round keeps the name of whoever put it forward.
 */
export async function appointBudgetAuthor(
  actor: FinanceActor,
  budgetId: number,
  memberId: number,
): Promise<VotedBudgetView> {
  assertBudgetAuthorAccess(actor)
  const authorMemberId = parseOrRefuse(
    id('Укажите нового автора бюджета.'),
    memberId,
    'Автор не назначен',
  )
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const budget = await lockOpenBudget(tx, budgetId)
    await requireActiveAuthor(tx, authorMemberId)
    await tx.update(financeBudget).set({ authorMemberId }).where(eq(financeBudget.id, budget.id))
    const draft = await findDraftProposal(tx, budget.id)
    if (draft !== null) {
      await tx
        .update(financeBudgetProposal)
        .set({ authorMemberId })
        .where(eq(financeBudgetProposal.id, draft.id))
    }
    return viewOf(tx, budget.id)
  })
}

// ── what they check ──────────────────────────────────────────────────────────

/**
 * The node, locked against another budget being created there. `no key update`: it
 * excludes itself and an archiving of the project, and lets postings to it through.
 */
async function lockNode(tx: PlatformTx, projectId: number): Promise<FinanceProjectRow> {
  const [project] = await tx
    .select()
    .from(financeProject)
    .where(eq(financeProject.id, projectId))
    .for('no key update')
  if (project === undefined) {
    throw new FinanceRefusal(`Проекта #${projectId} нет в справочнике (EARS-1001).`)
  }
  if (project.retiredAt !== null) {
    throw new FinanceRefusal(
      `Проект «${project.name}» в архиве — новый бюджет на него не заводится (EARS-1001).`,
    )
  }
  return project
}

async function assertDaysFree(
  tx: PlatformTx,
  project: FinanceProjectRow,
  period: { startsOn: string; endsOn: string },
  now: Date,
): Promise<void> {
  const sharing = await tx
    .select()
    .from(financeBudget)
    .where(
      and(
        eq(financeBudget.projectId, project.id),
        eq(financeBudget.mode, 'voted'),
        lte(financeBudget.startsOn, period.endsOn),
        gte(financeBudget.endsOn, period.startsOn),
      ),
    )
    .orderBy(asc(financeBudget.startsOn), asc(financeBudget.id))
  for (const other of sharing) {
    const { state, limit } = await evaluateStored(tx, other.id, now)
    if (state === 'closed' && limit === null) continue
    throw new FinanceRefusal(
      `Эти дни уже занимает бюджет «${other.name}» на ${project.isFund ? 'BBM в целом' : `«${project.name}»`}: ` +
        `с ${other.startsOn} по ${other.endsOn}. Выберите период без общих с ним дней (EARS-1002).`,
    )
  }
}

async function requireActiveAuthor(tx: PlatformTx, memberId: number): Promise<void> {
  const member = await getMemberById(memberId, { db: tx })
  if (member === null) {
    throw new FinanceRefusal(`Участника #${memberId} нет в реестре участников (EARS-1042).`)
  }
  if (member.status !== 'active') {
    throw new FinanceRefusal(
      `${member.name} больше не в команде — автором бюджета назовите действующего участника ` +
        '(EARS-1042).',
    )
  }
}

/** The budget, locked, unless it is closed: a closed one is read, not changed (EARS-1040). */
async function lockOpenBudget(tx: PlatformTx, budgetId: number): Promise<FinanceBudgetRow> {
  const [budget] = await tx
    .select()
    .from(financeBudget)
    .where(eq(financeBudget.id, budgetId))
    .for('update')
  if (budget?.mode !== 'voted') {
    throw new FinanceRefusal(`Бюджета #${budgetId} нет среди тех, что утверждают голосованием.`)
  }
  const { state } = await evaluateStored(tx, budget.id, new Date())
  if (state === 'closed') {
    throw new FinanceRefusal(
      `Бюджет «${budget.name}» закрыт: его можно читать, но не менять (EARS-1040).`,
    )
  }
  return budget
}

/** The same, for an act that only the author of the budget may make (EARS-1042). */
async function lockOwnBudget(
  tx: PlatformTx,
  actor: FinanceActor,
  budgetId: number,
): Promise<FinanceBudgetRow> {
  const budget = await lockOpenBudget(tx, budgetId)
  const member = await findMemberByEmail(actor.email, { db: tx })
  if (member === null) {
    throw financeMemberRecordRefusal(actor.email, 'черновик бюджета ведёт его автор')
  }
  if (member.id !== budget.authorMemberId) {
    const author = await getMemberById(budget.authorMemberId!, { db: tx })
    throw new FinanceAccessRefusal(
      `Черновик бюджета «${budget.name}» ведёт только его автор — ${author?.name} (EARS-1042). ` +
        'Другого автора может назначить администратор платформы.',
    )
  }
  return budget
}

async function assertArticles(tx: PlatformTx, lines: readonly DraftLine[]): Promise<void> {
  const ids = lines.flatMap(({ categoryId }) => (categoryId === null ? [] : [categoryId]))
  // Shared, so that an article is not archived while a line with it is being written.
  const articles = new Map(
    (
      await tx
        .select()
        .from(financeCategory)
        .where(inArray(financeCategory.id, ids))
        .orderBy(asc(financeCategory.id))
        .for('share')
    ).map((article) => [article.id, article]),
  )
  const seen = new Set<number | null>()
  for (const { categoryId } of lines) {
    const article = categoryId === null ? null : articles.get(categoryId)
    if (article === undefined) {
      throw new FinanceRefusal(`Статьи расходов #${categoryId} нет в справочнике (EARS-1008).`)
    }
    const name = article === null ? '«Резерв»' : `Статья «${article.name}»`
    if (seen.has(categoryId)) {
      throw new FinanceRefusal(`${name} стоит в бюджете дважды: оставьте одну строку (EARS-1008).`)
    }
    seen.add(categoryId)
    if (article !== null && article.retiredAt !== null) {
      throw new FinanceRefusal(`${name} в архиве: уберите её строку из бюджета (EARS-1008).`)
    }
  }
}

function assertWithinTotal(
  { total, lines }: { total: bigint; lines: readonly DraftLine[] },
  currency: string,
): void {
  const distributed = lines.reduce((sum, line) => sum + line.amount, 0n)
  if (distributed <= total) return
  const money = (value: bigint) => formatMinorUnits(value, currency)
  throw new FinanceRefusal(
    `По статьям распределено ${money(distributed)}, а сумма бюджета — ${money(total)}. Сначала ` +
      `верните в «Не распределено» ${money(distributed - total)} (EARS-1005).`,
  )
}

/** Only the lines that differ are written, so the edit audit shows what was changed. */
async function writeLines(
  tx: PlatformTx,
  proposalId: number,
  lines: readonly DraftLine[],
): Promise<void> {
  const stored = await tx
    .select()
    .from(financeBudgetLine)
    .where(and(eq(financeBudgetLine.proposalId, proposalId), isNull(financeBudgetLine.roundId)))
  const storedByArticle = new Map(stored.map((line) => [line.categoryId, line]))
  const kept = new Set(lines.map((line) => line.categoryId))
  const dropped = stored.filter((line) => !kept.has(line.categoryId)).map((line) => line.id)
  const added: DraftLine[] = []

  await tx.delete(financeBudgetLine).where(inArray(financeBudgetLine.id, dropped))
  for (const line of lines) {
    const before = storedByArticle.get(line.categoryId)
    if (before === undefined) added.push(line)
    else if (before.amount !== line.amount || before.note !== line.note) {
      await tx
        .update(financeBudgetLine)
        .set({ amount: line.amount, note: line.note })
        .where(eq(financeBudgetLine.id, before.id))
    }
  }
  if (added.length > 0) {
    await tx.insert(financeBudgetLine).values(added.map((line) => ({ proposalId, ...line })))
  }
}

async function viewOf(tx: PlatformTx, budgetId: number): Promise<VotedBudgetView> {
  const view = await readVotedBudget(tx, budgetId)
  if (view === null) throw new Error(`Budget #${budgetId} was written and cannot be read.`)
  return view
}
