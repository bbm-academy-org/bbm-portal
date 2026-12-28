'use client'

import { ChevronDownIcon, PlusIcon, TriangleAlertIcon } from 'lucide-react'
import React from 'react'

import { FINANCE_PARTICIPATION_LABELS } from '@/lib/finance/participation/kinds'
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/ui/table'

import { refusalOf } from '../refusal'
import { AddDialog } from './AddDialog'
import { CancelDialog, EndDialog } from './ChangeDialogs'
import { readPage } from './client'
import {
  historyLines,
  periodText,
  splitRecords,
  stateOf,
  votersText,
  votes,
  voteText,
} from './participation-view'

type Open =
  | { act: 'add'; project: ParticipationProject }
  | { act: 'end' | 'cancel'; project: ParticipationProject; record: ParticipationRecord }

export function ParticipationScreen() {
  const [page, setPage] = React.useState<ParticipationPage | null>(null)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [open, setOpen] = React.useState<Open | null>(null)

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

  const dialog = {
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
        <div className="mt-6 grid items-start gap-4 min-[1900px]:grid-cols-2">
          <Card role="region" aria-label="BBM в целом" className="min-[1900px]:col-span-2">
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                BBM в целом
              </CardTitle>
              <CardDescription className="space-y-1">
                <Voters voters={page.whole.voters} minVoters={page.minVoters} />
                <p>
                  За общий лимит и бюджет «Фонда BBM» голосуют все, у кого есть голос хотя бы в
                  одном проекте. Отдельно роль здесь не назначают.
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
            <ProjectCard key={project.id} page={page} project={project} onOpen={setOpen} />
          ))}
        </div>
      )}
      {page !== null && open?.act === 'add' && (
        <AddDialog {...dialog} project={open.project} members={page.members} day={page.day} />
      )}
      {page !== null && open?.act === 'end' && (
        <EndDialog {...dialog} project={open.project} record={open.record} day={page.day} />
      )}
      {open?.act === 'cancel' && (
        <CancelDialog {...dialog} project={open.project} record={open.record} />
      )}
    </>
  )
}

function Voters({ voters, minVoters }: { voters: readonly string[]; minVoters: number }) {
  const { today, shortage } = votersText(voters, minVoters)
  return (
    <>
      <p className="text-foreground">{today}</p>
      {shortage !== null && (
        <p className="flex items-start gap-1.5 text-destructive">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {shortage}
        </p>
      )}
    </>
  )
}

function ProjectCard({
  page,
  project,
  onOpen,
}: {
  page: ParticipationPage
  project: ParticipationProject
  onOpen: (open: Open) => void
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
            Ролей пока нет. Нажмите «Добавить», чтобы назначить первую.
          </p>
        ) : (
          <Records
            label={`Роли: ${project.name}`}
            records={live}
            day={page.day}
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
                onOpen={(act, record) => onOpen({ act, project, record })}
              />
            </CollapsibleContent>
          </Collapsible>
        )}
      </CardContent>
    </Card>
  )
}

/** A table where its card is wide enough; below that each record is a block of its own. */
const CELL = 'block p-0 align-top whitespace-normal @3xl/project:table-cell @3xl/project:p-2'

function Records({
  label,
  records,
  day,
  onOpen,
}: {
  label: string
  records: readonly ParticipationRecord[]
  day: string
  onOpen: (act: 'end' | 'cancel', record: ParticipationRecord) => void
}) {
  return (
    <Table aria-label={label} className="block table-fixed @3xl/project:table">
      <TableHeader className="hidden @3xl/project:table-header-group">
        <TableRow>
          <TableHead className="w-[19%]">Участник</TableHead>
          <TableHead className="w-[16%]">Роль</TableHead>
          <TableHead className="w-[19%]">Период</TableHead>
          <TableHead>Основание и запись</TableHead>
          <TableHead className="w-48">
            <span className="sr-only">Действия</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="block @3xl/project:table-row-group">
        {records.map((record) => {
          const state = stateOf(record, day)
          const { from, to } = periodText(record)
          const role = FINANCE_PARTICIPATION_LABELS[record.kind]
          const whose = `${record.member.name}, ${role.toLowerCase()}`
          return (
            <TableRow
              key={record.id}
              data-state-of-record={state}
              className="grid gap-2 py-3 @3xl/project:table-row"
            >
              <TableCell className={`${CELL} font-medium`}>
                {record.member.name}
                {!record.member.active && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    больше не участник BBM
                  </span>
                )}
              </TableCell>
              <TableCell className={CELL}>
                <Badge variant={votes(record.kind) ? 'secondary' : 'outline'}>{role}</Badge>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {voteText(record, day)}
                </span>
              </TableCell>
              <TableCell className={CELL}>
                <span className="block">{from}</span>
                <span className="block text-muted-foreground">{to}</span>
              </TableCell>
              <TableCell className={`${CELL} break-words`}>
                {record.cancelled !== null && (
                  <span className="mb-1 block">
                    <Badge variant="destructive">Отменена</Badge> Причина: {record.cancelled}
                  </span>
                )}
                <span className="block">{record.basis}</span>
                {historyLines(record).map((line) => (
                  <span key={line} className="block text-xs text-muted-foreground">
                    {line}
                  </span>
                ))}
              </TableCell>
              <TableCell className={CELL}>
                <span className="flex flex-wrap gap-1 @3xl/project:justify-end">
                  {record.cancelled === null && record.endsOn === null && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Завершить роль: ${whose}`}
                      onClick={() => onOpen('end', record)}
                    >
                      Завершить
                    </Button>
                  )}
                  {record.cancelled === null && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Отменить запись: ${whose}`}
                      onClick={() => onOpen('cancel', record)}
                    >
                      Отменить
                    </Button>
                  )}
                </span>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
