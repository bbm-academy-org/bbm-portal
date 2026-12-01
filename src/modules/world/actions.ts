'use server'

import { revalidatePath } from 'next/cache'

import { auth } from '@/auth'
import { changeWorkStatus, getWorld, type WorkStatusChangeResult } from '@/lib/world'

/**
 * The game world's member write endpoint (spec 633 slice 3, #639), the same
 * shape as `src/modules/vote/actions.ts`: Next checks the request's Origin for
 * an action, and the action asks `auth()` itself — no layout covers an action
 * endpoint (EARS-462). The world the checks run against is the one the server
 * shows (`getWorld()`), never a world or a work list sent by the client; the
 * permission and the rules are the service's (`@/lib/world`). The work card
 * that calls this is slice 6c.
 */
export async function changeWorkStatusAction(input: {
  workId: string
  status: string
  version: number
}): Promise<WorkStatusChangeResult> {
  // An action is a public endpoint: a null or non-object body is a refusal,
  // not a TypeError (500). Field checks are the service's.
  if (typeof input !== 'object' || input === null) {
    return { ok: false, error: 'Некорректный запрос.' }
  }
  const result = await changeWorkStatus(await auth(), await getWorld(), {
    workId: input.workId,
    status: input.status,
    version: input.version,
  })
  if (result.ok && result.outcome === 'saved') revalidatePath('/p/world')
  return result
}
