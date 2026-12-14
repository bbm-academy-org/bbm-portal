import { Skeleton } from '@/ui/skeleton'

/**
 * The section-wide loading state, in the shape the finance pages arrive in: the
 * page-head strip, a row of KPI tiles, then a wide panel beside a narrow one.
 * The same surfaces and grid, so the figures land where their placeholders were.
 */
export default function FinanceLoading() {
  return (
    <section aria-label="Загружаем финансы" aria-busy="true">
      <div className="flex min-h-14 items-center gap-3 border-b border-line bg-page px-5 py-3">
        <div className="space-y-2">
          <Skeleton className="h-5 w-40 bg-sunken" />
          <Skeleton className="h-3 w-64 max-w-full bg-sunken" />
        </div>
        <Skeleton className="ml-auto hidden h-7 w-44 bg-sunken sm:block" />
      </div>
      <div className="flex flex-col gap-3 px-5 pt-4 pb-8">
        <div className="grid grid-cols-12 gap-3">
          {['w-32', 'w-28', 'w-36', 'w-24'].map((width) => (
            <div
              key={width}
              className="col-span-12 space-y-2.5 rounded-lg border border-line bg-panel px-4 py-3.5 sm:col-span-6 xl:col-span-3"
            >
              <Skeleton className="h-3 w-24 bg-hover" />
              <Skeleton className={`h-6 bg-hover ${width}`} />
              <Skeleton className="h-3 w-36 max-w-full bg-hover" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-12 gap-3">
          <PanelSkeleton className="col-span-12 xl:col-span-8" />
          <PanelSkeleton className="col-span-12 xl:col-span-4" />
        </div>
      </div>
    </section>
  )
}

function PanelSkeleton({ className }: { className: string }) {
  return (
    <div className={`rounded-lg border border-line bg-panel px-4 pt-4 pb-2 ${className}`}>
      <Skeleton className="h-3.5 w-36 bg-hover" />
      <div className="mt-3">
        {['w-2/5', 'w-1/2', 'w-1/3', 'w-2/5', 'w-1/4'].map((width, index) => (
          <div
            key={index}
            className="flex items-center justify-between gap-6 border-t border-line py-3 first:border-t-0"
          >
            <Skeleton className={`h-3.5 bg-hover ${width}`} />
            <Skeleton className="h-3.5 w-20 bg-hover" />
          </div>
        ))}
      </div>
    </div>
  )
}
