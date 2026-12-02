#!/usr/bin/env node
// Measures the /p/world scene on a running stand (#667): time to a drawn scene,
// frame rate while idle / dragging / zooming, long tasks across the zoom-out
// over the near/far switch, a long pan at the lowest zoom with the most far
// tiles baked at once, and what one live poll costs. The session is minted with the stand's AUTH_SECRET (as
// tests/e2e/support/platform-session.ts does), so no IdP is needed.
//
//   node --env-file=.env tools/world/measure-perf.mjs http://localhost:3001 [label] [runs]
//   (a production build: http://portal.bbm.academy:3001 — mapped to 127.0.0.1)
//
// Prints one JSON line per run. Read-only: it writes nothing to the stand.
import { chromium } from '@playwright/test'
import { encode } from 'next-auth/jwt'

const base = process.argv[2] ?? 'http://localhost:3001'
const label = process.argv[3] ?? 'run'
const runs = Number(process.argv[4] ?? 3)
const headless = process.env.HEADED !== '1'

const secret = process.env.AUTH_SECRET
if (!secret) throw new Error('AUTH_SECRET is not set (run with --env-file=.env)')

const cookieName = 'authjs.session-token'
const token = await encode({
  token: {
    email: 'perf-667@example.com',
    name: 'perf',
    sub: 'perf-667@example.com',
    roles: ['platform-user'],
  },
  secret,
  salt: cookieName,
  maxAge: 60 * 30,
})

const browser = await chromium.launch({
  headless,
  args: [
    '--enable-gpu',
    // ANGLE's Direct3D 11 backend exists on Windows only.
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
    '--ignore-gpu-blocklist',
    // A production build serves the platform only on its real host
    // (src/lib/platform/hostAllowlist.ts): point that name at the local stand.
    ...(new URL(base).hostname === 'localhost'
      ? []
      : [`--host-resolver-rules=MAP ${new URL(base).hostname} 127.0.0.1`]),
  ],
})

