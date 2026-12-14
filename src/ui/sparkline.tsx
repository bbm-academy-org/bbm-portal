import type React from 'react'

/**
 * The KPI tile's sparkline (#703, `design-source/finance/visual-language/mock.js`
 * `spark`): a 30 px strip stretched to the tile, strokes kept at 1.5 px. It is
 * decoration beside a figure the tile already states in words, so it is hidden
 * from assistive tech. `dim` fades a bar (a month that is not complete yet).
 */
export type SparkTone = 'series-1' | 'series-2' | 'series-3' | 'neg' | 'warn' | 'pos'

const W = 200
const H = 30

export function Sparkline({
  values,
  variant = 'line',
  tone = 'series-1',
  reference,
  dim,
}: {
  values: number[]
  variant?: 'line' | 'step' | 'bars'
  tone?: SparkTone
  /** A dashed reference level in the negative ink (a threshold). */
  reference?: number
  dim?: boolean[]
}) {
  if (values.length === 0) return null
  const color = `var(--${tone})`
  const min = Math.min(...values, reference ?? Infinity, 0)
  const max = Math.max(...values, reference ?? -Infinity, 1)
  const y = (v: number) => H - 2 - ((v - min) / (max - min || 1)) * (H - 4)
  const x = (i: number) => (values.length === 1 ? W / 2 : (i / (values.length - 1)) * W)
  let shape: React.ReactNode
  if (variant === 'bars') {
    const slot = W / values.length
    shape = values.map((v, i) => (
      <rect
        key={i}
        x={i * slot + 1}
        y={y(v)}
        width={Math.max(0, slot - 2)}
        height={Math.max(0, H - y(v))}
        rx={1.5}
        fill={color}
        opacity={dim?.[i] ? 0.45 : 1}
      />
    ))
  } else {
    const d = values
      .map((v, i) =>
        i === 0 ? `M0 ${y(v)}` : variant === 'step' ? `H${x(i)} V${y(v)}` : `L${x(i)} ${y(v)}`,
      )
      .join(' ')
    shape = (
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    )
  }
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="block h-[30px] w-full"
      aria-hidden
      focusable="false"
    >
      {reference !== undefined && (
        <line
          x1={0}
          x2={W}
          y1={y(reference)}
          y2={y(reference)}
          stroke="var(--neg)"
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {shape}
    </svg>
  )
}
