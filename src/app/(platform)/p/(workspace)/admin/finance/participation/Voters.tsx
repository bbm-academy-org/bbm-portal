import { TriangleAlertIcon } from 'lucide-react'
import React from 'react'

import { votersText } from './participation-view'

/** Who may vote today and whether a vote can open: on a card and in the form that adds (EARS-1142). */
export function Voters({ voters, minVoters }: { voters: readonly string[]; minVoters: number }) {
  const { today, shortage } = votersText(voters, minVoters)
  return (
    <>
      <p className="text-foreground">{today}</p>
      {shortage !== null && (
        <p className="flex items-start gap-1.5 text-destructive">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {shortage}
        </p>
      )}
    </>
  )
}