const INIT = () => {
  const w = window
  w.__perf = { longTasks: [], frames: [], maxTiles: 0 }
  // The most far ground and road tiles baked at once (the scene's data-tiles).
  new MutationObserver((records) => {
    for (const r of records) {
      const n = Number(r.target.getAttribute('data-tiles'))
      if (n > w.__perf.maxTiles) w.__perf.maxTiles = n
    }
  }).observe(document, { attributes: true, attributeFilter: ['data-tiles'], subtree: true })
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) w.__perf.longTasks.push({ t: e.startTime, d: e.duration })
  }).observe({ type: 'longtask', buffered: true })
  const tick = (t) => {
    w.__perf.frames.push(t)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

function stats(frames, from, to) {
  const f = frames.filter((t) => t >= from && t <= to)
  const deltas = f.slice(1).map((t, i) => t - f[i])
  deltas.sort((a, b) => a - b)
  const p = (q) => deltas[Math.min(deltas.length - 1, Math.floor(q * deltas.length))] ?? null
  const seconds = (to - from) / 1000
  return {
    fps: Number((f.length / seconds).toFixed(1)),
    p50ms: p(0.5) && Number(p(0.5).toFixed(1)),
    p95ms: p(0.95) && Number(p(0.95).toFixed(1)),
    maxms: deltas.length ? Number(deltas[deltas.length - 1].toFixed(1)) : null,
  }
}

function longIn(tasks, from, to) {
  const t = tasks.filter((x) => x.t >= from && x.t <= to)
  return { n: t.length, totalMs: Math.round(t.reduce((s, x) => s + x.d, 0)) }
}

for (let run = 0; run < runs; run += 1) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const url = new URL(base)
  await context.addCookies([
    { name: cookieName, value: token, domain: url.hostname, path: '/', httpOnly: true },
  ])
  const page = await context.newPage()
  await page.addInitScript(INIT)
  await page.goto(`${base}/p/world`, { waitUntil: 'commit' })
  const scene = page.locator('[data-world-scene]')
  await scene.waitFor({ state: 'attached', timeout: 120_000 })
  await page.waitForFunction(
    () => document.querySelector('[data-world-scene]')?.getAttribute('data-ready') === 'true',
    undefined,
    { timeout: 120_000 },
  )
  const readyAt = await page.evaluate(() => performance.now())
  const gpu = await page.evaluate(() => {
    const gl = document.querySelector('canvas')?.getContext('webgl2') ?? null
    const c = document.createElement('canvas').getContext('webgl')
    const ext = c?.getExtension('WEBGL_debug_renderer_info')
    return {
      webgl2: Boolean(gl),
      renderer: ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?',
    }
  })
  process.stderr.write(`[${label}#${run}] ready ${Math.round(readyAt)} ms
`)
  await page.waitForTimeout(1500)
  // SHOT=<file.png>: the scene as first drawn, for a before/after comparison.
  if (process.env.SHOT && run === 0) await page.screenshot({ path: process.env.SHOT })

  const now = () => page.evaluate(() => performance.now())
  // Idle.
  const i0 = await now()
  await page.waitForTimeout(3000)
  const i1 = await now()
  // Drag: back and forth across the canvas.
  await page.mouse.move(900, 500)
  await page.mouse.down()
  // PROFILE=1: a CPU profile of the drag, summed by self time per function.
  const cdp = process.env.PROFILE === '1' && run === 0 ? await context.newCDPSession(page) : null
  if (cdp) {
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.start')
  }
  const d0 = await now()
  // Time-bound: a slow scene acknowledges each move late, so count moves, not steps.
  let moves = 0
  const dragUntil = Date.now() + 5000
  while (Date.now() < dragUntil) {
    const k = moves % 60
    const t = k < 30 ? k / 30 : (60 - k) / 30
    await page.mouse.move(900 - 500 * t, 600 - 300 * t)
    moves += 1
  }
  const d1 = await now()
  await page.mouse.up()
  if (cdp) {
    const { profile } = await cdp.send('Profiler.stop')
    const self = new Map()
    const dt = new Map()
    profile.samples.forEach((id, i) => dt.set(id, (dt.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)))
    for (const node of profile.nodes) {
      const f = node.callFrame
      const name = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`
      self.set(name, (self.get(name) ?? 0) + (dt.get(node.id) ?? 0) / 1000)
    }
    const total = [...self.values()].reduce((a, b) => a + b, 0)
    const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 15)
    process.stderr.write(`[${label}] drag CPU profile, self time of ${Math.round(total)} ms:
`)
    for (const [name, ms] of top)
      process.stderr.write(`  ${Math.round(ms)} ms  ${name}
`)
  }
  // Zoom: wheel in and out.
  await page.mouse.move(720, 450)
  const z0 = await now()
  let wheels = 0
  const zoomUntil = Date.now() + 4000
  while (Date.now() < zoomUntil) {
    await page.mouse.wheel(0, wheels % 10 < 5 ? -120 : 120)
    await page.waitForTimeout(60)
    wheels += 1
  }
  const z1 = await now()
  // Zooming out across the near/far switch (zoom 0.5) to the lowest zoom, a
  // notch at a time, and the frames after it while the far tiles are baked.
  await page.mouse.move(720, 450)
  const x0 = await now()
  for (let k = 0; k < 16; k += 1) {
    await page.mouse.wheel(0, 120)
    await page.waitForTimeout(60)
  }
  await page.waitForTimeout(1500)
  const x1 = await now()
  // Zoomed all the way out (the most of the world on screen), then a drag.
  await page.mouse.move(900, 500)
  await page.mouse.down()
  const f0 = await now()
  let farMoves = 0
  const farUntil = Date.now() + 4000
  while (Date.now() < farUntil) {
    const k = farMoves % 60
    const t = k < 30 ? k / 30 : (60 - k) / 30
    await page.mouse.move(900 - 500 * t, 600 - 300 * t)
    farMoves += 1
  }
  const f1 = await now()
  await page.mouse.up()
  const farZoom = await scene.getAttribute('data-zoom')
  // A long pan at the lowest zoom: across the world, past its edge and back.
  const pan0 = await now()
  for (const dx of [-1, -1, -1, -1, -1, -1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]) {
    await page.mouse.move(720 - dx * 550, 450)
    await page.mouse.down()
    for (let k = 1; k <= 20; k += 1)
      await page.mouse.move(720 - dx * 550 + (dx * 1100 * k) / 20, 450)
    await page.mouse.up()
  }
  await page.waitForTimeout(500)
  const pan1 = await now()
  if (process.env.SHOT && run === 0) {
    await page.waitForTimeout(300)
    await page.screenshot({ path: process.env.SHOT.replace(/\.png$/, '-far.png') })
  }
  // One poll: what EARS-871's check does (router.refresh via the tab-return path).
  const builds0 = await scene.getAttribute('data-builds')
  const p0 = await now()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(4000)
  const p1 = await now()
  const builds1 = await scene.getAttribute('data-builds')

  const perf = await page.evaluate(() => window.__perf)
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0]
    return { ttfb: Math.round(n.responseStart), dcl: Math.round(n.domContentLoadedEventEnd) }
  })
  const out = {
    label,
    run,
    gpu: gpu.renderer,
    ttfbMs: nav.ttfb,
    readyMs: Math.round(readyAt),
    loadLongTasks: longIn(perf.longTasks, 0, readyAt),
    idle: stats(perf.frames, i0, i1),
    drag: {
      ...stats(perf.frames, d0, d1),
      movesPerSec: Number((moves / ((d1 - d0) / 1000)).toFixed(1)),
      long: longIn(perf.longTasks, d0, d1),
    },
    zoom: { ...stats(perf.frames, z0, z1), long: longIn(perf.longTasks, z0, z1) },
    zoomOut: {
      ...stats(perf.frames, x0, x1),
      long: longIn(perf.longTasks, x0, x1),
      maxTask: Math.round(
        Math.max(0, ...perf.longTasks.filter((t) => t.t >= x0 && t.t <= x1).map((t) => t.d)),
      ),
    },
    far: {
      zoom: Number(farZoom),
      ...stats(perf.frames, f0, f1),
      long: longIn(perf.longTasks, f0, f1),
    },
    farPan: { ...stats(perf.frames, pan0, pan1), long: longIn(perf.longTasks, pan0, pan1) },
    // A far tile is a 1024² RGBA canvas (4 MiB), mirrored once on the GPU.
    tiles: { max: perf.maxTiles, maxCanvasMiB: perf.maxTiles * 4 },
    poll: {
      ...stats(perf.frames, p0, p1),
      long: longIn(perf.longTasks, p0, p1),
      rebuilt: builds0 !== builds1,
    },
  }
  console.log(JSON.stringify(out))
  await context.close()
}
await browser.close()
