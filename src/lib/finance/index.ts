/**
 * The finance module — the public surface of the BBM ledger (ADR-002 §3, spec
 * `docs/specs/338-ledger-core.md` EARS-323).
 *
 * Everything outside `src/lib/finance` imports from THIS file and from nowhere
 * else inside the module; the module's tables live in
 * `src/lib/platform/db/schema/finance/` and only this module may touch them
 * (ADR-004 §6). Both halves of that boundary are machine-checked by
 * `pnpm boundaries` — `module-must-not-import-foreign-tables` and
 * `route-layer-must-not-import-tables` — so a route that reaches for a table
 * handle goes red rather than merely being impolite.
 *
 * What F1a delivers, and what it deliberately does not:
 *
 *  - reference management (EARS-301…309), the fact core (EARS-310…322),
 *    conversions with frozen rates (EARS-318/319/328/329), and the balance /
 *    register / exception queries;
 *  - EVERY write is refused here, however the URL was reached, by the gate that
 *    matches its KIND: reference administration demands `platform-admin` OR
 *    `finance-entry` (EARS-330 as amended, EARS-529 as widened by owner
 *    decision 34, 2026-09-14), the ledger — posting and reversing —
 *    demands `finance-approve`, and the intake demands `finance-entry` with the
 *    submitter carve-out (EARS-501/502, #380). Reading is deliberately wider:
 *    `/p/finance` stays open to every platform member (EARS-530/EARS-325) and is
 *    gated by the surface (F1b/#357);
 *  - NO opening-balance mechanism (EARS-317): an account starts at zero and its
 *    balance is the sum of its postings, always;
 *  - NO allocation, absorption or apportionment of any kind (EARS-334): an
 *    amount reaches a cost object only by having been RECORDED with that
 *    dimension. Such views are F3 overlays computed from postings, and there is
 *    no function here that could write one;
 *  - NO edit or delete of a recorded fact (EARS-313): a correction is a reversal,
 *    alone (`reverseOperation`) or with a replacement (`correctOperation`).
 *
 * The workspace declaration and the schemas shared by the F1b surfaces are
 * exported here too; routes still reach the module through this one door.
 */

// ── who may write, and how the write is attributed (EARS-330/501/502/529; spec 201) ──
export {
  assertFinanceIntakeAccess,
  assertFinanceLedgerAccess,
  assertFinancePlatformMember,
  assertFinanceReferenceAccess,
  financeAuditContext,
  financeOperationRights,
  FINANCE_APPROVE_ROLE,
  FINANCE_ENTRY_ROLE,
  FINANCE_FLOW_ROLES,
} from './core/actor'
export type {
  FinanceActor,
  FinanceFlowRole,
  FinanceIntakeAct,
  FinanceOperationRights,
} from './core/actor'
export { FinanceAccessRefusal, FinanceRefusal } from './core/errors'
export type { AuditContext, AuditSource } from '@/lib/platform/db/transaction'

// ── F1b workspace and cabinet wire contract (EARS-324/326) ────────────────
export {
  financeAccountCreateSchema,
  financeAccountRecordSchema,
  financeAccountUpdateSchema,
  financeAdminSection,
  financeCategoryCreateSchema,
  financeCategoryRecordSchema,
  financeCategoryUpdateSchema,
  financeCurrencyCreateSchema,
  financeCurrencyRecordSchema,
  financeCurrencyUpdateSchema,
  financeProductCreateSchema,
  financeProductRecordSchema,
  financeProductUpdateSchema,
  financeProjectCreateSchema,
  financeProjectRecordSchema,
  financeProjectUpdateSchema,
  financePurposeCreateSchema,
  financePurposeRecordSchema,
  financePurposeUpdateSchema,
  financeReferenceContracts,
  financeReferenceRecordSchema,
  isFinanceReferenceResource,
} from './contract'
export type { FinanceReferenceRecord, FinanceReferenceResource } from './contract'
export { financeWorkspaceEntry } from './workspace'

// ── the invariants of a fact (EARS-311/312/320/321/327/331) ──────────────────
export {
  assertBalancedPerCurrency,
  assertPostingCurrencyMatchesAccount,
  assertProductBinding,
  assertProjectOnResultPostings,
  resolvePostingCategory,
} from './core/invariants'
export type { AccountFacts, PostingDraft } from './core/invariants'

// ── minimal-unit arithmetic (EARS-310/318/328) ───────────────────────────────
export { convertMinorUnits, costBasisAtAverage, parseRate } from './core/money'
export type { ParsedRate } from './core/money'

