'use client'

/**
 * F3 «Расход по месяцам» and F4 «Ватерлиния» (spec 584) — ported from the
 * owner-picked `design-source/finance/BudgetDashboard.html` (variant B): the
 * mockup's SVG marks and placement. Every colour is a `--chart-*` theme token.
 * The values arrive computed by the module; these components only place them.
 *
 * The geometry is drawn at the size the card gives it, one viewBox unit per CSS
 * pixel (#703, fix round 6): an SVG scaled to its card draws its 11 px labels at
 * whatever the card's width makes of them (~7 px in a narrow card, ~17 px in a
 * wide one), so `MonthlyBurnChart` / `WaterlineChart` measure their box and the
 * pure `*Svg` geometry is laid out for exactly that box. The box also takes the
 * card's height (never below `CHART_MIN_HEIGHT`), so a chart beside a taller
 * neighbour fills its card instead of leaving a band under it.
 */
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'

import { compactNumber, niceTicks, stackLabels } from './budget-view'

export type MonthlyColumn = {
  key: string
  label: string
  gross: number | null
  net: number | null
  partial: boolean
  provisional: boolean
}

export type AverageLevels = {
  gross: number
  net: number
  grossText: string
  netText: string
  /** Index of the first and last averaged column. */
  from: number
  to: number
  caption: string
} | null

/** The mockup's chart height; a chart box is never shorter. */
export const CHART_MIN_HEIGHT = 270
/** The server render's stand-in width, hidden until the box is measured. */
const FALLBACK_WIDTH = 760
const PAD_L = 64
const PAD_R = 96
/** Vertical room of one side tag: an 11 px label over a 12 px value. */
const TAG_GAP = 32
/** The mockup's net tag sits below its line: label at +14, value at +28 (`BudgetDashboard.html`). */
const NET_TAG_DROP = 16
/** The averages caption's first baseline under the lowest tag anchor (the mockup's +44 from the net line). */
const CAPTION_DROP = 28
/** Line height of the averages caption's second line. */
const CAPTION_LINE = 13
/** Room one month label needs on the axis: «сен*» at 11 px plus air. */
const LABEL_ROOM = 34
const tickClass = 'fill-muted-foreground text-11 tabular-nums'
const labelClass = 'fill-muted-foreground text-11'
const strongClass = 'fill-foreground text-12 font-semibold'

/**
 * Net burn's colour (EARS-733): a loss while spend exceeds income, and not one
 * in a month whose income covers it. The legend says the word beside it.
 */
const netColor = (net: number) => (net > 0 ? 'var(--neg)' : 'var(--pos)')
/** The outline of a net bar lies inside its width, so the pair keeps its rhythm. */
const NET_STROKE = 2

/**
 * Every how many months a label is written: all of them while a band holds a
 * label, else every k-th counted back from the latest month, so the current
 * month always keeps its name.
 */
export function labelStep(band: number): number {
  return Math.max(1, Math.ceil(LABEL_ROOM / Math.max(band, 1)))
}

function labelled(index: number, count: number, step: number): boolean {
  return (count - 1 - index) % step === 0
}

/**
 * One bar of the gross/net pair: the mockup's 12 px floor, a fifth of the month
 * band above that, never more than a third of the band. The page is full width
 * (#703, owner 2026-12-11), so a 2560 px screen gives eight months ~206 px
 * bands: the pair keeps ~40 % of its band instead of slivers far apart, and
 * stops growing at 48 px a bar so a sparse range never turns into slabs.
 */
export function barWidth(band: number): number {
  return Math.min(band / 3, Math.max(12, band * 0.2), 48)
}

function column(x: number, v: number, y: (v: number) => number, bw: number): string {
  const r = Math.min(3, bw / 2)
  const top = y(Math.max(v, 0))
  const bot = y(Math.min(v, 0))
  if (bot - top < r * 2) return `M${x},${top} h${bw} V${Math.max(bot, top + 1)} h${-bw} Z`
  if (v >= 0)
    return `M${x},${bot} V${top + r} q0,-${r} ${r},-${r} h${bw - 2 * r} q${r},0 ${r},${r} V${bot} Z`
  return `M${x},${top} V${bot - r} q0,${r} ${r},${r} h${bw - 2 * r} q${r},0 ${r},-${r} V${top} Z`
}

