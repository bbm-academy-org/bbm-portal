'use client'

import React, { useState, useTransition } from 'react'

import type {
  AtlasModel,
  KeysPanelModel,
  PersonPanelModel,
  Problem,
  RecipePanelModel,
  WorkCardModel,
  WorkRow,
  WorkStatus,
  WorkStatusChangeResult,
} from '@/lib/world'

import type { WorldTarget } from './focus'
import { changeTime, currentWorksCount, problemsTitle, worksCount } from './format'
import { STATUS_TONES } from './status-tones'
import { WorldPanel } from './WorldPanel'

/**
 * The bodies of the game's one panel (spec 633 slice 6c, #642; design pick 3b,
 * `design-source/world/` screens card / recipe / person / person-long / index):
 * the work card with its status picker (EARS-861/862/865/866/869), the
 * person's works (EARS-860), the obstacle's keys (EARS-849), the goal's recipe
 * as a 3×2 slot grid (EARS-845) and the atlas (EARS-868). Every entry is a
 * button, so the whole set works from the keyboard (EARS-870). Status colours
 * appear only here, as the one chip (dot + label, EARS-830).
 *
 * Slice 6d (#643): the problems list (EARS-881/882) — a row per problem with
 * its type label, title, one-line reason and «Показать», which flies the
 * camera to the problem's place and lights it; the shown row reads «Показываю».
 */

type Labels = Record<WorkStatus, string>
type Open = (target: WorldTarget) => void

export type ChangeStatus = (input: {
  workId: string
  status: string
  version: number
}) => Promise<WorkStatusChangeResult>

const STATUS_ORDER: WorkStatus[] = ['not_started', 'in_progress', 'delivering', 'waiting', 'done']

/** Shown when the save request itself fails — same refusal line as a conflict. */
export const SAVE_FAILED = 'Не удалось сохранить статус — проверьте связь и попробуйте ещё раз.'

const NEXT_KEYS: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
}

/**
 * Arrow keys / Home / End move focus between the five chips (roving tabindex,
 * one tab stop for the group). Focus does not check: every check is a saved
 * write, so Space or Enter commits the focused status.
 */
function moveInPicker(event: React.KeyboardEvent<HTMLDivElement>) {
  const radios = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
  const at = radios.indexOf(document.activeElement as HTMLButtonElement)
  if (at < 0) return
  let next: number
  if (event.key in NEXT_KEYS) next = (at + NEXT_KEYS[event.key] + radios.length) % radios.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = radios.length - 1
  else return
  event.preventDefault()
  radios[next].focus()
}

export function StatusChip({ status, labels }: { status: WorkStatus; labels: Labels }) {
  const tone = STATUS_TONES[status]
  const style = { '--c': tone.dot, '--t': tone.tint, '--d': tone.text } as React.CSSProperties
  return (
    <span className="wg-chip" style={style} data-status={status}>
      <i aria-hidden="true" />
      {labels[status]}
    </span>
  )
}

interface Shown {
  status: WorkStatus
  version: number
  changedBy: string | null
  changedAt: string | null
}

export function WorkCardPanel({
  card,
  labels,
  note,
  changeStatus,
  onConflict,
  onClose,
}: {
  card: WorkCardModel
  labels: Labels
  note: string
  changeStatus: ChangeStatus
  /** Someone else changed the work: re-read the page so the scene shows it too. */
  onConflict: () => void
  onClose: () => void
}) {
  // What the last write said is newer than the page until the page catches up.
  const [after, setAfter] = useState<Shown | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [pending, setPending] = useState<WorkStatus | null>(null)
  const [, startTransition] = useTransition()
  const shown: Shown =
    after && after.version >= card.version
      ? after
      : {
          status: card.status,
          version: card.version,
          changedBy: card.changedBy,
          changedAt: card.changedAt,
        }

  const pick = (status: WorkStatus) => {
    if (!card.editable || pending) return
    setRefusal(null)
    setPending(status)
    startTransition(async () => {
      let result: WorkStatusChangeResult
      try {
        result = await changeStatus({ workId: card.id, status, version: shown.version })
      } catch {
        // The request itself failed (network, server error): nothing is known to
        // be saved, so the picker comes back on the status it showed.
        setRefusal(SAVE_FAILED)
        return
      } finally {
        setPending(null)
      }
      if (result.current) {
        setAfter({
          status: result.current.status,
          version: result.current.version,
          changedBy: result.current.changedBy,
          changedAt: changeTime(result.current.changedAt),
        })
      }
      if (!result.ok) {
        setRefusal(result.error)
        if (result.current) onConflict()
      }
    })
  }

  const checked = pending ?? shown.status
  return (
    <WorldPanel
      kind="Работа"
      title={card.title}
      subtitle={card.region ? `${card.place} · ${card.region}` : card.place}
      note={note}
      onClose={onClose}
      panel="card"
    >
      <dl className="wg-facts">
        <div>
          <dt>Человек</dt>
          <dd>{card.person ?? 'никто не взялся'}</dd>
        </div>
        <div>
          <dt>Последним менял</dt>
          <dd data-world-last-change>
            {shown.changedAt
              ? `${shown.changedBy ?? 'участник'}, ${shown.changedAt}`
              : (shown.changedBy ?? 'ещё никто')}
          </dd>
        </div>
      </dl>
      <h3 className="wg-h3">Статус</h3>
      <div
        className="wg-picker"
        role="radiogroup"
        aria-label="Статус работы"
        aria-busy={pending !== null}
        aria-disabled={!card.editable || undefined}
        data-world-status={shown.status}
        data-world-version={shown.version}
        onKeyDown={moveInPicker}
      >
        {STATUS_ORDER.map((status) => (
          <button
            key={status}
            type="button"
            role="radio"
            aria-checked={checked === status}
            tabIndex={checked === status ? 0 : -1}
            // Not `disabled` while a save runs: a disabled button drops the
            // keyboard focus to <body>. `pick` ignores clicks while pending.
            aria-disabled={!card.editable || pending !== null || undefined}
            onClick={() => pick(status)}
          >
            <StatusChip status={status} labels={labels} />
          </button>
        ))}
      </div>
      {refusal ? (
        <p className="wg-refusal" role="alert" data-world-refusal>
          {refusal}
        </p>
      ) : null}
    </WorldPanel>
  )
}

