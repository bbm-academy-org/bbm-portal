'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type React from 'react'

import { initials } from '../TopBar'
import { cn } from '@/ui/utils'

/**
 * The option-A sidebar (#703): «Финансы» lists its sections, «Платформа» the
 * other `/p` sections the member can open. The current section is marked by the
 * accent tint and `aria-current`; the longest matching prefix wins, so
 * `/p/finance/reports/budget` marks «Бюджет», not «Обзор». The workspace top
 * bar does not render on finance pages, so the sidebar ends with the member block
 * and «Выйти», and lists the external tools (a new tab, marked ↗).
 */
export const FINANCE_SECTIONS = [
  { href: '/p/finance', name: 'Обзор' },
  { href: '/p/finance/reports/budget', name: 'Бюджет' },
  { href: '/p/finance/requests', name: 'Заявки' },
  { href: '/p/finance/reports/market-rate', name: 'Курс против рынка' },
] as const

function currentHref(pathname: string): string | null {
  const matches = FINANCE_SECTIONS.filter(
    (section) => pathname === section.href || pathname.startsWith(`${section.href}/`),
  )
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null
}

export function FinanceNav({
  platform,
  member,
}: {
  platform: { href: string; name: string; external: boolean }[]
  member: { name: string; signOut: React.ReactNode }
}) {
  const pathname = usePathname() ?? ''
  const current = currentHref(pathname)
  return (
    <aside className="border-b border-line bg-panel md:border-r md:border-b-0">
      <div className="flex flex-col md:sticky md:top-0 md:h-screen">
        <nav
          aria-label="Разделы"
          className="flex flex-wrap items-center gap-0.5 px-3 py-2 md:flex-col md:flex-nowrap md:items-stretch md:overflow-y-auto md:py-4"
        >
          <Group title="Финансы" />
          {FINANCE_SECTIONS.map((section) => (
            <Item key={section.href} href={section.href} current={section.href === current}>
              {section.name}
            </Item>
          ))}
          <Group title="Платформа" />
          {platform.map((entry) => (
            <Item key={entry.href} href={entry.href} current={false} external={entry.external}>
              {entry.name}
            </Item>
          ))}
        </nav>
        <div
          role="group"
          aria-label="Участник"
          className="flex items-center gap-2 border-t border-line px-3 py-2 md:mt-auto md:py-3"
        >
          <span
            aria-hidden
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-raised text-12 font-medium text-ink-2"
          >
            {initials(member.name)}
          </span>
          <span className="min-w-0 flex-1 truncate text-13 text-ink-2">{member.name}</span>
          {member.signOut}
        </div>
      </div>
    </aside>
  )
}

function Group({ title }: { title: string }) {
  return <div className="hidden px-2 pt-3 pb-1 text-12 text-ink-3 first:pt-0 md:block">{title}</div>
}

function Item({
  href,
  current,
  external = false,
  children,
}: {
  href: string
  current: boolean
  external?: boolean
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={cn(
        'flex items-center rounded-md px-2 py-1.5 text-14 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        current
          ? 'bg-brand-soft font-medium text-ink-1'
          : 'text-ink-2 hover:bg-raised hover:text-ink-1 active:bg-hover',
      )}
    >
      {children}
      {external && (
        <span aria-hidden className="ml-auto pl-2 text-12 text-ink-3">
          ↗
        </span>
      )}
    </Link>
  )
}
