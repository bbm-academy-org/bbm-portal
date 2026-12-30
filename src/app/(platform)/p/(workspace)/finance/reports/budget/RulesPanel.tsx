'use client'

import { ChevronDownIcon } from 'lucide-react'
import type React from 'react'
import { useEffect, useState } from 'react'

import { Button } from '@/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/collapsible'
import { Panel } from '@/ui/panel'

import { RULES_ID, SHOW_RULES } from '../../RulesLink'

/** The block of the rules: open on every visit, collapsed only until the link asks for it. */
export function RulesPanel({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener(SHOW_RULES, show)
    return () => window.removeEventListener(SHOW_RULES, show)
  }, [])
  useEffect(() => {
    // The page arrives after its loading screen, and by then the browser may have stopped looking
    // for the anchor of the address. A reader who has scrolled already is left where they are.
    if (window.location.hash === `#${RULES_ID}` && window.scrollY === 0) {
      document.getElementById(RULES_ID)?.scrollIntoView()
    }
  }, [])
  return (
    <Collapsible asChild open={open} onOpenChange={setOpen}>
      <Panel
        id={RULES_ID}
        // Below `md` the sticky bar with the menu covers the first 48 px.
        className="scroll-mt-16 md:scroll-mt-4"
        title={title}
        titleId="approval-rules-title"
        actions={
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="group/rules text-ink-2 max-md:min-h-11">
              {open ? 'Свернуть' : 'Развернуть'}
              <ChevronDownIcon
                aria-hidden
                className="transition-transform duration-200 group-data-[state=open]/rules:rotate-180 motion-reduce:transition-none"
              />
            </Button>
          </CollapsibleTrigger>
        }
      >
        <CollapsibleContent>{children}</CollapsibleContent>
      </Panel>
    </Collapsible>
  )
}