// ── the reference tables (EARS-301…309) ──────────────────────────────────────
export {
  createAccount,
  createCategory,
  createCurrency,
  createProduct,
  createProject,
  createPurpose,
  deleteReferenceRow,
  listAccounts,
  listCategories,
  listCurrencies,
  listProducts,
  listProjects,
  listPurposes,
  restoreAccount,
  retireReferenceRow,
  systemAccount,
  updateAccount,
  updateCategory,
  updateCurrency,
  updateProduct,
  updateProject,
  updatePurpose,
  updateReferenceRow,
} from './references'
export type {
  FinanceAccountView,
  FinanceCategoryView,
  FinanceCurrencyView,
  FinanceProductView,
  FinanceProjectView,
  FinancePurposeView,
  FinanceReferenceTable,
  FinanceReferenceUpdate,
  FinanceReferenceView,
} from './references'

// ── counterparty + missing-purpose references (spec 339 EARS-532/526) ───────
export { createCounterparty, listCounterparties, renameCounterparty } from './counterparties'
export type { FinanceCounterpartyView } from './counterparties'
export {
  assertRequestPurposeReady,
  createPurposeProposal,
  dismissPurposeProposal,
  listPendingPurposeProposalsForRequests,
  listPurposeProposals,
  resolvePurposeProposal,
} from './purpose-proposals'
export type { FinancePurposeProposalStatus, FinancePurposeProposalView } from './purpose-proposals'

// ── the fact core (EARS-310…316, EARS-320…322, EARS-327) ─────────────────────
export { recordOperation } from './operations'
export type { RecordOperationInput, RecordedOperation } from './operations'

// ── correcting and cancelling an operation (spec 736 §C, #389) ───────────────
export {
  closeReversedOperation,
  correctOperation,
  FinanceLedgerCheckRefusal,
  getOperationToCorrect,
  reverseOperation,
} from './correction/acts'
export type {
  CorrectOperationInput,
  OperationChanges,
  OperationCorrection,
  OperationToCorrect,
} from './correction/acts'
export type { LedgerBreach } from './correction/check'
export type { OperationActs } from './correction/target'

// ── entering an operation that has no request (spec 736 §B, #389) ────────────
export { enterOperation, findSimilarOperations, postEnteredOperation } from './intake/entry'
export type {
  EnterOperationInput,
  EnterOperationOutcome,
  EntryWait,
  SimilarOperation,
} from './intake/entry'
// Which fields each kind asks for and what is missing of them. The form imports
// `@/lib/finance/intake/entry-shape`, which is pure, and keeps no list of its own.
export { FIELDS_OF_KIND } from './intake/entry-shape'
export type { OperationField, OperationValues } from './intake/entry-shape'
export { lastOperationWith } from './intake/last-with'
export type { LastOperationWith } from './intake/last-with'
export { listWaitingOperations } from './intake/waiting'
export type { WaitingActs, WaitingOperation } from './intake/waiting'

// ── conversions with frozen rates (EARS-318/319/328/329) ─────────────────────
export { recordConversion } from './conversions'
export type { ConversionStepInput, RecordConversionInput } from './conversions'

