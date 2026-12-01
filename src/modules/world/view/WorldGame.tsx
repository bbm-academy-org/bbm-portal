'use client'

import dynamic from 'next/dynamic'
import React from 'react'

import type { SceneModel } from '@/lib/world'

import type { WorldNotices as Notices } from './notices'
import { WorldHud } from './WorldHud'
import { WorldNotices } from './WorldNotices'

import './world.css'

// Client-only (spec 633 «Bundle»): Phaser never runs on the server, and only
// this page loads it.
const WorldScene = dynamic(() => import('./WorldScene'), {
  ssr: false,
  loading: () => (
    <p className="wg-loading" role="status">
      Мир загружается…
    </p>
  ),
})

/**
 * The full-screen game page (spec 633 «The surface», slice 6a, #640): the scene
 * under the game's own top bar and source messages. No portal chrome — the page
 * sits outside the `(workspace)` route group.
 */
export interface WorldGameProps {
  /** Null when there is no valid world to draw (EARS-815): the error replaces the scene. */
  scene: SceneModel | null
  notices: Notices
  problems: number
  asOf: string
  reread: () => Promise<{ ok: boolean }>
}

export function WorldGame({ scene, notices, problems, asOf, reread }: WorldGameProps) {
  return (
    <div data-world-game>
      {scene ? <WorldScene model={scene} /> : null}
      <WorldHud problems={problems} reread={reread} />
      <WorldNotices notices={notices} asOf={asOf} />
    </div>
  )
}