function Rows({
  rows,
  labels,
  open,
  who,
}: {
  rows: WorkRow[]
  labels: Labels
  open: Open
  /** Show who does the work instead of where. */
  who?: boolean
}) {
  return (
    <ul className="wg-rows">
      {rows.map((row) => (
        <li key={row.id}>
          <button
            type="button"
            className="wg-row"
            onClick={() => open({ kind: 'work', id: row.id })}
          >
            <span>
              <b>{row.title}</b>
              <small>{who ? (row.person ?? 'никто не взялся') : row.place}</small>
            </span>
            <StatusChip status={row.status} labels={labels} />
          </button>
        </li>
      ))}
    </ul>
  )
}

export function PersonPanel({
  person,
  labels,
  note,
  open,
  onClose,
}: {
  person: PersonPanelModel
  labels: Labels
  note: string
  open: Open
  onClose: () => void
}) {
  return (
    <WorldPanel
      kind="Человек"
      title={person.name}
      subtitle={currentWorksCount(person.works.length)}
      note={note}
      onClose={onClose}
      panel="person"
    >
      {person.works.length > 0 ? (
        <Rows rows={person.works} labels={labels} open={open} />
      ) : (
        <p className="wg-empty">Работ в мире нет.</p>
      )}
    </WorldPanel>
  )
}

export function KeysPanel({
  obstacle,
  labels,
  note,
  open,
  onClose,
}: {
  obstacle: KeysPanelModel
  labels: Labels
  note: string
  open: Open
  onClose: () => void
}) {
  const done = obstacle.keys.filter((k) => k.status === 'done').length
  return (
    <WorldPanel
      kind="Препятствие"
      title={obstacle.title}
      subtitle={`${obstacle.open ? 'Открыто' : 'Закрыто'}${obstacle.region ? ` · ${obstacle.region}` : ''}`}
      note={note}
      onClose={onClose}
      panel="keys"
    >
      <div className="wg-rhead">
        <h3 className="wg-h3">Ключи</h3>
        <span className="wg-tally">
          <b>{done}</b> из {obstacle.keys.length}
        </span>
      </div>
      {obstacle.keys.length > 0 ? (
        <Rows rows={obstacle.keys} labels={labels} open={open} who />
      ) : (
        <p className="wg-empty">У препятствия нет ключей.</p>
      )}
    </WorldPanel>
  )
}

function Tick() {
  return (
    <span className="wg-ok" aria-label="готово">
      <svg className="wg-li" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12.5 L10 17 L19 7" />
      </svg>
    </span>
  )
}

