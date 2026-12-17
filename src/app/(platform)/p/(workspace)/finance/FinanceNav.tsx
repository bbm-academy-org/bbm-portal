'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { MenuIcon, XIcon } from 'lucide-react'
import type React from 'react'
import { useState } from 'react'

import { initials } from '../TopBar'
import { Button } from '@/ui/button'
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/ui/sheet'
import { cn } from '@/ui/utils'

/**
 * The option-A sidebar (#703): «Финансы» lists its sections, «Платформа» the
 * other `/p` sections the member can open. The current section is marked by the
 * accent tint and `aria-current`; the longest matching prefix wins, so
 * `/p/finance/reports/budget` marks «Бюджет», not «Обзор». The workspace top
 * bar does not render on finance pages (spec 311 EARS-425, `ownShell`), so the
 * sidebar ends with the member block and «Выйти», and lists the external tools (a
 * new tab, marked ↗). Below `md` (768 px) the sidebar steps aside for a bar with a
 * menu button that opens the same sidebar as a sheet (EARS-428); a link closes it.
 */
export const FINANCE_SECTIONS = [
  { href: '/p/finance', name: 'Обзор' },
  { href: '/p/finance/reports/budget', name: 'Бюджет' },
  { href: '/p/finance/operations', name: 'Операции' },
  { href: '/p/finance/requests', name: 'Заявки' },
  { href: '/p/finance/reports/market-rate', name: 'Курс против рынка' },
  { href: '/p/finance/contractor-process', name: 'Работа с исполнителями' },
] as const

/**
 * The budget vote (spec 746) is not released: no released page may link to it, so its entry
 * is in the menu only for a reader who is already there. #775 moves it into the list above.
 */
const UNRELEASED_SECTION = { href: '/p/finance/budgets', name: 'Бюджеты' }

type Section = { href: string; name: string }

const isWithin = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`)

function sectionsAt(pathname: string): readonly Section[] {
  if (!isWithin(pathname, UNRELEASED_SECTION.href)) return FINANCE_SECTIONS
  const [overview, budget, ...others] = FINANCE_SECTIONS
  return [overview, budget, UNRELEASED_SECTION, ...others]
}

function currentHref(sections: readonly Section[], pathname: string): string | null {
  const matches = sections.filter((section) => isWithin(pathname, section.href))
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
  const sections = sectionsAt(pathname)
  const current = currentHref(sections, pathname)
  const [open, setOpen] = useState(false)
  const section = sections.find((entry) => entry.href === current)?.name
  return (
    <>
      <div
        data-finance-narrow-bar
        className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b border-line bg-panel px-2 md:hidden"
      >
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Меню" className="text-ink-2">
              <MenuIcon />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            aria-describedby={undefined}
            showCloseButton={false}
            className="gap-0 bg-panel p-0 text-ink-1 data-[side=left]:w-[264px]"
          >
            <div className="flex items-center justify-between border-b border-line py-2 pr-2 pl-5">
              <SheetTitle className="text-14 font-medium text-ink-1">Меню</SheetTitle>
              <SheetClose asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Закрыть" className="text-ink-2">
                  <XIcon />
                </Button>
              </SheetClose>
            </div>
            <SidebarBody
              sections={sections}
              current={current}
              platform={platform}
              member={member}
              onNavigate={() => setOpen(false)}
            />
          </SheetContent>
        </Sheet>
        <span className="text-14 text-ink-3">Финансы</span>
        {section && (
          <>
            <span aria-hidden className="text-14 text-ink-3">
              ·
            </span>
            <span className="truncate text-14 font-medium text-ink-1">{section}</span>
          </>
        )}
      </div>
      <aside className="hidden border-r border-line bg-panel md:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <SidebarBody sections={sections} current={current} platform={platform} member={member} />
        </div>
      </aside>
    </>
  )
}

function SidebarBody({
  sections,
  current,
  platform,
  member,
  onNavigate,
}: {
  sections: readonly Section[]
  current: string | null
  platform: { href: string; name: string; external: boolean }[]
  member: { name: string; signOut: React.ReactNode }
  onNavigate?: () => void
}) {
  return (
    <>
      <nav aria-label="Разделы" className="flex flex-col gap-0.5 overflow-y-auto px-3 py-4">
        <Group title="Финансы" />
        {sections.map((entry) => (
          <Item
            key={entry.href}
            href={entry.href}
            current={entry.href === current}
            onNavigate={onNavigate}
          >
            {entry.name}
          </Item>
        ))}
        <Group title="Платформа" />
        {platform.map((entry) => (
          <Item
            key={entry.href}
            href={entry.href}
            current={false}
            external={entry.external}
            onNavigate={onNavigate}
          >
            {entry.name}
          </Item>
        ))}
      </nav>
      <div
        role="group"
        aria-label="Участник"
        className="mt-auto flex items-center gap-2 border-t border-line px-3 py-3"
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
    </>
  )
}

function Group({ title }: { title: string }) {
  return <div className="px-2 pt-3 pb-1 text-12 text-ink-3 first:pt-0">{title}</div>
}

function Item({
  href,
  current,
  external = false,
  onNavigate,
  children,
}: {
  href: string
  current: boolean
  external?: boolean
  onNavigate?: () => void
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      onClick={onNavigate}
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
        <>
          <span className="sr-only"> (откроется в новой вкладке)</span>
          <span aria-hidden className="ml-auto pl-2 text-12 text-ink-3">
            ↗
          </span>
        </>
      )}
    </Link>
  )
}
