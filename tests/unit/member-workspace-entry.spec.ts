import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

import { memberWorkspaceEntry } from '@/lib/member'
import { cabinetResources, cabinetSchemas } from '@/app/(platform)/p/(workspace)/admin/resources'
import type { CabinetWorkspaceEntry } from '@/lib/workspace/contract'
import { WORKSPACE_REGISTRY } from '@/lib/workspace/registry'
import { buildLauncherView, isOpenable, switcherEntries } from '@/lib/workspace'

describe('cabinet-only workspace entries (spec 311 buildability correction, EARS-401/409/441)', () => {
  it('EARS-401: carries only cabinet identity and its admin section (D-10)', () => {
    const entry: CabinetWorkspaceEntry = memberWorkspaceEntry
    expect(Object.keys(entry).sort()).toEqual(['admin', 'kind', 'name', 'slug'])
    expect(entry.kind).toBe('cabinet')
    expect(isOpenable(entry)).toBe(false)
  })

  it('EARS-401: a cabinet-only entry cannot grow a launcher target by type (D-10)', () => {
    const entry: CabinetWorkspaceEntry = {
      kind: 'cabinet',
      slug: 'fixture',
      name: 'Fixture',
      admin: { label: 'Fixture', resources: [] },
      // @ts-expect-error cabinet-only entries have no href
      href: '/p/fixture',
    }
    expect(entry.href).toBe('/p/fixture')
  })

  it('EARS-402/412: is absent from launcher and switcher by construction', async () => {
    expect(await buildLauncherView([memberWorkspaceEntry], () => true)).toEqual([])
    expect(switcherEntries([memberWorkspaceEntry], () => true)).toEqual([])
  })

  it('EARS-409/441: appears in the cabinet under the singular member slug (D-9)', () => {
    expect(memberWorkspaceEntry.slug).toBe('member')
    expect(WORKSPACE_REGISTRY).toContain(memberWorkspaceEntry)
    const resources = cabinetResources(WORKSPACE_REGISTRY)
    const members = resources.find((resource) => resource.name === 'member.members')
    expect(members).toMatchObject({
      list: '/p/admin/member/members',
      show: '/p/admin/member/members/show/:id',
      create: '/p/admin/member/members/create',
      edit: '/p/admin/member/members/edit/:id',
    })
    expect(cabinetSchemas(WORKSPACE_REGISTRY)['member.members']).toBe(
      memberWorkspaceEntry.admin.resources[0].schema,
    )
  })

  it('EARS-409/434: the cabinet index consumes the cabinet-only section too', async () => {
    // The index reads the session since #479 — it lists the sections THIS
    // viewer may administer — so the screen is awaited with an admin in front
    // of it, for whom every declared section is still listed.
    vi.resetModules()
    vi.doMock('@/auth', () => ({
      auth: async () => ({ user: { email: 'a@bbm.local', roles: ['platform-admin'] } }),
    }))
    const { default: AdminIndexPage } = await import('@/app/(platform)/p/(workspace)/admin/page')
    const html = renderToStaticMarkup(await AdminIndexPage())
    expect(html).toContain('data-section="member"')
    expect(html).toContain('data-section-item="member.members"')
    vi.doUnmock('@/auth')
    vi.resetModules()
  })
})