type Size = { width: number; height: number }

/** The box's content size, tracked; null until the first measurement. */
function useBoxSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size | null>(null)
  useLayoutEffect(() => {
    const box = ref.current
    if (box === null) return
    const read = (width: number, height: number) =>
      setSize((prev) => {
        const next = { width: Math.round(width), height: Math.round(height) }
        return prev?.width === next.width && prev.height === next.height ? prev : next
      })
    const rect = box.getBoundingClientRect()
    read(rect.width, rect.height)
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) read(entry.contentRect.width, entry.contentRect.height)
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  return [ref, size] as const
}

/**
 * The chart's box: it grows to the card's free height (`flex-1`, the panel body
 * is a column) from `CHART_MIN_HEIGHT`, and the SVG sits absolutely inside it, so
 * the drawing never feeds back into the size it was measured from.
 */
function ChartBox({
  testId,
  render,
}: {
  testId: string
  render: (size: Size, measured: boolean) => ReactNode
}) {
  const [ref, size] = useBoxSize()
  return (
    <div
      ref={ref}
      data-testid={testId}
      className="relative min-w-0 flex-1"
      style={{ minHeight: CHART_MIN_HEIGHT }}
    >
      {render(size ?? { width: FALLBACK_WIDTH, height: CHART_MIN_HEIGHT }, size !== null)}
    </div>
  )
}

function svgProps(size: Size, measured: boolean) {
  return {
    viewBox: `0 0 ${size.width} ${size.height}`,
    width: '100%',
    height: '100%',
    className: 'absolute inset-0',
    style: measured ? undefined : { visibility: 'hidden' as const },
  }
}

export function MonthlyBurnChart(props: { columns: MonthlyColumn[]; averages: AverageLevels }) {
  return (
    <ChartBox
      testId="budget-monthly"
      render={(size, measured) => (
        <MonthlyBurnSvg {...props} {...size} frame={svgProps(size, measured)} />
      )}
    />
  )
}

export function WaterlineChart(props: {
  points: WaterPoint[]
  limit: number
  labels: { net: string; contributed: string; limit: string }
}) {
  return (
    <ChartBox
      testId="budget-waterline"
      render={(size, measured) => (
        <WaterlineSvg {...props} {...size} frame={svgProps(size, measured)} />
      )}
    />
  )
}

type Frame = Partial<ReturnType<typeof svgProps>>

