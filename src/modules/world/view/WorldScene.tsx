'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'

import type { SceneModel } from '@/lib/world'

import type { CameraView } from './camera'
import type { WorldFocus, WorldTarget } from './focus'
import type { WorldSceneControl } from './phaser-scene'

/**
 * The canvas host of `/p/world` (spec 633 §D, #640). This module is loaded only
 * in the browser (`WorldGame` → `dynamic(…, { ssr: false })`), and Phaser itself
 * is imported lazily inside it, so neither the server render nor any other `/p`
 * page carries Phaser.
 *
 * The camera is mirrored into `data-zoom` / `data-scroll-x` / `data-scroll-y`
 * and readiness into `data-ready`, so an end-to-end test can tell that dragging
 * and the wheel move the camera (EARS-833) without reading pixels.
 *
 * Slice 6c (#642): the game is created ONCE; a new model (a saved status, a
 * polled change) repaints it in place and an open panel's focus dims the world
 * around its object. What the scene shows is mirrored into `data-states` (each
 * object's drawn state and each goal's «k/n») and `data-builds` (how many
 * times it was painted), so an end-to-end test can tell that a status change
 * reached the scene without a reload (EARS-863) — again without reading pixels.
 * `data-tiles` counts the far ground and road tiles baked (#667), so a
 * measurement can tell that their cache stays bounded.
 */
export interface WorldSceneProps {
  model: SceneModel
  focus: WorldFocus | null
  onPick: (target: WorldTarget) => void
}

/** The drawn state of every object that has one, and every goal's progress. */
export function sceneStates(model: SceneModel): string {
  return model.sprites
    .filter((s) => s.state || s.progress)
    .map((s) => `${s.key}=${s.progress ? `${s.progress.done}/${s.progress.total}` : s.state}`)
    .join(' ')
}

export default function WorldScene({ model, focus, onPick }: WorldSceneProps) {
  const host = useRef<HTMLDivElement>(null)
  const control = useRef<WorldSceneControl | null>(null)
  const [ready, setReady] = useState(false)
  // A poll hands a new object each time; only a different model repaints.
  const modelKey = useMemo(() => JSON.stringify(model), [model])
  const latest = useRef({ model, modelKey, focus, onPick })
  const painted = useRef(modelKey)
  const focusKey = focus ? `${focus.kind}:${'id' in focus ? focus.id : ''}` : ''
  // First of the effects, so the ones below (and Phaser's callbacks) see this render's props.
  useEffect(() => {
    latest.current = { model, modelKey, focus, onPick }
  })

  useEffect(() => {
    const parent = host.current
    if (!parent) return
    let cancelled = false
    let game: { destroy: (removeCanvas: boolean) => void } | undefined
    let builds = 0

    const mirror = (view: CameraView) => {
      parent.dataset.zoom = view.zoom.toFixed(3)
      parent.dataset.scrollX = view.scrollX.toFixed(1)
      parent.dataset.scrollY = view.scrollY.toFixed(1)
    }
    // Trackpad pinch arrives as a ctrl+wheel: keep the browser from zooming the page.
    const stopPageZoom = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault()
    }
    parent.addEventListener('wheel', stopPageZoom, { passive: false })

    void (async () => {
      // The name plates are canvas text: wait for the game's font first.
      await Promise.all([
        document.fonts?.load("800 16px 'WorldNunito'", 'Мир 0/0'),
        document.fonts?.load("900 16px 'WorldNunito'", 'Мир 0/0'),
      ]).catch(() => undefined)
      const { createWorldGame } = await import('./phaser-scene')
      if (cancelled) return
      const first = latest.current
      const created = createWorldGame(parent, {
        model: first.model,
        onView: mirror,
        onPick: (target) => latest.current.onPick(target),
        onTiles: (count) => {
          parent.dataset.tiles = String(count)
        },
        onReady: () => {
          builds += 1
          parent.dataset.builds = String(builds)
          parent.dataset.states = sceneStates(latest.current.model)
          parent.dataset.ready = 'true'
          setReady(true)
        },
      })
      game = created.game
      control.current = created.control
      painted.current = first.modelKey
      // The page may have moved on while Phaser loaded.
      created.control.setFocus(latest.current.focus)
      if (latest.current.modelKey !== first.modelKey) {
        painted.current = latest.current.modelKey
        created.control.setModel(latest.current.model)
      }
    })()

    return () => {
      cancelled = true
      parent.removeEventListener('wheel', stopPageZoom)
      delete parent.dataset.ready
      control.current = null
      game?.destroy(true)
    }
  }, [])

  useEffect(() => {
    if (!control.current || painted.current === modelKey) return
    painted.current = modelKey
    control.current.setModel(latest.current.model)
  }, [modelKey])

  useEffect(() => {
    control.current?.setFocus(latest.current.focus)
  }, [focusKey])

  return (
    <div
      ref={host}
      className="wg-scene"
      data-world-scene
      data-focus={focusKey || undefined}
      aria-label="Карта мира"
      role="img"
    >
      {ready ? null : (
        <p className="wg-loading" role="status">
          Мир загружается…
        </p>
      )}
    </div>
  )
}
