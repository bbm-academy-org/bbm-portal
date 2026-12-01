import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { WORK_STATUSES } from '@/lib/world/derive'
import { worldWorkspaceEntry } from '@/lib/world/workspace'
import {
  centreOn,
  dragPan,
  MAX_ZOOM,
  MIN_ZOOM,
  wheelZoom,
  worldPoint,
} from '@/modules/world/view/camera'
import { worldNotices } from '@/modules/world/view/notices'
import { STATUS_TONES } from '@/modules/world/view/status-tones'
import { WorldHud } from '@/modules/world/view/WorldHud'
import { WorldNotices } from '@/modules/world/view/WorldNotices'

/**
 * The `/p/world` page shell of slice 6a (spec 633 §A, §B, «The surface», #640):
 * the gate without the chrome, the launcher tile, the game's top bar, and the
 * source messages as game UI. The scene's content is `world-scene.spec.ts`.
 */

const ROOT = process.cwd()
const el = React.createElement

let session: unknown = { user: { name: 'Анна Ковалёва', roles: ['platform-user'] } }
let pathname = '/p/world'

vi.mock('@/auth', () => ({ auth: async () => session, signOut: async () => undefined }))
vi.mock('next/headers', () => ({
  headers: async () => new Map([['x-platform-pathname', pathname]]),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`)
  },
  forbidden: () => {
    throw new Error('forbidden')
  },
}))

beforeEach(() => {
  session = { user: { name: 'Анна Ковалёва', roles: ['platform-user'] } }
  pathname = '/p/world'
})

function dom(html: string): HTMLDivElement {
  const host = document.createElement('div')
  host.innerHTML = html
  return host
}

async function renderGate(): Promise<HTMLDivElement> {
  const { default: Gate } = await import('@/app/(platform)/p/layout')
  return dom(renderToStaticMarkup(await Gate({ children: el('main', { id: 'world' }) })))
}

describe('the /p layout split (spec 633 «The surface»; spec 311 EARS-425 carve-out)', () => {
  it('EARS-801: /p/world opens for a member with the platform role, with no portal chrome', async () => {
    const host = await renderGate()
    expect(host.querySelector('#world')).not.toBe(null)
    // EARS-425 carve-out: the gate layout draws no bar, no switcher, no sign-out.
    expect(host.querySelector('[data-top-bar]')).toBe(null)
    expect(host.querySelector('[data-app-switcher]')).toBe(null)
    expect(host.textContent).not.toContain('Выйти')
  })

  it('EARS-802: a visitor with no session is sent to sign-in before the world', async () => {
    session = null
    await expect(renderGate()).rejects.toThrow(/^redirect:/)
  })

  it('EARS-801: a session without the platform role is refused', async () => {
    session = { user: { name: 'Гость', roles: [] } }
    await expect(renderGate()).rejects.toThrow('forbidden')
  })

  it('EARS-425: the bar and the kit theme live in the (workspace) group, the gate layout imports neither', () => {
    const gate = readFileSync(join(ROOT, 'src/app/(platform)/p/layout.tsx'), 'utf8')
    const chrome = readFileSync(join(ROOT, 'src/app/(platform)/p/(workspace)/layout.tsx'), 'utf8')
    expect(gate).not.toMatch(/^import .*(TopBar|AppSwitcher|@\/ui\/)/m)
    expect(gate).not.toMatch(/signOut\(|<TopBar/)
    expect(chrome).toMatch(/import '@\/ui\/theme\.css'/)
    expect(chrome).toMatch(/<TopBar/)
    expect(chrome).not.toMatch(/resolveClaimGate/)
  })

  it('EARS-425: every pre-existing workspace page lives in the (workspace) group; /p/world sits beside it', () => {
    const p = join(ROOT, 'src/app/(platform)/p')
    const besideGroup = readdirSync(p).filter((name) => statSync(join(p, name)).isDirectory())
    expect(besideGroup.sort()).toEqual(['(workspace)', 'world'])
    const inGroup = readdirSync(join(p, '(workspace)'))
    for (const app of [
      'admin',
      'finance',
      'hours',
      'okr',
      'path',
      'processes',
      'vote',
      'page.tsx',
    ]) {
      expect(inGroup).toContain(app)
    }
  })

  it('EARS-801: the world is a launcher tile, via its own workspace entry', () => {
    expect(worldWorkspaceEntry).toMatchObject({ kind: 'internal', href: '/p/world' })
  })
})

describe('the page never touches the path map (EARS-803)', () => {
  it('EARS-803: no world page or view file links to, reads from or changes the path map', () => {
    const files = [
      ...walk(join(ROOT, 'src/app/(platform)/p/world')),
      ...walk(join(ROOT, 'src/modules/world')),
    ]
    expect(files.length).toBeGreaterThan(3)
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).not.toMatch(/path-map|\/p\/path\b|pathMap/)
    }
  })
})

describe('the game top bar (spec 633 «The surface»)', () => {
  const hud = (problems = 3) =>
    dom(renderToStaticMarkup(el(WorldHud, { problems, reread: async () => ({ ok: true }) })))

  it('carries exactly «← На портал», «Мир команды», «Атлас», «Что мешает N» and «Перечитать мир»', () => {
    const host = hud(4)
    expect(host.querySelector('[data-world-back]')?.getAttribute('href')).toBe('/p')
    expect(host.querySelector('[data-world-back]')?.textContent).toContain('На портал')
    expect(host.querySelector('h1')?.textContent).toBe('Мир команды')
    expect(host.querySelector('[data-world-atlas]')?.textContent).toContain('Атлас')
    expect(host.querySelector('[data-world-problems]')?.textContent).toBe('Что мешает4')
    expect(host.querySelector('[data-world-reread]')?.getAttribute('aria-label')).toBe(
      'Перечитать мир',
    )
    expect(host.querySelectorAll('a, button')).toHaveLength(4)
  })
})

describe('source messages as game UI (EARS-809, EARS-813–816)', () => {
  const base = {
    world: {} as never,
    example: false,
    errors: [] as string[],
    file: 'bbm-academy-org/path-maps@main · worlds/stand.yaml',
    stale: false,
  }
  const render = (load: Parameters<typeof worldNotices>[0]) =>
    dom(
      renderToStaticMarkup(
        el(WorldNotices, { notices: worldNotices(load), asOf: '2026-12-01T10:00:00Z' }),
      ),
    )

  it('EARS-809: WHILE the world is the public example the page says «пример, не рабочий мир»', () => {
    const host = render({ ...base, example: true, file: 'content/world/example.yaml' })
    expect(
      host.querySelector('[data-world-notice="example"]')?.textContent?.toLowerCase(),
    ).toContain('пример, не рабочий мир')
    expect(render(base).querySelector('[data-world-notice="example"]')).toBe(null)
  })

  it('EARS-813/814: an invalid newest file keeps the world and names the place of the error', () => {
    const host = render({
      ...base,
      failure: { kind: 'parse' },
      errors: ['works → town-key: ссылка на несуществующее место «client-shop»'],
      message: `Новая версия мира в ${base.file} содержит ошибки — показан последний корректный мир`,
    })
    const note = host.querySelector('[data-world-notice="invalid"]')!
    expect(note.textContent).toContain('показан последний корректный мир')
    expect(note.textContent).toContain('town-key')
    expect(host.querySelector('[data-world-error]')).toBe(null)
  })

  it('EARS-815: with no valid world a Russian error naming the repository and the file replaces the scene', () => {
    const host = render({
      ...base,
      world: null,
      failure: { kind: 'parse' },
      errors: ['regions → capital: не заполнено'],
      message: `Нет корректного мира для показа: файл ${base.file} содержит ошибки`,
    })
    const error = host.querySelector('[data-world-panel]')!
    expect(error.getAttribute('role')).toBe('alert')
    expect(error.textContent).toContain('bbm-academy-org/path-maps@main · worlds/stand.yaml')
    expect(error.textContent).toContain('regions → capital')
  })

  it('EARS-815: a «Перечитать» inside the floor on a never-read file shows the no-world error, not a press error (#647)', () => {
    // getWorld() after a re-thrown read: no kept world, a read failure.
    const notices = worldNotices({
      ...base,
      world: null,
      failure: { kind: 'read', reason: 'unknown' },
      errors: ['ошибка чтения'],
      message: `Мир не прочитан: ${base.file} — ошибка чтения`,
    })
    expect(notices.blocking?.message).toContain(base.file)
    expect(notices.stale).toBe(null)
  })

  it('EARS-816: an unreachable repository with a cached copy shows the world with «данные могли устареть»', () => {
    const readFailed = render({
      ...base,
      failure: { kind: 'read', reason: 'unknown' },
      errors: ['GitHub не отвечает'],
      stale: true,
    })
    expect(
      readFailed.querySelector('[data-world-notice="stale"]')?.textContent?.toLowerCase(),
    ).toContain('данные могли устареть')
    // The reader's own stale copy (GitHub failed, the raw cache served) says the same.
    expect(render({ ...base, stale: true }).querySelector('[data-world-notice="stale"]')).not.toBe(
      null,
    )
    expect(render(base).querySelector('[data-world-notice]')).toBe(null)
  })
})

describe('the camera (EARS-833)', () => {
  const size = { width: 1440, height: 900 }

  it('EARS-833: dragging moves the world with the pointer', () => {
    const view = centreOn({ x: 500, y: 400 }, size, 1)
    const moved = dragPan(view, { x: 100, y: -40 })
    expect(moved.scrollX).toBe(view.scrollX - 100)
    expect(moved.scrollY).toBe(view.scrollY + 40)
    expect(dragPan({ ...view, zoom: 2 }, { x: 100, y: 0 }).scrollX).toBe(view.scrollX - 50)
  })

  it('EARS-833: the wheel zooms about the pointer — the point under it stays under it', () => {
    const view = centreOn({ x: 500, y: 400 }, size, 1)
    const pointer = { x: 300, y: 200 }
    const before = worldPoint(view, pointer, size)
    const zoomedIn = wheelZoom(view, pointer, -200, size)
    expect(zoomedIn.zoom).toBeGreaterThan(1)
    const after = worldPoint(zoomedIn, pointer, size)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
    expect(wheelZoom(view, pointer, 200, size).zoom).toBeLessThan(1)
  })

  it('EARS-833: a trackpad pinch (ctrl+wheel, small deltas) zooms too, within bounds', () => {
    const view = centreOn({ x: 0, y: 0 }, size, 1)
    expect(wheelZoom(view, { x: 720, y: 450 }, -10, size, true).zoom).toBeGreaterThan(1.05)
    expect(wheelZoom(view, { x: 720, y: 450 }, -1e6, size).zoom).toBe(MAX_ZOOM)
    expect(wheelZoom(view, { x: 720, y: 450 }, 1e6, size).zoom).toBe(MIN_ZOOM)
  })
})

describe('status colours (EARS-830)', () => {
  it('EARS-830: at most five status colours, one per status', () => {
    expect(Object.keys(STATUS_TONES).sort()).toEqual([...WORK_STATUSES].sort())
    expect(new Set(Object.values(STATUS_TONES).map((t) => t.dot)).size).toBeLessThanOrEqual(5)
  })

  it('EARS-830: the scene never reads a status colour — only the game panels may', () => {
    const view = join(ROOT, 'src/modules/world/view')
    for (const file of ['phaser-scene.ts', 'WorldScene.tsx']) {
      const source = readFileSync(join(view, file), 'utf8')
      expect(source, file).not.toMatch(/status-tones|STATUS_TONES|\.status\b/)
    }
  })
})

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return walk(full)
    return /\.(ts|tsx)$/.test(name) ? [full] : []
  })
}