export function MonthlyBurnSvg({
  columns,
  averages,
  width: W,
  height: H = CHART_MIN_HEIGHT,
  frame,
}: {
  columns: MonthlyColumn[]
  averages: AverageLevels
  width: number
  height?: number
  frame?: Frame
}) {
  const hatchId = 'budget-hatch'
  const padT = 14
  const padB = 34
  const iw = W - PAD_L - PAD_R
  const ih = H - padT - padB
  const values = columns.flatMap((c) => [c.gross ?? 0, c.net ?? 0])
  const maxV = Math.max(1, ...values)
  const minV = Math.min(0, ...values)
  const ticks = niceTicks(minV, maxV * 1.05, 4)
  const y0 = ticks[0]!
  const y1 = ticks[ticks.length - 1]!
  const y = (v: number) => padT + ih - ((v - y0) / (y1 - y0)) * ih
  const band = iw / Math.max(columns.length, 1)
  const bw = barWidth(band)
  // A phone's bar can be thinner than the outline it loses to the stroke.
  const netWidth = Math.max(1, bw - NET_STROKE)
  const step = labelStep(band)
  // The mockup hangs the gross tag on its line and the net tag NET_TAG_DROP
  // below its own; when the averages sit close (few refunds) the two tags are
  // stacked a full tag apart instead of overlapping, the caption under the lower.
  const captionLines = averages?.caption.split(/(?<=:) /) ?? []
  const tagYs =
    averages === null
      ? []
      : stackLabels([y(averages.gross), y(averages.net) + NET_TAG_DROP], TAG_GAP, {
          min: 12,
          max: H - 4 - CAPTION_DROP - CAPTION_LINE * Math.max(captionLines.length - 1, 0),
        })
  const averageTags =
    averages === null
      ? []
      : [
          { y: tagYs[0]!, k: 'ср. валовый', v: averages.grossText, fill: undefined },
          {
            y: tagYs[1]!,
            k: 'ср. чистый',
            v: averages.netText,
            fill: netColor(averages.net),
          },
        ]
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      {...frame}
      role="img"
      aria-label="Расход по месяцам: валовый и чистый, со средним за полные месяцы"
    >
      <defs>
        <pattern
          id={hatchId}
          width="6"
          height="6"
          patternTransform="rotate(45)"
          patternUnits="userSpaceOnUse"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--chart-1)" strokeWidth="2.5" />
        </pattern>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={PAD_L}
            x2={PAD_L + iw}
            y1={y(t)}
            y2={y(t)}
            stroke={t === 0 ? 'var(--muted-foreground)' : 'var(--border)'}
          />
          <text x={PAD_L - 8} y={y(t) + 4} textAnchor="end" className={tickClass}>
            {compactNumber(t)}
          </text>
        </g>
      ))}
      {columns.map((c, i) => {
        const cx = PAD_L + band * i + band / 2
        return (
          <g key={c.key} data-month={c.key}>
            {c.gross !== null && (
              <path
                d={column(cx - bw - 1, c.gross, y, bw)}
                fill={c.partial ? `url(#${hatchId})` : 'var(--chart-1)'}
              />
            )}
            {c.net !== null && c.net !== 0 && (
              <path
                data-series="net"
                d={column(cx + 1 + NET_STROKE / 2, c.net, y, netWidth)}
                fill={c.partial ? 'none' : netColor(c.net)}
                fillOpacity={0.34}
                stroke={netColor(c.net)}
                strokeWidth={NET_STROKE}
                strokeDasharray={c.partial ? '3 3' : undefined}
              />
            )}
            {labelled(i, columns.length, step) && (
              <text x={cx} y={padT + ih + 16} textAnchor="middle" className={tickClass}>
                {c.label}
                {c.provisional ? '*' : ''}
              </text>
            )}
            {/* Under its month's name only: a thinned-out month keeps the hatch and the legend. */}
            {c.partial && labelled(i, columns.length, step) && (
              <text x={cx} y={padT + ih + 30} textAnchor="middle" className={tickClass}>
                неполный
              </text>
            )}
          </g>
        )
      })}
      {averages !== null && (
        <g>
          <line
            x1={PAD_L + band * averages.from + 4}
            x2={PAD_L + band * (averages.to + 1) - 4}
            y1={y(averages.gross)}
            y2={y(averages.gross)}
            stroke="var(--chart-4)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            x1={PAD_L + band * averages.from + 4}
            x2={PAD_L + band * (averages.to + 1) - 4}
            y1={y(averages.net)}
            y2={y(averages.net)}
            data-level="net"
            stroke={netColor(averages.net)}
            strokeWidth="2"
            strokeDasharray="5 4"
            strokeLinecap="round"
          />
          {averageTags.map((tag) => (
            <g key={tag.k}>
              <text x={PAD_L + iw + 12} y={tag.y - 2} className={labelClass}>
                {tag.k}
              </text>
              <text
                x={PAD_L + iw + 12}
                y={tag.y + 12}
                className={strongClass}
                style={{ fill: tag.fill }}
              >
                {tag.v}
              </text>
            </g>
          ))}
          <text
            x={PAD_L + iw + 12}
            y={Math.max(...averageTags.map((tag) => tag.y)) + CAPTION_DROP}
            className={labelClass}
          >
            {captionLines.map((part, i) => (
              <tspan key={part} x={PAD_L + iw + 12} dy={i === 0 ? 0 : CAPTION_LINE}>
                {part}
              </tspan>
            ))}
          </text>
        </g>
      )}
    </svg>
  )
}

export type WaterPoint = {
  key: string
  label: string
  net: number | null
  contributed: number | null
  partial: boolean
}