// ── the intake spine (spec 339 EARS-503/504/524/525) ─────────────────────────
export {
  createIntakeItemPublic as createIntakeItem,
  createIntakeItemsPublic as createIntakeItems,
  editIntakeItemPublic as editIntakeItem,
  FinanceIntakeDuplicate,
  getIntakeItem,
  listIntakeItems,
  transitionIntakeItemPublic as transitionIntakeItem,
} from './intake/items'
export { postIntakeItemPublic as postIntakeItem } from './intake/posting'
// ── the reimbursement route (spec 339 EARS-528) ──────────────────────────────
export { createReimbursementTransfer } from './intake/reimbursement'
export type { CreateReimbursementTransferInput } from './intake/reimbursement'
export type {
  CreateDirectIntakeItemInput as CreateIntakeItemInput,
  EditIntakeItemPatch,
  FinanceIntakeBulkOutcome,
  FinanceIntakeDuplicateLine,
  FinanceIntakeItemView,
  ListIntakeItemsFilter,
} from './intake/items'
// ── expense requests (spec 339 EARS-502/508…512/531) ─────────────────────────
export {
  approveExpenseRequest,
  cancelExpenseRequest,
  confirmExpenseRequest,
  createExpenseRequest,
  editExpenseRequest,
  getExpenseRequest,
  humanFinanceDocumentVerifier,
  listExpenseRequests,
  refuseExpenseRequest,
  submitExpenseRequest,
} from './intake/requests'
export type {
  ConfirmExpenseRequestOptions,
  CreateExpenseRequestInput,
  EditExpenseRequestPatch,
  FinanceDocumentVerificationContext,
  FinanceDocumentVerificationVerdict,
  FinanceDocumentVerifier,
  FinanceExpenseRequestView,
} from './intake/requests'
// ── the owner's payment queue (spec 339 §I, EARS-535/543/544/547/548) ────────
export {
  bulkMarkExpenseRequestsPaid,
  markExpenseRequestPaid,
  markExpenseRequestReimbursed,
} from './intake/payment-acts'
export type {
  BulkAccountSideAmountPolicy,
  BulkMarkExpenseRequestsInput,
  BulkMarkExpenseRequestsResult,
  BulkMarkGroup,
  MarkExpenseRequestPaidInput,
  MarkExpenseRequestReimbursedInput,
} from './intake/payment-acts'
export { deriveExpenseRequestStage, EXPENSE_REQUEST_STAGES } from './intake/request-queue'
export type { ExpenseRequestStage, ExpenseRequestStageInput } from './intake/request-queue'
// `registerIntakeProducer` is deliberately NOT re-exported. Registration is a
// LOAD-TIME act inside the module (`./intake/sources` registers the four sources
// spec 339 fixes), and the registry is a module-global `Map` keyed by source: a
// mutator crossing the module boundary would let any caller silently redefine
// `manual` at runtime. A future producer is registered from inside
// `src/lib/finance`, the way these four are.
export {
  backfillSourceRef,
  listIntakeProducers,
  resolveIntakeProducer,
  resolveIntakeSourceRef,
  FINANCE_INTAKE_SOURCE_REF_MAX,
} from './intake/sources'
export type {
  FinanceIntakeNaturalKey,
  FinanceIntakeProducer,
  FinanceIntakeRefInput,
  FinanceIntakeSourceRefPolicy,
} from './intake/sources'
// Where a ref POINTS (#517). Server-side only by construction: it reads the
// Mattermost origin out of the environment, and a screen is handed the resolved
// string rather than the rule (see `./intake/source-url`).
export { sourceRefLabel, sourceRefToUrl } from './intake/source-url'
export type { FinanceIntakeSourceUrlEnv, FinanceIntakeSourceUrlInput } from './intake/source-url'
export {
  assertIntakeTransition,
  findIntakeTransition,
  isIntakeMoneyField,
  isTerminalIntakeStatus,
  planIntakeEdit,
  FINANCE_INTAKE_ACTS,
  FINANCE_INTAKE_MONEY_FIELDS,
  FINANCE_INTAKE_TERMINAL_STATUSES,
  FINANCE_INTAKE_TRANSITIONS,
} from './intake/status'
export type {
  FinanceIntakeTransitionAct,
  FinanceIntakeEditPlan,
  FinanceIntakeGate,
  FinanceIntakeMoneyField,
  FinanceIntakeTransition,
} from './intake/status'

// ── the confirming documents (spec 339 EARS-514/515/516/523) ─────────────────
// The raw storage capability and `storage_key` stay inside this module. Public
// callers get only gated document operations; diagnostics must not become an
// authorization or immutability bypass (EARS-516/523).
export {
  assertFinanceDocumentUpload,
  assertFinanceDocumentBytes,
  attachFinanceDocument,
  deleteFinanceDocument,
  detachFinanceDocument,
  FinanceDocumentUploadPending,
  listFinanceDocuments,
  listFinanceDocumentsByItems,
  readFinanceDocument,
  resumeFinanceDocumentUpload,
  setFinanceDocumentKind,
  uploadFinanceDocument,
  FINANCE_DOCUMENT_MAX_BYTES,
} from './documents/documents'
export type {
  FinanceDocumentContent,
  FinanceDocumentView,
  UploadFinanceDocumentInput,
} from './documents/documents'
export {
  FINANCE_DOCUMENT_KINDS,
  FINANCE_DOCUMENT_MIME_TYPES,
} from '@/lib/platform/db/schema/finance/finance-document'
export type {
  FinanceDocumentKind,
  FinanceDocumentMimeType,
} from '@/lib/platform/db/schema/finance/finance-document'

// ── the read side: balances, register, the exception list (EARS-317/333) ─────
export {
  accountBalances,
  currentMoneyOverview,
  liabilityBalances,
  listRegister,
  operationDisplayFacts,
  postingsMissingOptionalProduct,
  registerEntriesByIds,
} from './queries'
export type {
  AccountBalance,
  LiabilityBalance,
  RegisterEntry,
  MissingProductPosting,
  OperationDisplayFacts,
} from './queries'
export type { CurrentMoneyAccount, CurrentMoneyPool, CurrentMoneyValuation } from './current-money'

