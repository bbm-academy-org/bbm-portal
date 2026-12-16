import { Skeleton } from '@/ui/skeleton'

import { PageBody, PageHead } from '../PageHead'

export default function BudgetsLoading() {
  return (
    <section aria-label="Загружаем бюджеты" aria-busy="true">
      <PageHead
        title="Бюджеты"
        titleId="budgets-loading"
        sub={<Skeleton className="mt-1 h-3 w-56 bg-sunken" />}
      />
      <PageBody>
        <div className="rounded-lg border border-line bg-panel">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center gap-6 border-t border-line px-4 py-3.5">
              <Skeleton className="h-3.5 w-1/4 bg-hover" />
              <Skeleton className="hidden h-3.5 w-1/6 bg-hover sm:block" />
              <Skeleton className="ml-auto h-3.5 w-24 bg-hover" />
            </div>
          ))}
        </div>
      </PageBody>
    </section>
  )
}