export function WaterlineSvg({
  points,
  limit,
  labels,
  width: W,
  height: H = CHART_MIN_HEIGHT,
  frame,
}: {
  points: WaterPoint[]
  limit: number
  labels: { net: string; contributed: string; limit: string }
  width: number
  height?: number
  frame?: Frame
}) {
  const padT = 16
  const padB = 26
  const iw = W - PAD_L - PAD_R
  const ih = H - padT - padB
  const nets = points.map((p) => p.net ?? 0)
  const contribs = points.map((p) => p.contributed ?? 0)
  const lo = Math.min(-limit * 1.08, ...nets)
  const hi = Math.max(1, ...contribs) * 1.1
  const ticks = niceTicks(lo, hi, 6)
  const y0 = ticks[0]!
  const y1 = ticks[ticks.length - 1]!
  const y = (v: number) => padT + ih - ((v - y0) / (y1 - y0)) * ih
  const n = Math.max(points.length, 1)
  const x = (i: number) => PAD_L + (iw * (i + 0.5)) / n
  const step = labelStep(iw / n)

  // A withheld point breaks the line: the net series stops where it is unknown.
  const known = points.findIndex((p) => p.net === null)
  const netPoints = (known === -1 ? points : points.slice(0, known)).map(
    (p, i) => [x(i), y(p.net!)] as const,
  )
  const contribKnown = points.findIndex((p) => p.contributed === null)
  const contribPoints = contribKnown === -1 ? points : points.slice(0, contribKnown)
  let stepPath = ''
  contribPoints.forEach((p, i) => {
    stepPath += i === 0 ? `M${x(0)},${y(p.contributed!)}` : ` H${x(i)} V${y(p.contributed!)}`
  })
  const lastNet = netPoints.at(-1)
  const area =
    netPoints.length > 0
      ? `M${x(0)},${y(0)} ` +
        netPoints.map(([px, py]) => `L${px},${py}`).join(' ') +
        ` L${lastNet![0]},${y(0)} Z`
      : ''
  const last = points.at(-1)
  const tags = [
    last?.contributed != null
      ? { y: y(last.contributed), k: 'взносы', v: labels.contributed }
      : null,
    last?.net != null ? { y: y(last.net), k: 'доход − расход', v: labels.net } : null,
    { y: y(-limit), k: '−лимит', v: labels.limit },
  ].filter((tag): tag is { y: number; k: string; v: string } => tag !== null)
  stackLabels(
    tags.map((tag) => tag.y),
    TAG_GAP,
  ).forEach((ty, i) => (tags[i]!.y = ty))
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      {...frame}
      role="img"
      aria-label="Ватерлиния: накопленный чистый результат, накопленные взносы и уровень минус лимит"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={PAD_L}
            x2={PAD_L + iw}
            y1={y(t)}
            y2={y(t)}
            stroke={t === 0 ? 'var(--muted-foreground)' : 'var(--border)'}
            strokeWidth={t === 0 ? 1.5 : 1}
          />
          <text x={PAD_L - 8} y={y(t) + 4} textAnchor="end" className={tickClass}>
            {compactNumber(t)}
          </text>
        </g>
      ))}
      {points.map((p, i) =>
        labelled(i, points.length, step) ? (
          <text key={p.key} x={x(i)} y={padT + ih + 18} textAnchor="middle" className={tickClass}>
            {p.label}
            {p.partial ? '*' : ''}
          </text>
        ) : null,
      )}
      <line
        x1={PAD_L}
        x2={PAD_L + iw}
        y1={y(-limit)}
        y2={y(-limit)}
        stroke="var(--destructive)"
        strokeWidth="1.5"
        strokeDasharray="6 4"
      />
      {area !== '' && <path d={area} fill="var(--chart-1)" opacity={0.1} />}
      {netPoints.length > 0 && (
        <path
          d={netPoints.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')}
          fill="none"
          stroke="var(--chart-1)"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
      {stepPath !== '' && (
        <path
          d={stepPath}
          fill="none"
          stroke="var(--chart-3)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
      {last?.net != null && (
        <circle
          cx={x(n - 1)}
          cy={y(last.net)}
          r="4.5"
          fill="var(--chart-1)"
          stroke="var(--card)"
          strokeWidth="2"
        />
      )}
      {last?.contributed != null && (
        <circle
          cx={x(n - 1)}
          cy={y(last.contributed)}
          r="4.5"
          fill="var(--chart-3)"
          stroke="var(--card)"
          strokeWidth="2"
        />
      )}
      {tags.map((tag) => (
        <g key={tag.k}>
          <text x={PAD_L + iw + 12} y={tag.y - 2} className={labelClass}>
            {tag.k}
          </text>
          <text x={PAD_L + iw + 12} y={tag.y + 12} className={strongClass}>
            {tag.v}
          </text>
        </g>
      ))}
    </svg>
  )
}
