/**
 * Contractor-process module (#545) — «Работа с исполнителями»: the schema and
 * the validator of the process drawn at `/p/finance/contractor-process`. The
 * data is `content/finance/contractor-process.json`, committed in this repo.
 * Nothing here may import CMS internals (enforced by dependency-cruiser).
 */
export { parseContractorProcess } from './parse'
export type { ContractorProcessParseResult } from './parse'
export { contractorProcessSchema } from './schema'
export type {
  ContractorProcess,
  ProcessEdge,
  ProcessLane,
  ProcessStage,
  ProcessStep,
  ProcessSubprocess,
} from './schema'
