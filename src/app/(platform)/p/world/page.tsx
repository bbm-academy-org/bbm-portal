import React from 'react'

import { auth } from '@/auth'
import {
  buildScene,
  currentStatuses,
  getWorld,
  problemCount,
  workStatuses,
  type StatusRecord,
} from '@/lib/world'
import { rereadWorldAction } from '@/modules/world/actions'
import { worldNotices } from '@/modules/world/view/notices'
import { WorldGame } from '@/modules/world/view/WorldGame'

// «Мир команды» (spec 633, slice 6a, #640): the full-screen game page. It sits
// BESIDE the `(workspace)` route group, so `p/layout.tsx` gates it (EARS-801,
// EARS-802 via the (platform) root sign-in) and no portal chrome wraps it
// («The surface»). The world is read per request from the maps repo through the
// shared private-repo reader (#634/#638) and the statuses from the platform DB
// (#639); the scene model is built here, on the server, and the client only
// paints it. The page never touches the path map (EARS-803).
export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Мир команды · BBM',
}

export default async function WorldPage() {
  const load = await getWorld()
  const now = new Date()

  let scene = null
  let problems = 0
  if (load.world && load.layout) {
    const result = await workStatuses(await auth(), load)
    const saved = new Map<string, StatusRecord>(
      result.ok
        ? [...result.value].map(([id, v]) => [id, { status: v.status, changedAt: v.changedAt }])
        : [],
    )
    const statuses = currentStatuses(load.world, saved)
    scene = buildScene(load.world, load.layout, statuses, now)
    problems = problemCount(load.world, statuses, now)
  }

  return (
    <WorldGame
      scene={scene}
      notices={worldNotices(load)}
      problems={problems}
      asOf={load.asOf}
      reread={rereadWorldAction}
    />
  )
}
