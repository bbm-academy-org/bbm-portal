'use client'

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { useMemo } from 'react'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Button } from '@/ui/button'
import { cn } from '@/ui/utils'

type DataTablePaginationProps = {
  currentPage: number
  pageCount: number
  setCurrentPage: (page: number) => void
  pageSize: number
  setPageSize: (size: number) => void
  total?: number
  /** The sizes a register offers, where they are its own contract (#737). */
  pageSizes?: readonly number[]
}

const PAGE_SIZES = [10, 20, 30, 40, 50] as const

export function DataTablePagination({
  currentPage,
  pageCount,
  setCurrentPage,
  pageSize,
  setPageSize,
  total,
  pageSizes = PAGE_SIZES,
}: DataTablePaginationProps) {
  const pageSizeOptions = useMemo(() => {
    const optionsSet = new Set<number>(pageSizes)

    if (!optionsSet.has(pageSize)) {
      optionsSet.add(pageSize)
    }

    return Array.from(optionsSet).sort((a, b) => a - b)
  }, [pageSize, pageSizes])

  return (
    <div
      className={cn(
        'flex',
        'items-center',
        'justify-between',
        'flex-wrap',
        'px-2',
        'w-full',
        'gap-2',
      )}
    >
      <div className={cn('flex-1', 'text-sm', 'text-muted-foreground', 'whitespace-nowrap')}>
        {typeof total === 'number' ? `Всего записей: ${total}` : null}
      </div>
      <div className={cn('flex', 'items-center', 'flex-wrap', 'gap-2')}>
        <div className={cn('flex', 'items-center', 'gap-2')}>
          <span className={cn('text-sm', 'font-medium')}>Строк на странице</span>
          <Select value={`${pageSize}`} onValueChange={(v) => setPageSize(Number(v))}>
            <SelectTrigger className={cn('h-8', 'w-[70px]')}>
              <SelectValue placeholder={pageSize} />
            </SelectTrigger>
            {/* No `data-bbm-ui` here: since #487 `SelectContent` carries the theme
                scope into its own portal (`src/ui/README.md`). */}
            <SelectContent side="top">
              {pageSizeOptions.map((size) => (
                <SelectItem key={size} value={`${size}`}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className={cn('flex', 'items-center', 'flex-wrap', 'gap-2')}>
          <div className={cn('flex', 'items-center', 'justify-center', 'text-sm', 'font-medium')}>
            Страница {currentPage} из {pageCount}
          </div>
          <div className={cn('flex', 'items-center', 'gap-2')}>
            <Button
              variant="outline"
              className={cn('hidden', 'h-8', 'w-8', 'p-0', 'lg:flex')}
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
              aria-label="Первая страница"
            >
              <ChevronsLeft />
            </Button>
            <Button
              variant="outline"
              className={cn('h-8', 'w-8', 'p-0')}
              onClick={() => setCurrentPage(currentPage - 1)}
              disabled={currentPage === 1}
              aria-label="Предыдущая страница"
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              className={cn('h-8', 'w-8', 'p-0')}
              onClick={() => setCurrentPage(currentPage + 1)}
              disabled={currentPage === pageCount}
              aria-label="Следующая страница"
            >
              <ChevronRight />
            </Button>
            <Button
              variant="outline"
              className={cn('hidden', 'h-8', 'w-8', 'p-0', 'lg:flex')}
              onClick={() => setCurrentPage(pageCount)}
              disabled={currentPage === pageCount}
              aria-label="Последняя страница"
            >
              <ChevronsRight />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

DataTablePagination.displayName = 'DataTablePagination'
