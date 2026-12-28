import { readFileSync } from 'node:fs'

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApprovalRules } from '@/app/(platform)/p/(workspace)/finance/reports/budget/ApprovalRules'
import { RulesLink } from '@/app/(platform)/p/(workspace)/finance/RulesLink'
import { DEFAULT_APPROVAL_SETTINGS, votesNeeded, type ApprovalSettings } from '@/lib/finance'

/** The rules of approval on the budget dashboard — spec 746 EARS-1046 (#801). */

const squeezed = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The quoted text of «The rules from the opening to the full release», without its markup. */
function specText(): string {
  const spec = readFileSync('docs/specs/746-budget-approval.md', 'utf8')
  const section = spec.split('#### The rules from the opening to the full release')[1]!
  const quoted = section
    .split(/\r?\n/)
    .filter((line) => line.startsWith('>'))
    .map((line) => line.replace(/^>\s*(\d+\.\s)?/, ''))
  return squeezed(quoted.join(' ').replaceAll('**', ''))
}

const element = (settings: Partial<ApprovalSettings> = {}) =>
  createElement(ApprovalRules, { settings: { ...DEFAULT_APPROVAL_SETTINGS, ...settings } })

/** What is read on the page, without the button of the block. */
function pageText(settings: Partial<ApprovalSettings> = {}): string {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(element(settings))
  host.querySelectorAll('button').forEach((button) => button.remove())
  // Blocks stand apart on the page; in `textContent` nothing separates them.
  host.querySelectorAll('h2, h3, p, li').forEach((block) => block.append(' '))
  return squeezed(host.textContent ?? '')
}

afterEach(cleanup)

describe('the rules text (spec 746 EARS-1046)', () => {
  it('EARS-1046: with the defaults it equals the text of the spec, word for word', () => {
    expect(specText()).toContain('Правила согласования бюджета Черновик.')
    expect(pageText()).toBe(specText())
  })

  it.each([
    [{ minVoters: 2 }, 'могут меньше 2 человек, голосование'],
    [{ minVoters: 5 }, 'могут меньше 5 человек, голосование'],
    [{ minVoters: 12 }, 'могут меньше 12 человек, голосование'],
    [{ votingDays: 21 }, 'обычно даётся 21 день.'],
    [{ votingDays: 3 }, 'обычно даётся 3 дня.'],
    [{ votingDays: 7 }, 'обычно даётся 7 дней.'],
    [{ votingDays: 111, maxVotingDays: 180 }, 'обычно даётся 111 дней.'],
    [{ votingDays: 112, maxVotingDays: 180 }, 'обычно даётся 112 дней.'],
    [{ reactionDays: 1 }, 'есть 1 день, чтобы подумать'],
    [{ reactionDays: 2 }, 'есть 2 дня, чтобы подумать'],
    [{ reactionDays: 11 }, 'есть 11 дней, чтобы подумать'],
    [{ minVotingDays: 21, votingDays: 21 }, 'не меньше 21 полного дня, не больше'],
    [{ minVotingDays: 2 }, 'не меньше 2 полных дней, не больше'],
    [{ minVotingDays: 5 }, 'не меньше 5 полных дней, не больше'],
    [{ minVotingDays: 11, votingDays: 11 }, 'не меньше 11 полных дней, не больше'],
    [{ maxVotingDays: 21 }, 'не больше 21 дня и не позже'],
    [{ maxVotingDays: 22 }, 'не больше 22 дней и не позже'],
    [{ maxVotingDays: 60 }, 'не больше 60 дней и не позже'],
    [{ maxVotingDays: 111 }, 'не больше 111 дней и не позже'],
  ] as const)('EARS-1046: the words agree with the numbers of %o', (settings, words) => {
    expect(pageText(settings)).toContain(words)
  })

  it('EARS-1046: the examples take their votes from the rule of the vote, whatever the settings', () => {
    const example = `Если голосующих 5, нужны ${votesNeeded(5)} голоса, если 6 — нужны ${votesNeeded(6)}.`
    expect(pageText()).toContain(example)
    expect(pageText({ minVoters: 20 })).toContain(example)
  })
})

describe('the block and its links (spec 746 EARS-1046)', () => {
  const block = () => screen.getByRole('region', { name: 'Правила согласования бюджета' })

  it('EARS-1046: it stands open and may be collapsed; the link in the header opens it again', () => {
    render(createElement('div', null, createElement(RulesLink, { here: true }), element()))
    expect(within(block()).getByText(/Подготовить бюджет может один человек/)).toBeTruthy()

    fireEvent.click(within(block()).getByRole('button', { name: 'Свернуть' }))
    expect(within(block()).queryByText(/Подготовить бюджет может один человек/)).toBeNull()

    const link = screen.getByRole('link', { name: 'Правила согласования' })
    expect(link.getAttribute('href')).toBe(`#${block().id}`)
    expect(link.getAttribute('target')).toBeNull()
    fireEvent.click(link)
    expect(within(block()).getByText(/Подготовить бюджет может один человек/)).toBeTruthy()
  })

  it('EARS-1046: from any other page the link opens the block in a new tab', () => {
    render(createElement(RulesLink))
    const link = screen.getByRole('link', { name: /^Правила согласования.*в новой вкладке/ })
    expect(link.getAttribute('href')).toBe('/p/finance/reports/budget#approval-rules')
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('EARS-1046: a page opened at the rules goes to them when it arrives after its loading screen', () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    render(element())
    expect(scrolled).not.toHaveBeenCalled()
    cleanup()
    window.location.hash = '#approval-rules'
    render(element())
    expect(scrolled.mock.contexts).toEqual([block()])
    window.location.hash = ''
  })
})