// ── the enums the ledger fixes (EARS-305/306/316) ────────────────────────────
export {
  FINANCE_ACCOUNT_KINDS,
  FINANCE_MONEY_ACCOUNT_KINDS,
  FINANCE_SYSTEM_ACCOUNT_KINDS,
} from '@/lib/platform/db/schema/finance/finance-account'
export type {
  FinanceAccountKind,
  FinanceMoneyAccountKind,
  FinanceSystemAccountKind,
} from '@/lib/platform/db/schema/finance/finance-account'
export { FINANCE_OPERATION_SOURCES } from '@/lib/platform/db/schema/finance/finance-operation'
export type { FinanceOperationSource } from '@/lib/platform/db/schema/finance/finance-operation'
export {
  FINANCE_INTAKE_KINDS,
  FINANCE_INTAKE_SOURCES,
  FINANCE_INTAKE_STATUSES,
} from '@/lib/platform/db/schema/finance/finance-intake-item'
export type {
  FinanceIntakeKind,
  FinanceIntakeSource,
  FinanceIntakeStatus,
} from '@/lib/platform/db/schema/finance/finance-intake-item'
export { FINANCE_PRODUCT_BINDINGS } from '@/lib/platform/db/schema/finance/finance-purpose'
export type { FinanceProductBinding } from '@/lib/platform/db/schema/finance/finance-purpose'

// ── Bank of Russia display rates (spec 339 §I, EARS-550/552/553, #548) ────────
// A presentation source for the requests queue ONLY: no posting, conversion,
// balance, current-money card or report reads these (EARS-553).
export { convertForDisplay, latestRateDate, rateOn, syncCbrRates } from './fx/store'
export type { DisplayConversion, FxSyncOptions, FxSyncSummary } from './fx/store'
export { convertAtRubRates, moscowToday, roundExact } from './fx/rates'
export type { ConvertedAmount, ExactAmount, FxRate } from './fx/rates'
export { displayRateBasis } from './fx/display-rate'
export type {
  CbrRateReason,
  DisplayRateBasis,
  DisplayRatePostingFacts,
  DisplayRateRequestSnapshot,
} from './fx/display-rate'

// ── §J market valuation — Рынок / Факт / Переплата (spec 339 §J, #558) ────────
// A comparison reading over the ledger and the CBR store: computed at read
// time, never stored, used only by the requests surfaces and the §J report
// (EARS-553's allowlist).
export {
  aggregateMarket,
  classifyIntakeItem,
  displayMarketTotals,
  groupMarket,
  MARKET_RATE_WINDOW_DAYS,
  marketQuoteCurrency,
  measureChain,
  measureIntakeItem,
  overpaymentOf,
  overpaymentWording,
  pickMarketRate,
} from './fx/market'
export type {
  DisplayMarketTotals,
  MarketChainEntry,
  MarketContext,
  MarketEntry,
  MarketGroup,
  MarketPaymentEntry,
  MarketTotals,
  MarketValuation,
  Overpayment,
} from './fx/market'
export {
  loadMarketContext,
  loadMarketEntries,
  loadMarketValuation,
  marketEntryForItem,
  marketRateOn,
} from './fx/market-valuation'
export type { MarketPeriod } from './fx/market-valuation'
export { rateSeries } from './fx/store'
export {
  createBudget,
  financeBudgetCreateSchema,
  financeBudgetUpdateSchema,
  getLiveBudget,
  retireBudget,
  updateBudget,
} from './budget/budgets'
export type {
  CreateFinanceBudgetInput,
  FinanceBudgetView,
  UpdateFinanceBudgetInput,
} from './budget/budgets'
export { getBudgetReading } from './budget/reading'

