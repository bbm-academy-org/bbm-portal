/**
 * F3 «Расход по месяцам» and F4 «Ватерлиния» (spec 584) — ported from the
 * owner-picked `design-source/finance/BudgetDashboard.html` (variant B): the
 * mockup's own SVG geometry, rendered on the server. Every colour is a
 * `--chart-*` theme token. The values arrive computed by the module; these
 * components only place them.
 */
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

/**
 * The geometry's width in viewBox units. The SVG scales to its card, so one
 * geometry across every card width would draw its 11 px labels at ~7 px in a
 * phone card and its 270-unit height at ~380 px in a 1920 px row; the page
 * picks the geometry per screen tier (`CHART_GEOMETRIES`).
 */
export const CHART_WIDTH = {
  narrow: 360,
  medium: 520,
  wide: 760,
  xwide: 1000,
  xxwide: 1400,
} as const
const H = 270
const PAD_L = 64
const PAD_R = 96
/** Vertical room of one side tag: an 11 px label over a 12 px value. */
const TAG_GAP = 32
/** The mockup's net tag sits below its line: label at +14, value at +28 (`BudgetDashboard.html`). */
const NET_TAG_DROP = 16
/** The averages caption's first baseline under the lowest tag anchor (the mockup's +44 from the net line). */
const CAPTION_DROP = 28
const tickClass = 'fill-muted-foreground text-11 tabular-nums'
const labelClass = 'fill-muted-foreground text-11'
const strongClass = 'fill-foreground text-12 font-semibold'

function column(x: number, v: number, y: (v: number) => number, bw: number, r: number): string {
  const top = y(Math.max(v, 0))
  const bot = y(Math.min(v, 0))
  if (bot - top < r * 2) return `M${x},${top} h${bw} V${Math.max(bot, top + 1)} h${-bw} Z`
  if (v >= 0)
    return `M${x},${bot} V${top + r} q0,-${r} ${r},-${r} h${bw - 2 * r} q${r},0 ${r},${r} V${bot} Z`
  return `M${x},${top} V${bot - r} q0,${r} ${r},${r} h${bw - 2 * r} q${r},0 ${r},-${r} V${top} Z`
}

export function MonthlyBurnChart({
  columns,
  averages,
  width = CHART_WIDTH.wide,
}: {
  columns: MonthlyColumn[]
  averages: AverageLevels
  width?: number
}) {
  const W = width
  // The page renders one copy per geometry and hides the others; a pattern
  // inside a `display: none` copy does not paint, so each copy owns its own id.
  const hatchId = `budget-hatch-${W}`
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
  const bw = Math.min(12, band / 3)
  const r = 3
  // The mockup hangs the gross tag on its line and the net tag NET_TAG_DROP
  // below its own; when the averages sit close (few refunds) the two tags are
  // stacked a full tag apart instead of overlapping, the caption under the lower.
  const captionLines = averages?.caption.split(/(?<=:) /) ?? []
  const tagYs =
    averages === null
      ? []
      : stackLabels([y(averages.gross), y(averages.net) + NET_TAG_DROP], TAG_GAP, {
          min: 12,
          max: H - 4 - CAPTION_DROP - 12 * Math.max(captionLines.length - 1, 0),
        })
  const averageTags =
    averages === null
      ? []
      : [
          { y: tagYs[0]!, k: 'ср. валовый', v: averages.grossText },
          { y: tagYs[1]!, k: 'ср. чистый', v: averages.netText },
        ]
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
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
                d={column(cx - bw - 1, c.gross, y, bw, r)}
                fill={c.partial ? `url(#${hatchId})` : 'var(--chart-1)'}
              />
            )}
            {c.net !== null && (
              <path
                d={column(cx + 1, c.net, y, bw, r)}
                fill={c.partial ? 'var(--chart-6)' : 'var(--chart-2)'}
              />
            )}
            <text x={cx} y={padT + ih + 16} textAnchor="middle" className={tickClass}>
              {c.label}
              {c.provisional ? '*' : ''}
            </text>
            {c.partial && (
              <text
                x={cx}
                y={padT + ih + 29}
                textAnchor="middle"
                className={`${tickClass} text-[10px]`}
              >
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
            stroke="var(--chart-5)"
            strokeWidth="2"
            strokeDasharray="5 4"
            strokeLinecap="round"
          />
          {averageTags.map((tag) => (
            <g key={tag.k}>
              <text x={PAD_L + iw + 12} y={tag.y - 2} className={labelClass}>
                {tag.k}
              </text>
              <text x={PAD_L + iw + 12} y={tag.y + 12} className={strongClass}>
                {tag.v}
              </text>
            </g>
          ))}
          <text
            x={PAD_L + iw + 12}
            y={Math.max(...averageTags.map((tag) => tag.y)) + CAPTION_DROP}
            className={`${labelClass} text-[10px]`}
          >
            {captionLines.map((part, i) => (
              <tspan key={part} x={PAD_L + iw + 12} dy={i === 0 ? 0 : 12}>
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

export function WaterlineChart({
  points,
  limit,
  labels,
  width = CHART_WIDTH.wide,
}: {
  points: WaterPoint[]
  limit: number
  labels: { net: string; contributed: string; limit: string }
  width?: number
}) {
  const W = width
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

  // A withheld point breaks the line: the net series stops where it is unknown.
  const known = points.findIndex((p) => p.net === null)
  const netPoints = (known === -1 ? points : points.slice(0, known)).map(
    (p, i) => [x(i), y(p.net!)] as const,
  )
  const contribKnown = points.findIndex((p) => p.contributed === null)
  const contribPoints = contribKnown === -1 ? points : points.slice(0, contribKnown)
  let step = ''
  contribPoints.forEach((p, i) => {
    step += i === 0 ? `M${x(0)},${y(p.contributed!)}` : ` H${x(i)} V${y(p.contributed!)}`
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
      width="100%"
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
      {points.map((p, i) => (
        <text key={p.key} x={x(i)} y={padT + ih + 18} textAnchor="middle" className={tickClass}>
          {p.label}
          {p.partial ? '*' : ''}
        </text>
      ))}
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
      {step !== '' && (
        <path d={step} fill="none" stroke="var(--chart-3)" strokeWidth="2" strokeLinejoin="round" />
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
