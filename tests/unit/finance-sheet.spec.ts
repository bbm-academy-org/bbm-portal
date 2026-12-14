import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useLastShown } from '@/app/(platform)/p/(workspace)/finance/FinanceSheet'

describe('a side sheet that is closing (#728)', () => {
  it('keeps what it showed until the next record is opened', () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string | null }) => useLastShown(value),
      { initialProps: { value: null as string | null } },
    )
    expect(result.current).toBeNull()
    rerender({ value: 'Ноябрь' })
    expect(result.current).toBe('Ноябрь')
    rerender({ value: null })
    expect(result.current).toBe('Ноябрь')
    rerender({ value: 'Октябрь' })
    expect(result.current).toBe('Октябрь')
  })
})