export function RecipePanel({
  goal,
  note,
  open,
  onClose,
}: {
  goal: RecipePanelModel
  note: string
  open: Open
  onClose: () => void
}) {
  return (
    <WorldPanel
      kind="Цель"
      title={goal.title}
      subtitle={goal.region || undefined}
      note={note}
      onClose={onClose}
      panel="recipe"
    >
      <div className="wg-rhead">
        <h3 className="wg-h3">Что нужно собрать</h3>
        <span className="wg-tally" data-world-recipe-count>
          <b>{goal.done}</b> из {goal.total}
        </span>
      </div>
      <ol className="wg-slots">
        {goal.slots.map((slot) => (
          <li
            key={slot.workId}
            className={slot.done ? 'wg-done' : slot.nobody ? 'wg-miss wg-nobody' : 'wg-miss'}
          >
            <button
              type="button"
              className="wg-slotbtn"
              onClick={() => open({ kind: 'work', id: slot.workId })}
            >
              <span className="wg-slot">
                {slot.nobody ? null : (
                  // eslint-disable-next-line @next/next/no-img-element -- a game sprite, drawn as is
                  <img src={`/p/world/${slot.item}.png`} alt="" />
                )}
                {slot.done ? <Tick /> : <span className="wg-state">{slot.state}</span>}
              </span>
              <b>{slot.title}</b>
              <small>{slot.who}</small>
            </button>
          </li>
        ))}
      </ol>
    </WorldPanel>
  )
}

export function AtlasPanel({
  atlas,
  labels,
  note,
  open,
  onClose,
}: {
  atlas: AtlasModel
  labels: Labels
  note: string
  open: Open
  onClose: () => void
}) {
  return (
    <WorldPanel
      kind="Атлас"
      title="Всё, что есть в мире"
      subtitle="Выберите строку, чтобы перейти к месту"
      note={note}
      onClose={onClose}
      panel="atlas"
    >
      <div className="wg-atlas">
        <h3 className="wg-h3">Цели</h3>
        <ul className="wg-rows wg-tight">
          {atlas.goals.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                className="wg-row"
                onClick={() => open({ kind: 'goal', id: g.id })}
              >
                <b>{g.title}</b>
                <em>
                  {g.done} из {g.total}
                </em>
              </button>
            </li>
          ))}
        </ul>
        <h3 className="wg-h3">Препятствия</h3>
        <ul className="wg-rows wg-tight">
          {atlas.obstacles.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                className="wg-row"
                onClick={() => open({ kind: 'obstacle', id: o.id })}
              >
                <b>{o.title}</b>
                <em>{o.open ? 'открыто' : 'закрыто'}</em>
              </button>
            </li>
          ))}
        </ul>
        <h3 className="wg-h3">Люди</h3>
        <ul className="wg-rows wg-tight">
          {atlas.people.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="wg-row"
                onClick={() => open({ kind: 'person', id: p.id })}
              >
                <b>{p.name}</b>
                <em>{worksCount(p.works)}</em>
              </button>
            </li>
          ))}
        </ul>
        {/* Works nobody does that are neither a key nor a recipe input: no
            other list reaches them (#720). Under their place, revealed only. */}
        {atlas.places.length > 0 ? (
          <>
            <h3 className="wg-h3">Места</h3>
            {atlas.places.map((place) => (
              <div key={place.id} className="wg-place">
                <small id={`wg-place-${place.id}`}>{place.title}</small>
                <ul className="wg-rows wg-tight" aria-labelledby={`wg-place-${place.id}`}>
                  {place.works.map((w) => (
                    <li key={w.id}>
                      <button
                        type="button"
                        className="wg-row"
                        onClick={() => open({ kind: 'work', id: w.id })}
                      >
                        <b>{w.title}</b>
                        <em>{labels[w.status]}</em>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        ) : null}
      </div>
    </WorldPanel>
  )
}

export function ProblemsPanel({
  problems,
  shown,
  note,
  show,
  onClose,
}: {
  problems: Problem[]
  /** The id of the row whose place the camera shows; null — none yet. */
  shown: string | null
  note: string
  show: (problem: Problem) => void
  onClose: () => void
}) {
  return (
    <WorldPanel
      kind="Что мешает"
      title={problems.length > 0 ? problemsTitle(problems.length) : 'Ничего не мешает'}
      subtitle={problems.length > 0 ? 'Выберите строку, камера покажет место' : undefined}
      note={note}
      onClose={onClose}
      panel="problems"
    >
      {problems.length > 0 ? (
        <ul className="wg-rows">
          {problems.map((p) => {
            const on = p.id === shown
            return (
              <li key={p.id}>
                <div
                  className="wg-row wg-prob"
                  data-on={on || undefined}
                  data-world-problem={p.id}
                  data-kind={p.kind}
                  data-target={`${p.target.kind}:${p.target.id}`}
                >
                  <span>
                    <small className="wg-plabel">{p.label}</small>
                    <b>{p.title}</b>
                    <small>{p.reason}</small>
                  </span>
                  <button
                    type="button"
                    className="wg-btn"
                    aria-pressed={on}
                    aria-label={`${on ? 'Показываю' : 'Показать'}: ${p.title}`}
                    onClick={() => show(p)}
                  >
                    {on ? 'Показываю' : 'Показать'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="wg-empty">Сейчас ничего не мешает.</p>
      )}
    </WorldPanel>
  )
}
