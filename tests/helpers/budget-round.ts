import type { BudgetBoardBody } from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import type {
  Answer,
  ItemWire,
  RoundWire,
  VoteWire,
} from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

/** The wire of one vote for the unit specs of the board (spec 746, #769 and #788): all of it invented. */
export const SETTINGS = {
  votingDays: 7,
  minVotingDays: 2,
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
  lifting: null,
  ...rest,
})

/** A standing objection; what the server says of it is `next`. */
export const waiting = (
  status: NonNullable<VoteWire['objection']>['status'],
  next = 'Ждёт ответа автора',
): NonNullable<VoteWire['objection']> => ({
  status,
  reconsiderUntil: status === 'no_reply' ? null : '2027-01-05T15:00:00.000Z',
  next,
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
  version: 1,
  putAt: '2027-01-01T09:00:00.000Z',
  changeReason: null,
  changedBy: null,
  amountBefore: null,
  termEndsAt: '2027-01-12T21:00:00.000Z',
  status: 'open',
  closedAt: null,
  passedBy: null,
  voters: 3,
  needed: 2,
  yes: 0,
  objections: 0,
  unanswered: 0,
  abstentions: 0,
  silent: 3,
  state: 'no_majority',
  reason: 'Не хватает голосов: 2.',
  votes: [],
  earlier: [],
  earlierObjections: [],
  ...rest,
})

/** The same article after its own moment. */
export const closed = (
  item: ItemWire,
  status: Exclude<ItemWire['status'], 'open'>,
  rest: Partial<ItemWire> = {},
): ItemWire => ({
  ...item,
  status,
  state: null,
  closedAt: '2027-01-04T09:00:00.000Z',
  passedBy: status === 'accepted' ? { cause: 'time', ended: 'term' } : null,
  ...rest,
})

const sum = (items: ItemWire[]) =>
  items.reduce((total, { amount }) => total + BigInt(amount), 0n).toString()

const having = (items: ItemWire[], status: ItemWire['status']) =>
  items.filter((item) => item.status === status)

/** `free` is money of no article: what a lowered amount or a removed article gave back. */
export const moneyOf = (items: ItemWire[], free = 0n): NonNullable<RoundWire['money']> => ({
  total: (BigInt(sum(items)) + free).toString(),
  inForce: sum(having(items, 'accepted')),
  inVote: sum(having(items, 'open')),
  undistributed: (BigInt(sum(having(items, 'not_accepted'))) + free).toString(),
  leftOut: sum(having(items, 'not_accepted')),
})

export const roundOf = (items: ItemWire[], rest: Partial<RoundWire> = {}): RoundWire => ({
  id: 21,
  budgetId: 7,
  openedVersion: 1,
  version: 1,
  state: 'voting',
  open: true,
  openedAt: '2027-01-01T09:00:00.000Z',
  deadlineOn: '2027-01-12',
  usualTermEndsAt: '2027-01-08T21:00:00.000Z',
  overAt: null,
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
  money: moneyOf(items),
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
  withdraw: false,
  changeAmount: [],
  takeOut: [],
  startOver: false,
  appointAuthor: false,
}

/** The whole read of a budget whose latest vote is `round`; the money follows from its articles. */
export const boardOfRound = (
  round: RoundWire,
  rights: Partial<BudgetBoardBody['rights']> = {},
  rest: Partial<BudgetBoardBody> = {},
): BudgetBoardBody => {
  const { items } = round
  const inForce = having(items, 'accepted')
  const state =
    inForce.length > 0
      ? inForce.length === items.length - having(items, 'removed').length
        ? 'approved'
        : 'partly_approved'
      : round.open
        ? 'in_approval'
        : 'draft'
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
    money: round.money,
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
    earlierRounds: [],
    history: [],
    rights: { ...NO_RIGHTS, ...rights },
    ...rest,
  }
}
