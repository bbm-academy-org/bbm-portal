import React from 'react'

import { auth } from '@/auth'
import {
  buildScene,
  currentStatuses,
  getWorld,
  workStatuses,
  worldPanels,
  worldProblems,
  worldVersion,
  type Problem,
  type StatusRecord,
  type WorldPanels,
} from '@/lib/world'
import { changeWorkStatusAction, rereadWorldAction } from '@/modules/world/actions'
import { worldNotices } from '@/modules/world/view/notices'
import { WorldGame } from '@/modules/world/view/WorldGame'

// «Мир команды» (spec 633, slice 6a, #640): the full-screen game page. It sits
// BESIDE the `(workspace)` route group, so `p/layout.tsx` gates it (EARS-801,
// EARS-802 via the (platform) root sign-in) and no portal chrome wraps it
// («The surface»). The world is read per request from the maps repo through the
// shared private-repo reader (#634/#638) and the statuses from the platform DB
// (#639); the scene model is built here, on the server, and the client only
// paints it. The page never touches the path map (EARS-803). Slice 6c (#642)
// adds the panels' models and the status write; the client re-renders the page
// on its 30 s / tab-return checks (EARS-871); the world's version lets the
// scene animate a new file's diff (EARS-872, #645).
export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Мир команды · BBM',
}

export default async function WorldPage() {
  const load = await getWorld()
  const now = new Date()

  let scene = null
  let problems: Problem[] = []
  let panels: WorldPanels | null = null
  if (load.world && load.layout) {
    const result = await workStatuses(await auth(), load)
    const views = result.ok ? result.value : new Map()
    const saved = new Map<string, StatusRecord>(
      [...views].map(([id, v]) => [id, { status: v.status, changedAt: v.changedAt }]),
    )
    const statuses = currentStatuses(load.world, saved)
    scene = buildScene(load.world, load.layout, statuses, now)
    // «Что мешает» and its list (slices 6a/6d, EARS-881): one model for both.
    problems = worldProblems(load.world, statuses, now)
    // The cards, lists, recipes and atlas of slice 6c (#642), from the same statuses.
    panels = worldPanels(load.world, views, { example: load.example, layout: load.layout })
  }

  return (
    <WorldGame
      scene={scene}
      version={load.world ? worldVersion(load.world) : ''}
      notices={worldNotices(load)}
      problems={problems}
      panels={panels}
      asOf={load.asOf}
      reread={rereadWorldAction}
      changeStatus={changeWorkStatusAction}
    />
  )
}
