'use client'

import { ChevronDownIcon, PlusIcon } from 'lucide-react'
import React from 'react'

import type {
  ParticipationPage,
  ParticipationProject,
  ParticipationRecord,
} from '@/lib/finance/participation/page-contract'
import { Alert, AlertDescription } from '@/ui/alert'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/collapsible'
import { Skeleton } from '@/ui/skeleton'

import { useLastShown } from '../../../finance/FinanceSheet'
import { refusalOf } from '../refusal'
import { AddPanel } from './AddPanel'
import { CancelPanel, EndPanel } from './ChangePanels'
import { readPage } from './client'
import { sharedNames, splitRecords, type SharedNames } from './participation-view'
import { Records } from './Records'
import { Voters } from './Voters'

type Act =
  | { act: 'add'; project: ParticipationProject }
  | { act: 'end' | 'cancel'; project: ParticipationProject; record: ParticipationRecord }

const addButtonId = (project: ParticipationProject) => `add-role-${project.id}`

export function ParticipationScreen() {
  const [page, setPage] = React.useState<ParticipationPage | null>(null)
  const [failure, setFailure] = React.useState<string | null>(null)
  /** `opening` counts them, so that each opening begins with an empty form. */
  const [open, setOpen] = React.useState<(Act & { opening: number }) | null>(null)
  const shown = useLastShown(open)
  const opener = React.useRef<HTMLElement | null>(null)

  const load = React.useCallback(
    () =>
      readPage().then(
        (read) => {
          setFailure(null)
          setPage(read)
        },
        (error: unknown) =>
          setFailure(refusalOf(error, 'Не удалось загрузить роли. Проверьте соединение.').text),
      ),
    [],
  )
  React.useEffect(() => {
    void load()
  }, [load])

  const shared = React.useMemo(
    (): SharedNames => (page === null ? new Set() : sharedNames(page)),
    [page],
  )

  function start(act: Act) {
    opener.current = null
    setOpen({ ...act, opening: (shown?.opening ?? 0) + 1 })
  }
  /** The button that opened the panel leaves with its record, so the focus goes to the card. */
  function finish(project: ParticipationProject) {
    opener.current = document.getElementById(addButtonId(project))
    setOpen(null)
  }
  const panel = {
    open: open !== null,
    opener,
    onPage: setPage,
    // A refusal often means that somebody changed the record first.
    onRefused: () => void load(),
    onClose: () => setOpen(null),
  }

  return (
    <>
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
        Роли в проектах
      </h1>
      <div className="mt-1 max-w-3xl space-y-1 text-sm text-muted-foreground">
        <p>
          От роли зависит, кто голосует за бюджет проекта. Инвесторы, авторы и соавторы голосуют,
          исполнитель нет. Ролей может быть несколько, голос у человека всё равно один.
        </p>
        <p>
          Изменения касаются только новых голосований: в уже открытых голосуют те, кто был в списке
          при открытии.
        </p>
      </div>
      {failure !== null && (
        <Alert variant="destructive" className="mt-6 max-w-3xl">
          <AlertDescription>
            <p>{failure}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              Загрузить ещё раз
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {page === null && failure === null && (
        <div role="status" aria-label="Загружаем роли" className="mt-6 grid gap-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      )}
      {page !== null && (
        <div className="mt-6 grid gap-4">
          <Card role="region" aria-label="BBM в целом">
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                BBM в целом
              </CardTitle>
              <CardDescription className="space-y-1">
                <Voters voters={page.whole.voters} minVoters={page.minVoters} />
                <p>
                  За бюджет BBM в целом голосуют все, у кого есть голос хотя бы в одном проекте.
                  Отдельно роль здесь не назначают.
                </p>
              </CardDescription>
            </CardHeader>
          </Card>
          {page.projects.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Проектов пока нет. Добавьте их в справочнике «Проекты», и здесь можно будет назначить
              роли.
            </p>
          )}
          {page.projects.map((project) => (
            <ProjectCard
              key={project.id}
              page={page}
              project={project}
              shared={shared}
              onOpen={start}
            />
          ))}
        </div>
      )}
      {page !== null && shown?.act === 'add' && (
        <AddPanel
          key={shown.opening}
          {...panel}
          project={page.projects.find(({ id }) => id === shown.project.id) ?? shown.project}
          page={page}
          shared={shared}
        />
      )}
      {page !== null && shown?.act === 'end' && (
        <EndPanel
          key={shown.opening}
          {...panel}
          project={shown.project}
          record={shown.record}
          shared={shared}
          day={page.day}
          onDone={() => finish(shown.project)}
        />
      )}
      {shown?.act === 'cancel' && (
        <CancelPanel
          key={shown.opening}
          {...panel}
          project={shown.project}
          record={shown.record}
          shared={shared}
          onDone={() => finish(shown.project)}
        />
      )}
    </>
  )
}

function ProjectCard({
  page,
  project,
  shared,
  onOpen,
}: {
  page: ParticipationPage
  project: ParticipationProject
  shared: SharedNames
  onOpen: (act: Act) => void
}) {
  const { live, past } = splitRecords(project.records, page.day)
  return (
    <Card role="region" aria-label={project.name} className="@container/project">
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="flex flex-wrap items-center gap-2">
          {project.name}
          {project.retired && <Badge variant="outline">Проект в архиве</Badge>}
        </CardTitle>
        <CardDescription className="space-y-1">
          <Voters voters={project.voters} minVoters={page.minVoters} />
        </CardDescription>
        <CardAction>
          <Button
            id={addButtonId(project)}
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Добавить роль: ${project.name}`}
            onClick={() => onOpen({ act: 'add', project })}
          >
            <PlusIcon aria-hidden />
            Добавить
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-3">
        {live.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {past.length === 0
              ? 'Ролей пока нет. Нажмите «Добавить», чтобы назначить первую.'
              : 'Действующих ролей нет. Нажмите «Добавить», чтобы назначить новую.'}
          </p>
        ) : (
          <Records
            label={`Роли: ${project.name}`}
            records={live}
            day={page.day}
            shared={shared}
            onOpen={(act, record) => onOpen({ act, project, record })}
          />
        )}
        {past.length > 0 && (
          <Collapsible>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="group -ml-2.5 w-fit">
                Завершённые и отменённые: {past.length}
                <ChevronDownIcon
                  aria-hidden
                  className="transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-2">
              <Records
                label={`Завершённые и отменённые: ${project.name}`}
                records={past}
                day={page.day}
                shared={shared}
                onOpen={(act, record) => onOpen({ act, project, record })}
              />
            </CollapsibleContent>
          </Collapsible>
        )}
      </CardContent>
    </Card>
  )
}
