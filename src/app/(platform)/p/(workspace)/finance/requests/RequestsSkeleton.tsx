import { Skeleton } from '@/ui/skeleton'

import { PageBody, PageHead } from '../PageHead'
import { REQUEST_BOARD_COLUMNS } from './request-board-model'
import type { RequestsView } from './request-table-model'

/**
 * The shape `/p/finance/requests` holds while it reads (#388 defect C): the real
 * page head, then the surfaces of the view that is coming. One component for the
 * route's `loading.tsx` and the screen's own `isLoading` branch, so the two grey
 * frames a reader may see back to back agree. The route can only promise the
 * default view; the screen asks the browser through `requestsLoadingView`.
 *
 * The words say what is loading (#473 item 2), where the loaded page's own title
 * and sub line sit. The register's placeholder is deliberately NOT a `<table>`:
 * that markup is the whitelist block's.
 */
export function RequestsSkeleton({ view }: { view: RequestsView }) {
  return (
    <section aria-label="Загружаем заявки" role="status" aria-busy="true">
      <PageHead
        title="Заявки"
        titleId="requests-heading"
        sub="Загружаем заявки…"
        actions={
          <>
            <Skeleton className="h-7 w-56 max-w-full bg-sunken" />
            <Skeleton className="h-7 w-28 bg-sunken" />
          </>
        }
      />
      <PageBody>
        {view === 'board' ? (
          <div data-skeleton="board" className="grid gap-3 lg:grid-cols-4">
            {REQUEST_BOARD_COLUMNS.map((column) => (
              <div
                key={column.status}
                className="space-y-2 rounded-lg border border-line bg-sunken p-3"
              >
                <Skeleton className="h-4 w-32 max-w-full bg-hover" />
                {[0, 1, 2].map((card) => (
                  <Skeleton key={card} className="h-28 w-full bg-panel" />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-12 gap-3">
              {['w-32', 'w-28', 'w-24', 'w-48'].map((width) => (
                <div
                  key={width}
                  className="col-span-12 space-y-2.5 rounded-lg border border-line bg-panel px-4 py-3 sm:col-span-6 xl:col-span-3"
                >
                  <Skeleton className="h-3 w-24 bg-hover" />
                  <Skeleton className={`h-6 bg-hover ${width}`} />
                </div>
              ))}
            </div>
            <Skeleton className="h-7 w-full bg-sunken sm:w-2/3" />
            <div data-skeleton="register" className="rounded-lg border border-line bg-panel px-4">
              {[0, 1, 2, 3, 4, 5].map((row) => (
                <div
                  key={row}
                  className="flex items-center gap-6 border-t border-line py-3.5 first:border-t-0"
                >
                  <Skeleton className="h-4 w-16 bg-hover" />
                  <Skeleton className="h-4 w-2/5 bg-hover" />
                  <Skeleton className="ml-auto h-4 w-24 bg-hover" />
                </div>
              ))}
            </div>
          </>
        )}
      </PageBody>
    </section>
  )
}
