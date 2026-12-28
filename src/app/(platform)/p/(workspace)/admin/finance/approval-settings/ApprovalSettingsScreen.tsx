'use client'

import { TriangleAlertIcon } from 'lucide-react'
import React from 'react'
import { useForm, useWatch, type Control, type FieldErrors } from 'react-hook-form'
import { toast } from 'sonner'

import { APPROVAL_SETTINGS, type ApprovalSettingName } from '@/lib/finance/approval/settings'
import {
  approvalSettingsRecordSchema,
  type ApprovalSettingsRecord,
} from '@/lib/finance/approval/settings-contract'
import { createModuleApiClient, createSchemaResponseValidator } from '@/lib/platform/cabinet'
import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/card'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/ui/form'
import { Input } from '@/ui/input'
import { Skeleton } from '@/ui/skeleton'

import {
  entryOf,
  lastChangeText,
  rangeText,
  readEntry,
  shortageText,
  type SettingsEntry,
} from './settings-view'

const client = createModuleApiClient({
  validateResponse: createSchemaResponseValidator(approvalSettingsRecordSchema),
})
const call = (init?: RequestInit) =>
  client.one<ApprovalSettingsRecord>({
    resource: 'настройки согласования',
    path: '/finance/admin/approval-settings',
    init,
  })

type Refusal = { text: string; conflict: boolean }

/** What the client throws carries the words of the server; a lost connection has none for a reader. */
function refusalOf(error: unknown, fallback: string): Refusal {
  const { statusCode, message } = (error ?? {}) as { statusCode?: number; message?: string }
  return {
    text: statusCode !== undefined && message ? message.replace(/ \(EARS-\d+\)/g, '') : fallback,
    conflict: statusCode === 409,
  }
}

const GROUPS: { title: string; about: string; fields: [ApprovalSettingName, string][] }[] = [
  {
    title: 'Срок голосования',
    about: 'Автор выбирает срок, когда открывает голосование.',
    fields: [
      ['votingDays', 'Этот срок форма предлагает автору.'],
      ['minVotingDays', 'Меньше автор выбрать не может.'],
      ['maxVotingDays', 'Больше автор выбрать не может.'],
    ],
  },
  {
    title: 'Возражения и голосующие',
    about: 'Когда статья может пройти и когда голосование может открыться.',
    fields: [
      ['reactionDays', 'Столько есть у того, кто возразил, после ответа автора.'],
      ['minVoters', 'Если людей с правом голоса меньше, голосование не откроется.'],
    ],
  },
]

export function ApprovalSettingsScreen() {
  const [record, setRecord] = React.useState<ApprovalSettingsRecord | null>(null)
  const [failure, setFailure] = React.useState<string | null>(null)

  const load = React.useCallback(
    () =>
      call().then(
        (read) => {
          setFailure(null)
          setRecord(read)
        },
        (error: unknown) =>
          setFailure(
            refusalOf(error, 'Не удалось загрузить настройки. Проверьте соединение.').text,
          ),
      ),
    [],
  )
  React.useEffect(() => {
    void load()
  }, [load])

  return (
    <>
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
        Настройки согласования
      </h1>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        Числа, по которым бюджеты утверждают голосованием. Новые значения получат голосования,
        открытые после сохранения. Уже открытые идут по прежним.
      </p>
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
      {record === null && failure === null && (
        <div role="status" aria-label="Загружаем настройки" className="mt-6 grid gap-4">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      )}
      {record !== null && (
        <SettingsForm key={record.version} record={record} onRecord={setRecord} onReload={load} />
      )}
    </>
  )
}

/** Fields that disagree each carry the sentence, so the whole form is read at once. */
async function resolver(entry: SettingsEntry) {
  const read = readEntry(entry)
  if ('values' in read) return { values: entry, errors: {} }
  const errors: FieldErrors<SettingsEntry> = {}
  for (const [name, message] of Object.entries(read.errors)) {
    errors[name as ApprovalSettingName] = { type: 'refused', message }
  }
  return { values: {}, errors }
}

