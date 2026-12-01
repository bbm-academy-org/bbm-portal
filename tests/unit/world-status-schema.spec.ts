// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { WORLD_WORK_STATUS_VALUES } from '@/lib/platform/db/schema/world/world-work-status'
import { WORK_STATUSES } from '@/lib/world/derive'

/**
 * The storage CHECK and the module's status list are one vocabulary (spec 633,
 * #639): the schema file names the five statuses literally because a schema
 * directory does not import a module library, so this pins the two together.
 */
describe('the world work status vocabulary', () => {
  it('EARS-851: the stored statuses are exactly the five statuses of the world module', () => {
    expect([...WORLD_WORK_STATUS_VALUES]).toEqual([...WORK_STATUSES])
  })
})