// ── approving a budget by vote (spec 746) ────────────────────────────────────
export { loadBudgetFacts } from './approval/facts'
export { evaluateBudget, evaluateProposal, votesNeeded } from './approval/result'
export type {
  BudgetFacts,
  BudgetMoney,
  BudgetResult,
  ItemResult,
  ProposalFacts,
  ProposalResult,
  StandingObjection,
} from './approval/result'
// The form imports `@/lib/finance/approval/settings` and `…/settings-contract`: they are pure.
export { APPROVAL_SETTINGS, DEFAULT_APPROVAL_SETTINGS } from './approval/settings'
export {
  FinanceStaleSettingsRefusal,
  getApprovalSettings,
  getApprovalSettingsInForce,
  saveApprovalSettings,
} from './approval/settings-admin'
export type { SaveApprovalSettingsInput } from './approval/settings-admin'
export { approvalSettingsRecordSchema } from './approval/settings-contract'
export type { ApprovalSettingsRecord } from './approval/settings-contract'
export type { ApprovalSettingName, ApprovalSettings } from './approval/settings'
export {
  appointBudgetAuthor,
  changeBudgetDetails,
  createVotedBudget,
  deleteBudgetDraft,
  FinanceStaleDraftRefusal,
  saveBudgetDraft,
  startBudgetOver,
} from './approval/drafts'
export type {
  BudgetDetailsInput,
  CreateVotedBudgetInput,
  SaveBudgetDraftInput,
} from './approval/drafts'
export { changeOpenAmount, checkOpenAmount } from './approval/amounts'
export type {
  ChangeOpenAmountInput,
  CheckOpenAmountInput,
  OpenAmountCheck,
} from './approval/amounts'
export { getVotedBudget } from './approval/views'
export { listVotedBudgets } from './approval/list'
export type { OpenVoteSummary, VotedBudgetSummary } from './approval/list'
export type { ItemWait, Turn, TurnKind, Waiter } from './approval/waiting'
export { getBudgetBoard } from './approval/board'
export type { BudgetBoard, BudgetHistoryEntry, BudgetRights } from './approval/board'
export { getRoundPreview, openBudgetRound, withdrawBudgetRound } from './approval/rounds'
export type { OpenBudgetRoundInput, RoundPreview } from './approval/rounds'
export type { LateTermWarning, TermBounds } from './approval/term'
export {
  castBudgetVotes,
  checkBudgetVotes,
  checkObjectionLift,
  checkObjectionReply,
  FinancePassRefusal,
  liftObjection,
  replyToObjection,
} from './approval/votes'
export type {
  BudgetBallotInput,
  BudgetLiftInput,
  BudgetPassCheck,
  BudgetReplyInput,
  BudgetVotesCheck,
} from './approval/votes'
export { getBudgetRound } from './approval/round-view'
export type {
  BudgetRoundItem,
  BudgetRoundView,
  BudgetVoteView,
  EarlierAmount,
  EarlierObjection,
} from './approval/round-view'
// The moves and the warnings are pure: a client component imports
// `@/lib/finance/approval/moves` and `@/lib/finance/approval/warnings`.
export { getBudgetSpending } from './approval/spending'
export type { BudgetSpending } from './approval/spending'
export type { BudgetDraftLine, BudgetDraftView, VotedBudgetView } from './approval/views'

// ── participation roles and who may vote (spec 748) ──────────────────────────
export {
  changeParticipations,
  FinanceParticipationRefusal,
  listParticipations,
} from './participation/participations'
export type { ParticipationOutcome, ParticipationView } from './participation/participations'
export { FINANCE_PARTICIPATION_LABELS } from './participation/kinds'
export { changeParticipationOnPage, getParticipationPage } from './participation/page'
export {
  participationChangedSchema,
  participationPageSchema,
  type ParticipationChanged,
  type ParticipationPage,
} from './participation/page-contract'
export { eligibleVoters } from './participation/voters'
export type { EligibleVoter, VotingRole } from './participation/voters'
export type { FinanceParticipationKind } from '@/lib/platform/db/schema/finance/finance-participation'
export type { BudgetFigure, BudgetReading } from './budget/replay'
export { getBudgetDashboard, getFirstOperationOn } from './budget/dashboard-loader'
export type { BudgetDashboardView } from './budget/dashboard-loader'
export type { BudgetDisplayCandidate } from './budget/display-currency'
export type { CbrMark } from './budget/replay'
export { BUDGET_PERIODS, parseBudgetPeriod } from './budget/dashboard'
export type {
  BudgetDashboard,
  BudgetDrillRow,
  BudgetGrouping,
  BudgetLine,
  BudgetMonth,
  BudgetPeriodKey,
  BudgetWaterlinePoint,
} from './budget/dashboard'
// ── the operations register (spec 736 §A, #737) ─────────────────────────────
// Its address is pure: a client component imports `@/lib/finance/register/address`.
export { getOperationsRegister } from './register/register'
export type {
  OperationsRegister,
  RegisterFigureMode,
  RegisterGroupHeader,
  RegisterPanel,
  RegisterRow,
  RegisterTotals,
} from './register/register'
export { getOperationCard } from './register/card'
export type { OperationCard, OperationCardLink, OperationCardStep } from './register/card'
export type { RegisterCell, RegisterSum, RegisterWithheld } from './register/values'
export type {
  BudgetVerdict,
  KnownVerdict,
  LimitEnd,
  VerdictProjection,
  VerdictState,
} from './budget/verdict'
export type { MarketChainFact, MarketChainLeg, MarketIntakeFact } from './market-facts'
