import { votesNeeded, type ApprovalSettings } from '@/lib/finance'

import { approvalRules, RULES_TITLE } from './rules-view'
import { RulesPanel } from './RulesPanel'

/**
 * «Правила согласования бюджета», the last block of the dashboard (spec 746 EARS-1046): the text
 * with the settings in force. It is read, not compared, so it runs in columns of a readable width
 * that fill the page from left to right.
 */
export function ApprovalRules({ settings }: { settings: ApprovalSettings }) {
  return (
    <RulesPanel title={RULES_TITLE}>
      <div className="columns-[22rem] gap-8 text-14 leading-relaxed text-ink-2 min-[106.25rem]:columns-[30rem] min-[106.25rem]:gap-10">
        {approvalRules(settings, votesNeeded).map(({ title, parts }) => (
          <section key={title} className="mb-4 break-inside-avoid last:mb-0">
            <h3 className="inline font-semibold text-ink-1">{title}</h3>{' '}
            {parts.map((part, index) =>
              typeof part === 'string' ? (
                <p key={index} className="first-of-type:inline">
                  {part}
                </p>
              ) : (
                <ol key={index} className="my-1 list-decimal space-y-1 pl-5">
                  {part.map((condition) => (
                    <li key={condition}>{condition}</li>
                  ))}
                </ol>
              ),
            )}
          </section>
        ))}
      </div>
    </RulesPanel>
  )
}
