import { Skeleton } from '@/ui/skeleton'

import { PageBody, PageHead } from '../PageHead'

/** The register while it loads: the same columns, so the rows land where they were promised. */
export default function OperationsLoading() {
  return (
    <section aria-label="Загружаем операции" aria-busy="true">
      <PageHead
        title="Операции"
        titleId="operations-loading"
        sub={<Skeleton className="mt-1 h-3 w-56 bg-sunken" />}
      />
      <PageBody>
        <div className="grid items-start gap-3 xl:grid-cols-[264px_minmax(0,1fr)] min-[106.25rem]:grid-cols-[300px_minmax(0,1fr)]">
          <div className="rounded-lg border border-line bg-panel px-4 py-3">
            <Skeleton className="h-4 w-20 bg-hover" />
            <div className="mt-4 hidden space-y-4 xl:block">
              {['w-full', 'w-3/4', 'w-5/6', 'w-2/3', 'w-4/5', 'w-3/4', 'w-1/2', 'w-2/3'].map(
                (width, index) => (
                  <Skeleton key={index} className={`h-3.5 bg-hover ${width}`} />
                ),
              )}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-panel">
            <div className="flex flex-wrap gap-2 px-4 py-3">
              {['w-56', 'w-28', 'w-36', 'w-28', 'w-28', 'w-32'].map((width, index) => (
                <Skeleton key={index} className={`h-[30px] max-w-full bg-hover ${width}`} />
              ))}
            </div>
            {Array.from({ length: 14 }, (_, index) => (
              <div key={index} className="flex items-center gap-6 border-t border-line px-4 py-2.5">
                <Skeleton className="h-3.5 w-12 bg-hover" />
                <Skeleton className="h-3.5 w-1/4 bg-hover" />
                <Skeleton className="hidden h-3.5 w-1/5 bg-hover sm:block" />
                <Skeleton className="ml-auto h-3.5 w-24 bg-hover" />
              </div>
            ))}
          </div>
        </div>
      </PageBody>
    </section>
  )
}
