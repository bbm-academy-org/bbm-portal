/**
 * The #636 pose matrix: every look in every pose the scene draws, at the size
 * the scene draws it (`figureWidth`, ×2 for legibility), feet on one line, on
 * the scene's grass — the on-scene scale check sheet 1 vs sheet 2 (the stand
 * world has no doctor, so the stand frames cannot show his poses).
 *
 * With a second path it also renders every obstacle in both states at the
 * width the scene draws it (`obstacleWidth`, ×2), feet on one line.
 *
 * Usage: pnpm exec tsx docs/evidence/636/poses.ts <poses.png> [<obstacles.png>]
 */
import path from 'node:path'

import sharp from 'sharp'

import { LOOKS, spriteFor, type Pose } from '@/lib/world/catalogue'
import { ART_ASPECT, figureWidth, obstacleWidth } from '@/lib/world/scene'

const POSES: Pose[] = ['stand', 'wait', 'kneel', 'carry', 'asleep', 'buried-parts', 'buried-papers']
const ZOOM = 2
const CELL = 300
const ROW = 300
const out = process.argv[2] ?? '.playwright-mcp/636/poses.png'
const obstaclesOut = process.argv[3]

async function main() {
  const composites: sharp.OverlayOptions[] = []
  for (const [r, look] of LOOKS.entries()) {
    for (const [c, pose] of POSES.entries()) {
      const meaning = { kind: 'character', look, pose } as const
      const width = Math.round(figureWidth(look, pose) * ZOOM)
      const height = Math.round(width * ART_ASPECT[`character/${look}/${pose}`])
      const file = path.join(process.cwd(), 'public', spriteFor(meaning).src)
      composites.push({
        input: await sharp(file).resize(width, height).png().toBuffer(),
        left: c * CELL + Math.round((CELL - width) / 2),
        top: (r + 1) * ROW - 30 - height,
      })
      const label = `${look}/${pose} — ${Math.round(height / ZOOM)} px`
      composites.push({
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${CELL}" height="26"><text x="${CELL / 2}" y="18" font-family="Arial" font-size="15" text-anchor="middle" fill="#1d2b12">${label}</text></svg>`,
        ),
        left: c * CELL,
        top: (r + 1) * ROW - 26,
      })
    }
  }
  await sharp({
    create: {
      width: POSES.length * CELL,
      height: LOOKS.length * ROW,
      channels: 4,
      background: '#94c463',
    },
  })
    .composite(composites)
    .png({ palette: true, colours: 256, compressionLevel: 9 })
    .toFile(out)
  console.log(`poses → ${out}`)
  if (obstaclesOut) await obstacles(obstaclesOut)
}

async function obstacles(file: string) {
  const items = (['fence', 'wall', 'barrier'] as const).flatMap((obstacle) =>
    (['closed', 'open'] as const).map((state) => ({ obstacle, state })),
  )
  const cell = 620
  const row = 560
  const composites: sharp.OverlayOptions[] = []
  for (const [i, { obstacle, state }] of items.entries()) {
    const meaning = { kind: 'obstacle', obstacle, state } as const
    const width = Math.round(obstacleWidth(obstacle, state) * ZOOM)
    const height = Math.round(width * ART_ASPECT[`obstacle/${obstacle}/${state}`])
    const png = path.join(process.cwd(), 'public', spriteFor(meaning).src)
    composites.push({
      input: await sharp(png).resize(width, height).png().toBuffer(),
      left: i * cell + Math.round((cell - width) / 2),
      top: row - 30 - height,
    })
    composites.push({
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="26"><text x="${cell / 2}" y="18" font-family="Arial" font-size="15" text-anchor="middle" fill="#1d2b12">${obstacle}/${state} — ${Math.round(width / ZOOM)}×${Math.round(height / ZOOM)} px</text></svg>`,
      ),
      left: i * cell,
      top: row - 26,
    })
  }
  await sharp({
    create: { width: items.length * cell, height: row, channels: 4, background: '#94c463' },
  })
    .composite(composites)
    .png({ palette: true, colours: 256, compressionLevel: 9 })
    .toFile(file)
  console.log(`obstacles → ${file}`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
