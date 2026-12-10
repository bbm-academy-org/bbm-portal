import type { ReactNode } from 'react'

import { SectionColumn } from '../../PageHead'

/** This section's own composition in the `/p` language is a #703 follow-up; until then it keeps its column. */
export default function SectionLayout({ children }: { children: ReactNode }) {
  return <SectionColumn>{children}</SectionColumn>
}
