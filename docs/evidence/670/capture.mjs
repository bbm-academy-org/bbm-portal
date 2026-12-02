// The #670 stand capture (task-cycle stage 5): the stand world on path-maps#4's
// feat/roads-to-goals (PATH_MAPS_BRANCH) — the opening view, the whole world at
// zoom 0.3, and each obstacle close up (flown to from «Атлас», panel closed).
// The session is minted with the stand's AUTH_SECRET, as tools/world/measure-perf.mjs
// does, so no IdP and no password. Public repo, no personal names: every frame
// is written with each person's name tag pixelated (`shot`), whatever it shows.
//
//   node --env-file=.env docs/evidence/670/capture.mjs <baseURL> <outDir> <prefix>
import { writeFileSync } from 'node:fs'

import { chromium } from '@playwright/test'
import { encode } from 'next-auth/jwt'

const [base, out, prefix] = process.argv.slice(2)
const cookieName = 'authjs.session-token'
const token = await encode({
  token: {
    email: 'capture-670@example.com',
    name: 'capture',
    sub: 'capture-670@example.com',
    roles: ['platform-user'],
  },
  secret: process.env.AUTH_SECRET,
  salt: cookieName,
  maxAge: 60 * 30,
})

const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist'] })
async function open(viewport) {
  const context = await browser.newContext({ viewport })
  await context.addCookies([{ name: cookieName, value: token, url: base }])
  const page = await context.newPage()
  await page.goto(`${base}/p/world`)
  const scene = page.locator('[data-world-scene]')
  await scene.waitFor({ timeout: 90_000 })
  await page.waitForFunction(
    () => document.querySelector('[data-world-scene]')?.getAttribute('data-ready') === 'true',
    null,
    { timeout: 90_000 },
  )
  await page.waitForTimeout(2500)
  return { page, context, scene }
}
const read = async (scene, name) => Number(await scene.getAttribute(name))

/**
 * Every person's name tag on the page's scene model, in world px: the page's
 * React Server Components payload (fetched as a poll's refresh does) carries
 * the model, where each
 * character sprite is one JSON object (`"key":"character:…"`). The box is
 * `tagBox` of `src/lib/world/scene.ts`, a little wider for safety.
 */
async function personTags(page) {
  const flight = await page.evaluate(async () =>
    (await fetch(location.href, { headers: { RSC: '1' } })).text(),
  )
  const tags = []
  const marker = '{"key":"character:'
  for (let at = flight.indexOf(marker); at >= 0; at = flight.indexOf(marker, at + 1)) {
    let depth = 0
    let end = at
    for (; end < flight.length; end++) {
      if (flight[end] === '{') depth++
      else if (flight[end] === '}' && --depth === 0) break
    }
    const sprite = JSON.parse(flight.slice(at, end + 1))
    if (!sprite.label) continue
    const half = (Math.min(270, sprite.label.length * 10.5) + 28) / 2 + 12
    const y = sprite.labelY ?? sprite.y + 10
    tags.push({ left: sprite.x - half, right: sprite.x + half, top: y - 10, bottom: y + 48 })
  }
  if (tags.length === 0) throw new Error('no person found in the page payload: cannot pixelate')
  return tags
}

/**
 * A screenshot with every person's name tag pixelated (world → screen through
 * the camera the scene mirrors: zoom and scroll about the canvas centre),
 * optionally clipped and scaled down, written to `path`.
 */
