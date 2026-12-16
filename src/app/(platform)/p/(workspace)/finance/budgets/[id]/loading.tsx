import { Skeleton } from '@/ui/skeleton'

import { PageBody, PageHead } from '../../PageHead'

export default function BudgetLoading() {
  return (
    <section aria-label="Загружаем бюджет" aria-busy="true">
      <PageHead
        title="Бюджет"
        titleId="budget-loading"
        sub={<Skeleton className="mt-1 h-3 w-56 bg-sunken" />}
      />
      <PageBody>
        <div className="flex flex-col gap-4 rounded-lg border border-line bg-panel px-5 py-4">
          <Skeleton className="h-14 w-64 bg-hover" />
          <Skeleton className="h-[120px] w-full bg-hover md:h-[168px]" />
          <Skeleton className="h-9 w-full bg-hover md:w-2/3" />
        </div>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_372px] min-[106.25rem]:grid-cols-[minmax(0,1fr)_560px]">
          <Skeleton className="h-96 rounded-lg bg-panel" />
          <Skeleton className="h-96 rounded-lg bg-panel" />
        </div>
      </PageBody>
    </section>
  )
}
