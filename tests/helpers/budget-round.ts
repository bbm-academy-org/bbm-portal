import type { BudgetBoardBody } from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import type {
  Answer,
  ItemWire,
  RoundWire,
  VoteWire,
} from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

/** The wire of one round for the unit specs of the vote (spec 746, #769): all of it invented. */
export const SETTINGS = {
  votingDays: 7,
  minVotingDays: 1,
  replyDays: 3,
  reactionDays: 2,
  minVoters: 2,
}

const role = (kind: 'investor' | 'author' | 'co_author') => [
  { kind, projectId: 3, projectName: 'Учебный проект' },
]
export const VOTERS: RoundWire['voters'] = [
  { memberId: 11, name: 'Анна Примерова', roles: role('co_author') },
  { memberId: 12, name: 'Борис Образцов', roles: role('investor') },
  { memberId: 13, name: 'Вера Тестова', roles: role('author') },
]

export const voteOf = (
  id: number,
  memberId: number,
  answer: Answer,
  rest: Partial<VoteWire> = {},
): VoteWire => ({
  id,
  memberId,
  name: VOTERS.find((voter) => voter.memberId === memberId)!.name,
  answer,
  comment: null,
  votedAt: '2027-01-02T08:00:00.000Z',
  current: true,
  objection: null,
  replies: [],
  reactions: [],
  ...rest,
})

/** An objection that waits for `awaits`; what the server says of that is `next`. */
export const waiting = (
  status: 'no_reply' | 'replied' | 'rejected',
  awaits: 'author' | 'objector' | null = status === 'replied' ? 'objector' : 'author',
  next: string | null = null,
): NonNullable<VoteWire['objection']> => ({
  status,
  awaits,
  next,
  replyUntil: status === 'replied' ? null : '2027-01-15T21:00:00.000Z',
  rejectUntil: status === 'replied' ? '2027-01-05T15:00:00.000Z' : null,
})

export const itemOf = (
  categoryId: number | null,
  articleName: string,
  amount: string,
  rest: Partial<ItemWire> = {},
): ItemWire => ({
  lineId: 100 + (categoryId ?? 0),
  categoryId,
  articleName,
  amount,
  note: null,
  open: true,
  voters: 3,
  needed: 2,
  yes: 0,
  objections: 0,
  unanswered: 0,
  abstentions: 0,
  silent: 3,
  state: 'no_majority',
  accepted: null,
  reasons: [],
  reason: 'Не хватает голосов: 2.',
  votes: [],
  ...rest,
})

export const roundOf = (items: ItemWire[], rest: Partial<RoundWire> = {}): RoundWire => ({
  id: 21,
  budgetId: 7,
  number: 1,
  version: 1,
  stage: 'voting',
  openedAt: '2027-01-01T09:00:00.000Z',
  deadlineOn: '2027-01-12',
  deadlineMoves: [],
  finishedAt: null,
  finishedBy: null,
  latestResultAt: null,
  withdrawnAt: null,
  withdrawnBy: null,
  project: { id: 3, name: 'Учебный проект', isFund: false },
  startsOn: '2027-01-01',
  endsOn: '2027-03-31',
  currency: 'RUB',
  author: { id: 5, name: 'Игорь Набросков' },
  settings: SETTINGS,
  voters: VOTERS,
  needed: 2,
  items,
  ...rest,
})

export const NO_RIGHTS: BudgetBoardBody['rights'] = {
  memberId: null,
  editDraft: false,
  openRound: false,
  vote: false,
  noVote: null,
  reply: [],
  lift: [],
  reject: [],
  moveDeadline: null,
  withdraw: false,
  appointAuthor: false,
}

const sum = (items: ItemWire[]) =>
  items.reduce((total, { amount }) => total + BigInt(amount), 0n).toString()

/** The whole read of a budget whose latest round is `round`; the money follows from its articles. */
export const boardOfRound = (
  round: RoundWire,
  rights: Partial<BudgetBoardBody['rights']> = {},
  rest: Partial<BudgetBoardBody> = {},
): BudgetBoardBody => {
  const { items, stage } = round
  const running = stage === 'voting' || stage === 'answering'
  const inForce = items.filter(({ accepted }) => accepted === true)
  const refused = items.filter(({ accepted }) => accepted === false)
  const state = running
    ? 'in_approval'
    : stage === 'withdrawn' || inForce.length === 0
      ? 'not_approved'
      : refused.length === 0
        ? 'approved'
        : 'partly_approved'
  return {
    asOf: '2027-01-05T09:00:00.000Z',
    budget: {
      id: round.budgetId,
      name: 'Зимний цикл',
      project: round.project,
      startsOn: round.startsOn,
      endsOn: round.endsOn,
      currency: round.currency,
      author: round.author,
      state,
      limit: inForce.length === 0 ? null : sum(inForce),
      draft: null,
    },
    money: {
      total: sum(items),
      inForce: sum(inForce),
      inVote: running ? sum(items) : '0',
      notAgreed: sum(refused),
      undistributed: '0',
    },
    spending: {
      articles: [],
      withoutArticle: {
        spent: { status: 'known', amount: '0' },
        promised: { status: 'known', amount: '0' },
      },
      overallRest: null,
    },
    settings: SETTINGS,
    earlierSettings: [],
    preview: null,
    round,
    history: [],
    rights: { ...NO_RIGHTS, ...rights },
    ...rest,
  }
}
