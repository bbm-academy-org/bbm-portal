import type { WorkspaceModule } from '@/lib/workspace/contract'

/**
 * The game world's workspace declaration (spec 633 EARS-801, #640): a launcher
 * tile and a switcher entry for `/p/world`. The page itself is a full-screen
 * game page outside the workspace chrome (spec 633 «The surface»); the tile is
 * how the portal leads to it, «← На портал» is the way back.
 */
export const worldWorkspaceEntry: WorkspaceModule = {
  kind: 'internal',
  slug: 'world',
  name: 'Мир команды',
  description: 'Игровая карта работ команды',
  href: '/p/world',
  icon: 'world',
}