async function shot(page, scene, path, { clip, scale = 1 } = {}) {
  const box = await scene.boundingBox()
  const zoom = await read(scene, 'data-zoom')
  const scrollX = await read(scene, 'data-scroll-x')
  const scrollY = await read(scene, 'data-scroll-y')
  const toScreen = (x, y) => ({
    x: box.x + (x - scrollX - box.width / 2) * zoom + box.width / 2,
    y: box.y + (y - scrollY - box.height / 2) * zoom + box.height / 2,
  })
  const area = clip ?? { x: 0, y: 0, ...page.viewportSize() }
  const rects = (await personTags(page)).map((t) => {
    const a = toScreen(t.left, t.top)
    const b = toScreen(t.right, t.bottom)
    return { x: a.x - area.x, y: a.y - area.y, width: b.x - a.x, height: b.y - a.y }
  })
  const png = await page.screenshot(clip ? { clip } : {})
  const data = await page.evaluate(
    async ({ src, rects, scale }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${src}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      // Each tag: down to blocks of 10 px and back up, unsmoothed — unreadable.
      const cell = 10
      const small = document.createElement('canvas')
      const sctx = small.getContext('2d')
      for (const r of rects) {
        const x = Math.max(0, Math.floor(r.x))
        const y = Math.max(0, Math.floor(r.y))
        const w = Math.min(canvas.width, Math.ceil(r.x + r.width)) - x
        const h = Math.min(canvas.height, Math.ceil(r.y + r.height)) - y
        if (w <= 0 || h <= 0) continue
        small.width = Math.max(1, Math.ceil(w / cell))
        small.height = Math.max(1, Math.ceil(h / cell))
        sctx.drawImage(canvas, x, y, w, h, 0, 0, small.width, small.height)
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(small, 0, 0, small.width, small.height, x, y, w, h)
        ctx.imageSmoothingEnabled = true
      }
      const out = document.createElement('canvas')
      out.width = Math.round(canvas.width * scale)
      out.height = Math.round(canvas.height * scale)
      out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height)
      return out.toDataURL('image/png').split(',')[1]
    },
    { src: png.toString('base64'), rects, scale },
  )
  writeFileSync(path, Buffer.from(data, 'base64'))
}

/** Zoom out to the lowest zoom about the screen's centre, then centre a world point by dragging. */
async function zoomTo(page, scene, viewport, target, centre) {
  await page.mouse.move(viewport.width / 2, viewport.height / 2)
  for (let i = 0; i < 30 && (await read(scene, 'data-zoom')) > target + 1e-3; i++) {
    await page.mouse.wheel(0, 300)
    await page.waitForTimeout(80)
  }
  if (!centre) return page.waitForTimeout(3000)
  for (let pass = 0; pass < 4; pass++) {
    const zoom = await read(scene, 'data-zoom')
    const cx = (await read(scene, 'data-scroll-x')) + viewport.width / 2
    const cy = (await read(scene, 'data-scroll-y')) + viewport.height / 2
    const dx = Math.max(-500, Math.min(500, (cx - centre.x) * zoom))
    const dy = Math.max(-350, Math.min(350, (cy - centre.y) * zoom))
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) break
    const sx = viewport.width / 2
    const sy = viewport.height / 2
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    await page.mouse.move(sx + dx, sy + dy, { steps: 6 })
    await page.mouse.up()
  }
  await page.waitForTimeout(3000)
}

// 1. The opening view.
{
  const viewport = { width: 1440, height: 900 }
  const { page, context, scene } = await open(viewport)
  await shot(page, scene, `${out}/${prefix}-opening.png`)
  // 2. Zoom 0.3 from the opening view.
  await zoomTo(page, scene, viewport, 0.3)
  await shot(page, scene, `${out}/${prefix}-zoom-0.3.png`)
  // 3. Each obstacle close up: flown to from «Атлас», the panel closed again.
  await page.locator('[data-world-atlas]').focus()
  await page.keyboard.press('Enter')
  const atlas = page.locator('[data-world-panel="atlas"]')
  await atlas.waitFor()
  const rows = atlas
    .locator('h3', { hasText: 'Препятствия' })
    .locator('xpath=following-sibling::ul[1]')
    .getByRole('button')
  const count = await rows.count()
  for (let i = 0; i < count; i++) {
    if (i > 0) {
      await page.locator('[data-world-atlas]').focus()
      await page.keyboard.press('Enter')
      await atlas.waitFor()
    }
    await rows.nth(i).click()
    await page.waitForTimeout(1200)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    if (await page.locator('[data-world-panel]').count()) await page.keyboard.press('Escape')
    await page.waitForTimeout(1500)
    await shot(page, scene, `${out}/${prefix}-obstacle-${i + 1}.png`, {
      clip: { x: 0, y: 0, width: 1000, height: 900 },
    })
  }
  await context.close()
}

// 4. The whole world at zoom 0.3 on a screen large enough to hold it.
{
  const viewport = { width: 3200, height: 1900 }
  const { page, context, scene } = await open(viewport)
  await zoomTo(page, scene, viewport, 0.3, { x: 4600, y: 2900 })
  await shot(page, scene, `${out}/${prefix}-whole-world.png`, { scale: 0.625 })
  await context.close()
}
await browser.close()