function SettingsForm({
  record,
  onRecord,
  onReload,
}: {
  record: ApprovalSettingsRecord
  onRecord: (record: ApprovalSettingsRecord) => void
  onReload: () => Promise<void>
}) {
  const [refusal, setRefusal] = React.useState<Refusal | null>(null)
  const form = useForm<SettingsEntry>({ resolver, defaultValues: entryOf(record.values) })
  const { isSubmitting, isSubmitted, isDirty } = form.formState

  async function save(entry: SettingsEntry) {
    const read = readEntry(entry)
    if (!('values' in read)) return
    setRefusal(null)
    try {
      const saved = await call({
        method: 'PUT',
        body: JSON.stringify({ ...read.values, version: record.version }),
      })
      toast.success('Настройки согласования сохранены')
      onRecord(saved)
    } catch (error) {
      setRefusal(refusalOf(error, 'Настройки не сохранены: нет связи с сервером. Повторите.'))
    }
  }

  return (
    <Form {...form}>
      <form
        noValidate
        aria-label="Настройки согласования"
        onSubmit={form.handleSubmit(save)}
        className="mt-6 flex flex-col gap-4"
      >
        <div className="grid gap-4">
          {GROUPS.map(({ title, about, fields }) => (
            <Card key={title}>
              <CardHeader>
                <CardTitle>{title}</CardTitle>
                <CardDescription>{about}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-x-6 gap-y-5 xl:grid-cols-3">
                {fields.map(([name, hint]) => (
                  <SettingField
                    key={name}
                    control={form.control}
                    name={name}
                    hint={hint}
                    disabled={isSubmitting}
                    // One field may settle what is said under another one.
                    onChanged={() => isSubmitted && void form.trigger()}
                  />
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
        <Shortage control={form.control} places={record.places} />
        {refusal !== null && (
          <Alert variant="destructive">
            <AlertDescription>
              <p>{refusal.text}</p>
              {refusal.conflict && (
                <>
                  <p>Введённые числа пока остаются в форме. При загрузке их заменят сохранённые.</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => void onReload()}>
                    Загрузить заново
                  </Button>
                </>
              )}
            </AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" disabled={isSubmitting || !isDirty}>
            {isSubmitting ? 'Сохраняем…' : 'Сохранить'}
          </Button>
          <p className="text-sm text-muted-foreground">{lastChangeText(record)}</p>
        </div>
      </form>
    </Form>
  )
}

function SettingField({
  control,
  name,
  hint,
  disabled,
  onChanged,
}: {
  control: Control<SettingsEntry>
  name: ApprovalSettingName
  hint: string
  disabled: boolean
  onChanged: () => void
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="content-start">
          <FormLabel>{APPROVAL_SETTINGS[name].label}</FormLabel>
          <FormControl>
            <Input
              {...field}
              inputMode="numeric"
              autoComplete="off"
              readOnly={disabled}
              className="max-w-32"
              onChange={(event) => {
                field.onChange(event)
                onChanged()
              }}
            />
          </FormControl>
          <FormMessage />
          <FormDescription>
            {rangeText(name)} {hint}
          </FormDescription>
        </FormItem>
      )}
    />
  )
}

/** Said while the number is typed, before it is saved; it stops nothing (EARS-1047 item 3). */
function Shortage({
  control,
  places,
}: {
  control: Control<SettingsEntry>
  places: ApprovalSettingsRecord['places']
}) {
  const said = shortageText(places, useWatch({ control, name: 'minVoters' }))
  if (said === null) return null
  return (
    <Alert role="status">
      <TriangleAlertIcon aria-hidden />
      <AlertTitle>{said.title}</AlertTitle>
      <AlertDescription>{said.detail}</AlertDescription>
    </Alert>
  )
}
