'use client'

import React, { useEffect, useRef, useState } from 'react'

import type { SceneModel } from '@/lib/world'

import type { CameraView } from './camera'

/**
 * The canvas host of `/p/world` (spec 633 §D, #640). This module is loaded only
 * in the browser (`WorldGame` → `dynamic(…, { ssr: false })`), and Phaser itself
 * is imported lazily inside it, so neither the server render nor any other `/p`
 * page carries Phaser.
 *
 * The camera is mirrored into `data-zoom` / `data-scroll-x` / `data-scroll-y`
 * and readiness into `data-ready`, so an end-to-end test can tell that dragging
 * and the wheel move the camera (EARS-833) without reading pixels.
 */
export default function WorldScene({ model }: { model: SceneModel }) {
  const host = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const parent = host.current
    if (!parent) return
    let cancelled = false
    let game: { destroy: (removeCanvas: boolean) => void } | undefined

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
      game = createWorldGame(parent, {
        model,
        onView: mirror,
        onReady: () => {
          parent.dataset.ready = 'true'
          setReady(true)
        },
      })
    })()

    return () => {
      cancelled = true
      parent.removeEventListener('wheel', stopPageZoom)
      delete parent.dataset.ready
      game?.destroy(true)
    }
  }, [model])

  return (
    <div ref={host} className="wg-scene" data-world-scene aria-label="Карта мира" role="img">
      {ready ? null : (
        <p className="wg-loading" role="status">
          Мир загружается…
        </p>
      )}
    </div>
  )
}
