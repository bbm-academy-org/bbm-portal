// The game world module's public library surface (spec 633, #638). Pages and
// other modules import from here, never from the files behind it.
export {
  DEFAULT_OVERLOAD_THRESHOLD,
  DEFAULT_STALE_DAYS,
  LOOKS,
  MATERIALS,
  materialOf,
  OBSTACLE_KINDS,
  PLACE_KINDS,
  PLACEABLE_LISTS,
  WORK_ROLES,
  worldSchema,
  type Goal,
  type Look,
  type Material,
  type Obstacle,
  type ObstacleKind,
  type Person,
  type Place,
  type PlaceKind,
  type Placeable,
  type PlaceableList,
  type Region,
  type Work,
  type World,
  type WorldSettings,
} from './schema'
export { parseWorld, type WorldParseResult } from './parse'
export {
  placeWorld,
  REGION_GAP,
  REGION_SIZE,
  REGION_STRIDE,
  type PlacedObject,
  type PlacedRegion,
  type PlacementResult,
  type WorldLayout,
} from './placement'
export {
  getWorld,
  resetLastValidWorlds,
  WORLD_EXAMPLE_FILE,
  WORLD_FILE_DEFAULT,
  worldFileFromEnv,
  type GetWorldOptions,
  type WorldLoad,
  type WorldLoadFailure,
} from './load'
export {
  constructionWorks,
  conveyorParts,
  currentStatuses,
  goalProgress,
  isActive,
  isStale,
  isStarted,
  keyWorks,
  obstacleOpen,
  personState,
  recipe,
  waitTarget,
  WORK_STATUS_LABELS,
  WORK_STATUSES,
  worksAt,
  worksOf,
  type CurrentStatuses,
  type PersonState,
  type StatusRecord,
  type WorkStatus,
} from './derive'
export {
  buildScene,
  problemCount,
  project,
  SCENE_CELL,
  SCENE_TILT,
  type SceneLook,
  type SceneModel,
  type SceneRegion,
  type SceneRoad,
  type SceneSprite,
} from './scene'
export {
  changeWorkStatus,
  conflictMessage,
  workStatuses,
  type StatusWorld,
  type WorkStatusChangeResult,
  type WorkStatusInput,
  type WorkStatusView,
  type WorldStatusResult,
} from './status-service'
// The acceptance-stand seed's doors (#644, tools/platform/world-acceptance-seed.ts)
// — tooling only; the portal reads and writes statuses through the service above.
export {
  overwriteWorkStatuses,
  readSavedStatuses,
  type SavedWorkStatus,
  type SeededWorkStatus,
} from './status-store'
export { worldWorkspaceEntry } from './workspace'
