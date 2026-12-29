import {
  participationChangedSchema,
  participationPageSchema,
  type ParticipationChanged,
  type ParticipationPage,
} from '@/lib/finance/participation/page-contract'
import { createModuleApiClient, createSchemaResponseValidator } from '@/lib/platform/cabinet'

const PATH = '/finance/admin/participation'
const RESOURCE = 'роли в проектах'

const pages = createModuleApiClient({
  validateResponse: createSchemaResponseValidator(participationPageSchema),
})
const changes = createModuleApiClient({
  validateResponse: createSchemaResponseValidator(participationChangedSchema),
})

export const readPage = () => pages.one<ParticipationPage>({ resource: RESOURCE, path: PATH })

/** In the shape of the command's file (spec 748 EARS-1125); the module checks it. */
export type Change =
  | { act: 'add'; member: string; project: string; role: string; from: string; basis: string }
  | { act: 'end'; number: number; lastDay: string }
  | { act: 'cancel'; number: number; reason: string }

export const sendChange = (change: Change) =>
  changes.one<ParticipationChanged>({
    resource: RESOURCE,
    path: PATH,
    init: { method: 'POST', body: JSON.stringify(change) },
  })

/** Without an answer nobody knows whether the change was made, so the reader is sent to look. */
export const NO_ANSWER =
  'Сервер не ответил. Проверьте в списке, появилось ли изменение, и только потом повторите.'
