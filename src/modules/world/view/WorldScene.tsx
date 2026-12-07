'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'

import type { SceneModel } from '@/lib/world'
// Straight from the pure file: the library's index also carries the server-only reader.
import { sceneDiff } from '@/lib/world/diff'

import type { CameraView } from './camera'
import { describeDiff } from './diff-motion'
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
 *
 * Slice 8 (#645): when `version` changes — a new world file, not a status —
 * the repaint animates the diff between the drawn model and the new one
 * (EARS-872), and the diff is mirrored into `data-diff` (`describeDiff`).
 */
export interface WorldSceneProps {
  model: SceneModel
  /** The parsed world's version (`worldVersion`): a change animates the diff. */
  version: string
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

/** What the canvas shows: the model, its serialised key and its world version. */
interface Painted {
  key: string
  model: SceneModel
  version: string
}

/**
 * Paint `next` over `was`: a status change repaints in place (EARS-863); a new
 * world version also hands over the diff to animate (EARS-872) and mirrors it
 * into `data-diff`. Returns what is painted now.
 */
function repaint(
  on: WorldSceneControl,
  was: Painted,
  next: Painted,
  host: HTMLElement | null,
): Painted {
  if (was.version === next.version) {
    // `data-diff` names the diff of the version on screen, never an older one.
    if (host) delete host.dataset.diff
    on.setModel(next.model)
    return next
  }
  const diff = sceneDiff(was.model, next.model)
  if (host) host.dataset.diff = describeDiff(diff)
  on.setModel(next.model, diff)
  return next
}

export default function WorldScene({ model, version, focus, onPick }: WorldSceneProps) {
  const host = useRef<HTMLDivElement>(null)
  const control = useRef<WorldSceneControl | null>(null)
  const [ready, setReady] = useState(false)
  // A poll hands a new object each time; only a different model repaints.
  const modelKey = useMemo(() => JSON.stringify(model), [model])
  const latest = useRef({ model, modelKey, version, focus, onPick })
  // What the canvas shows: a new version's diff is taken against it.
  const painted = useRef<Painted>({ key: modelKey, model, version })
  const focusKey = focus ? `${focus.kind}:${'id' in focus ? focus.id : ''}` : ''
  // First of the effects, so the ones below (and Phaser's callbacks) see this render's props.
  useEffect(() => {
    latest.current = { model, modelKey, version, focus, onPick }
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
      painted.current = { key: first.modelKey, model: first.model, version: first.version }
      // The page may have moved on while Phaser loaded.
      created.control.setFocus(latest.current.focus)
      const now = latest.current
      if (now.modelKey !== first.modelKey) {
        painted.current = repaint(
          created.control,
          painted.current,
          { key: now.modelKey, model: now.model, version: now.version },
          parent,
        )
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
    if (!control.current) return
    const next = { key: modelKey, model: latest.current.model, version }
    if (painted.current.key !== modelKey) {
      painted.current = repaint(control.current, painted.current, next, host.current)
    } else if (painted.current.version !== version) {
      // A new version that changes nothing drawn: later repaints diff against it.
      painted.current = { ...painted.current, version }
    }
  }, [modelKey, version])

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
