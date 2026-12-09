'use client'

import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useRef, useState } from 'react'

import type { Problem, SceneModel, WorldPanels } from '@/lib/world'

import type { WorldFocus, WorldTarget } from './focus'
import { EXAMPLE_NOTE, freshness } from './format'
import type { WorldNotices as Notices } from './notices'
import { pollWorld } from './polling'
import { WorldHud } from './WorldHud'
import { WorldNotices } from './WorldNotices'
import {
  AtlasPanel,
  KeysPanel,
  PersonPanel,
  ProblemsPanel,
  RecipePanel,
  WorkCardPanel,
  type ChangeStatus,
} from './WorldPanels'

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
 *
 * Slice 6c (#642): one panel at a time, docked right — the work card, the
 * person's works, the obstacle's keys, the goal's recipe or the atlas — opened
 * by a click in the scene or from another panel; Escape or «Закрыть» closes
 * it and gives the focus back to where it was. While open, the scene dims
 * around its object. The page re-reads itself every 30 s and on returning to
 * the tab (EARS-871); a panel stays open across the re-read and shows the new
 * data.
 *
 * Slice 6d (#643): «Что мешает» opens the problems list (EARS-881) as the same
 * panel; «Показать» on a row keeps the list open, flies the camera to the
 * problem's place and lights it above the dimmed world (EARS-882). The shown
 * row is kept across re-reads while the problem is still listed.
 */
export interface WorldGameProps {
  /** Null when there is no valid world to draw (EARS-815): the error replaces the scene. */
  scene: SceneModel | null
  /** The shown world's version (`worldVersion`); a change animates the scene's diff (EARS-872). */
  version: string
  notices: Notices
  /** The current problems (EARS-881); their number is on «Что мешает». */
  problems: Problem[]
  /** The panels' models; null with no world. */
  panels: WorldPanels | null
  asOf: string
  reread: () => Promise<{ ok: boolean }>
  changeStatus: ChangeStatus
}

type Open = WorldTarget | { kind: 'atlas' } | { kind: 'problems' }

export function WorldGame({
  scene,
  version,
  notices,
  problems,
  panels,
  asOf,
  reread,
  changeStatus,
}: WorldGameProps) {
  const router = useRouter()
  const [open, setOpen] = useState<Open | null>(null)
  // The problems list's shown row (EARS-882); it lives only while the list is open.
  const [shownProblem, setShownProblem] = useState<string | null>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const [now, setNow] = useState(() => new Date())

  // EARS-871: statuses and a new world version, every 30 s and on tab return.
  useEffect(
    () =>
      pollWorld(() => {
        setNow(new Date())
        router.refresh()
      }, document),
    [router],
  )

  const show = useCallback((next: Open) => {
    // Remember where the keyboard was before the first panel opened.
    if (!document.querySelector('[data-world-panel]:not([data-placement="center"])')) {
      returnFocus.current = document.activeElement as HTMLElement | null
    }
    setNow(new Date())
    setShownProblem(null)
    setOpen(next)
  }, [])

  const close = useCallback(() => {
    setOpen(null)
    setShownProblem(null)
    const back = returnFocus.current
    returnFocus.current = null
    if (back?.isConnected) back.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  // A panel of an object that left the file is not shown (EARS-867: it is no
  // longer drawn); it comes back if the object returns while still selected.
  const panel = open && panels ? panelOf(open, panels) : null

  const note = panels?.example ? EXAMPLE_NOTE : freshness(asOf, now)
  const shown =
    panel?.kind === 'problems' ? (problems.find((p) => p.id === shownProblem) ?? null) : null
  const focus: WorldFocus | null = !panel
    ? null
    : panel.kind === 'work'
      ? { kind: 'work', id: panel.card.id, placeId: panel.card.placeId }
      : panel.kind === 'atlas'
        ? { kind: 'atlas' }
        : panel.kind === 'problems'
          ? (shown?.target ?? { kind: 'problems' })
          : { kind: panel.kind, id: panel.id }

  return (
    <div data-world-game data-panel-open={panel ? panel.kind : undefined}>
      {scene ? <WorldScene model={scene} version={version} focus={focus} onPick={show} /> : null}
      <WorldHud
        problems={problems.length}
        problemsOpen={panel?.kind === 'problems'}
        onProblems={
          panels
            ? () => (panel?.kind === 'problems' ? close() : show({ kind: 'problems' }))
            : undefined
        }
        reread={reread}
        atlasOpen={panel?.kind === 'atlas'}
        onAtlas={
          panels ? () => (panel?.kind === 'atlas' ? close() : show({ kind: 'atlas' })) : undefined
        }
      />
      <WorldNotices notices={notices} asOf={asOf} />
      {panels && panel ? (
        <PanelView
          key={
            panel.kind === 'atlas' || panel.kind === 'problems'
              ? panel.kind
              : `${panel.kind}:${panel.id}`
          }
          panel={panel}
          panels={panels}
          problems={problems}
          shownProblem={shown?.id ?? null}
          showProblem={(p) => setShownProblem(p.id)}
          note={note}
          open={show}
          close={close}
          changeStatus={changeStatus}
          refresh={() => router.refresh()}
        />
      ) : null}
    </div>
  )
}

type Resolved =
  | { kind: 'work'; id: string; card: WorldPanels['cards'][string] }
  | { kind: 'person'; id: string }
  | { kind: 'obstacle'; id: string }
  | { kind: 'goal'; id: string }
  | { kind: 'atlas' }
  | { kind: 'problems' }

function panelOf(open: Open, panels: WorldPanels): Resolved | null {
  switch (open.kind) {
    case 'atlas':
    case 'problems':
      return open
    case 'work': {
      const card = panels.cards[open.id]
      return card ? { kind: 'work', id: open.id, card } : null
    }
    case 'person':
      return panels.people[open.id] ? open : null
    case 'obstacle':
      return panels.obstacles[open.id] ? open : null
    case 'goal':
      return panels.goals[open.id] ? open : null
  }
}

function PanelView({
  panel,
  panels,
  problems,
  shownProblem,
  showProblem,
  note,
  open,
  close,
  changeStatus,
  refresh,
}: {
  panel: Resolved
  panels: WorldPanels
  problems: Problem[]
  shownProblem: string | null
  showProblem: (problem: Problem) => void
  note: string
  open: (target: Open) => void
  close: () => void
  changeStatus: ChangeStatus
  refresh: () => void
}) {
  switch (panel.kind) {
    case 'work':
      return (
        <WorkCardPanel
          card={panel.card}
          labels={panels.labels}
          note={note}
          changeStatus={changeStatus}
          onConflict={refresh}
          onClose={close}
        />
      )
    case 'person':
      return (
        <PersonPanel
          person={panels.people[panel.id]}
          labels={panels.labels}
          note={note}
          open={open}
          onClose={close}
        />
      )
    case 'obstacle':
      return (
        <KeysPanel
          obstacle={panels.obstacles[panel.id]}
          labels={panels.labels}
          note={note}
          open={open}
          onClose={close}
        />
      )
    case 'goal':
      return <RecipePanel goal={panels.goals[panel.id]} note={note} open={open} onClose={close} />
    case 'atlas':
      return (
        <AtlasPanel
          atlas={panels.atlas}
          labels={panels.labels}
          note={note}
          open={open}
          onClose={close}
        />
      )
    case 'problems':
      return (
        <ProblemsPanel
          problems={problems}
          shown={shownProblem}
          note={note}
          show={showProblem}
          onClose={close}
        />
      )
  }
}
