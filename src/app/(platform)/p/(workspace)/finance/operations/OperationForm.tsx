'use client'

import { ExternalLinkIcon, PlusIcon } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { useForm, useWatch, type ControllerRenderProps } from 'react-hook-form'

import type { EntryWait } from '@/lib/finance'
import { FIELDS_OF_KIND } from '@/lib/finance/intake/entry-shape'
import { REGISTER_ENTRY_KINDS, type RegisterEntryKind } from '@/lib/finance/register/address'
import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Button } from '@/ui/button'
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
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/ui/input-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Textarea } from '@/ui/textarea'
import { cn } from '@/ui/utils'

import type {
  ItemStatusBody,
  LastOperationBody,
  RecordBody,
  RefusalBody,
  SimilarBody,
} from '../api/operations/operation-contract'
import { SegmentedTabs } from '../SegmentedTabs'

import { defaultDocumentKind, DocumentsField, type FormDocument } from './DocumentsField'
import {
  askedAgain,
  changesOf,
  chargedCurrency,
  controlOf,
  correctionForm,
  currencySign,
  emptyForm,
  entryBody,
  filledWords,
  heldBy,
  NO_SUM,
  fillFrom,
  productAsked,
  rateOf,
  readForm,
  readSum,
  saidIn,
  settle,
  shownUnit,
  stillFilled,
  sumWords,
  SUM_CONTROLS,
  typeInto,
  understood,
  unfill,
  unitOf,
  type CorrectionView,
  type EntryControl,
  type EntryForm,
  type EntryOptions,
  type FilledControl,
  type SumControl,
  type TypedSum,
} from './entry-form-model'
import { actOn, enter, lastWith, upload } from './operations-client'
import { KIND_LABELS, similarView, spokenDate } from './operations-view'
import { OptionPicker, type PickerGroup } from './OptionPicker'
import { PanelFrame } from './PanelFrame'
import { RefusalText, type RefusalLinks } from './RefusalText'

const ENTRY_LABELS: Record<RegisterEntryKind, string> = {
  expense: 'Расход',
  income: 'Доход',
  transfer: 'Перевод',
  conversion: 'Обмен',
  contribution: 'Взнос',
}
const KIND_OPTIONS = REGISTER_ENTRY_KINDS.map((value) => ({ value, label: ENTRY_LABELS[value] }))
type TextControl = Exclude<keyof EntryForm, SumControl>
const LABEL = 'text-13 font-medium'
const HINT = 'text-12 text-pretty text-ink-3'
const FIELD = 'h-9 rounded-md px-2.5 text-13 md:text-13 max-md:h-11'

export type EnteredOperation = {
  operationId: number | null
  itemId: number
  waitsFor: EntryWait[]
  /** The key had been used: nothing was recorded this time. */
  repeated: boolean
  /** «и ввести ещё»: the form stays, empty. */
  another: boolean
}

type Props = {
  wide: boolean
  options: EntryOptions
  links: RefusalLinks
  onDirty: (dirty: boolean) => void
  onClose: () => void
} & (
  | {
      kind: RegisterEntryKind
      correction?: undefined
      /** The reader posts as well, so one act files, approves and posts (EARS-924). */
      posts: boolean
      onKind: (kind: RegisterEntryKind) => void
      onEntered: (entered: EnteredOperation) => void
    }
  | {
      correction: CorrectionView
      /** `stale`: an earlier send had done it, and what was changed after it is not in. */
      onCorrected: (replacementId: number, stale: boolean) => void
    }
)

/** The day before, as the date field writes it. */
const dayBefore = (iso: string) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/**
 * The form of «Новая операция» and of «Исправить» (spec 736 §B/§C, issue #389), as picked
 * in `design-source/finance/operations/picked-entry.png`. It passes what is typed to the
 * finance module and shows its refusal at the field it names; what was entered stays.
 */
export function OperationForm(props: Props) {
  const { wide, options, links, onDirty, onClose, correction } = props
  const kind = props.correction !== undefined ? props.correction.kind : props.kind
  const posts = props.correction !== undefined || props.posts
  const form = useForm<EntryForm>({
    defaultValues:
      correction === undefined ? emptyForm(options.today) : correctionForm(correction, options),
  })
  const typed = useWatch({ control: form.control }) as EntryForm
  const [documents, setDocuments] = useState<FormDocument[]>([])
  const [documentsFault, setDocumentsFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** `unknown`: whether the act was done could not be read, whatever the words say. */
  const [refusal, setRefusal] = useState<{ said: RefusalBody; unknown: boolean } | null>(null)
  /** The operations that look the same, and whether «и ввести ещё» was asked for (EARS-932). */
  const [similar, setSimilar] = useState<{ rows: SimilarBody[]; another: boolean } | null>(null)
  /** The key has done its work, and the record is not what the form holds. */
  const [recorded, setRecorded] = useState<(RecordedBefore & { another: boolean }) | null>(null)
  /** «Исправить» as it was sent each time no answer came. */
  const [lostBodies, setLostBodies] = useState<string[]>([])
  // One key for one opened form: a second click or a lost answer records nothing new (EARS-927).
  const [entryKey, setEntryKey] = useState(() => crypto.randomUUID())
  const [shown, setShown] = useState({ fee: typed.fee.text !== '', note: false })
  const [filled, setFilled] = useState<{
    from: string
    by: Partial<Record<FilledControl, string>>
  } | null>(null)
  /** The payee whose last operation is asked for; another payee or kind withdraws it. */
  const [question, setQuestion] = useState<{ counterpartyId: number } | null>(null)
  const [currencyChosen, setCurrencyChosen] = useState(correction !== undefined)
  const body = useRef<HTMLFormElement>(null)
  const ids = useId()
  const askId = (name: string) => `${ids}-${name}-asks`
  const [atFault, setAtFault] = useState<{ control: EntryControl | null } | null>(null)

  const dirty = form.formState.isDirty || documents.length > 0
  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false)
  }, [dirty, onDirty])
  useEffect(() => {
    let held = heldBy(form.getValues())
    return form.subscribe({
      formState: { values: true },
      callback: ({ name }) => {
        // A sum written back as it was understood is no change of the person's.
        const now = heldBy(form.getValues())
        if (now === held) return
        held = now
        if (name !== undefined) form.clearErrors(name as keyof EntryForm)
        setSimilar(null)
        setRefusal(null)
        setRecorded(null)
      },
    })
  }, [form])
  // On a phone the focus would open the keyboard over the form before it is read.
  const first = kind === 'transfer' || kind === 'conversion' ? 'account' : 'amount'
  const opensFocused = useRef(wide && correction === undefined)
  useEffect(() => {
    // Pressed before the page came alive, a list has the focus already and would lose it.
    const begun =
      body.current?.contains(document.activeElement) ||
      body.current?.querySelector('[aria-expanded="true"]') != null
    // Not `form.setFocus`: it waits for a timer, and a list may open meanwhile.
    if (opensFocused.current && !begun) {
      const place = body.current?.querySelector<HTMLElement>(`[data-control="${first}"]`)
      place?.querySelector<HTMLElement>('input, button')?.focus()
    }
    opensFocused.current = false
  }, [first])

  const has = (field: (typeof FIELDS_OF_KIND)[RegisterEntryKind][number]) =>
    FIELDS_OF_KIND[kind].includes(field)
  const account = options.accounts.find(({ id }) => String(id) === typed.account)
  const counter = options.accounts.find(({ id }) => String(id) === typed.counterAccount)
  const charged = chargedCurrency(typed, options, correction?.values ?? null)
  const unit = (control: SumControl) =>
    unitOf(kind, control, form.getValues(), options, correction ?? null)
  const foreign = kind === 'expense' && charged !== null && charged !== typed.currency
  const purpose = options.purposes.find(({ id }) => String(id) === typed.purpose)
  const comesIn = kind === 'income' || kind === 'contribution'
  const twoAccounts = kind === 'transfer' || kind === 'conversion'

  // ── acts ───────────────────────────────────────────────────────────────────

  const set = (name: TextControl, value: string) =>
    form.setValue(name, value, { shouldDirty: true })

  const setSum = (name: SumControl, value: TypedSum) =>
    form.setValue(name, value, { shouldDirty: true })
  /** After anything that may change what currency a sum is asked in (EARS-932). */
  const settleSums = (of: RegisterEntryKind = kind) => {
    const moved = settle(of, form.getValues(), options, correction ?? null)
    for (const control of SUM_CONTROLS) {
      const sum = moved[control]
      if (sum === undefined) continue
      setSum(control, sum)
      form.clearErrors(control)
    }
  }
  /** The sum as it was understood, or why it cannot be (EARS-931). */
  const writeBack = (name: SumControl) => {
    const sum = form.getValues(name)
    if (sum.text === '') return
    const { text, fault } = understood(sum, options)
    if (fault !== null) form.setError(name, { message: fault })
    else if (text !== sum.text) setSum(name, { ...sum, text })
  }
  /** Chosen by hand in the sum's own list; the other sums keep to their rule. */
  const sayIn = (name: SumControl, code: string) => {
    setSum(name, saidIn(form.getValues(name), code))
    settleSums()
    writeBack(name)
  }
  const chooseAccount = (value: string) => {
    set('account', value)
    const next = options.accounts.find(({ id }) => String(id) === value)
    const { text, held } = form.getValues('amount')
    const untouched = !currencyChosen && text === '' && held === null
    if (kind === 'expense' && untouched && next) set('currency', next.currency)
    settleSums()
  }
  const chooseProject = (value: string) => {
    set('project', value)
    const product = options.products.find(({ id }) => String(id) === form.getValues('product'))
    if (product !== undefined && String(product.projectId) !== value) set('product', '')
  }
  const chooseParty = (value: string) => {
    set('party', value)
    if (correction !== undefined) return
    const back = unfill(form.getValues(), filled?.by ?? {})
    for (const name of Object.keys(back)) set(name as FilledControl, '')
    setFilled(null)
    settleSums()
    setQuestion(value.startsWith('c:') ? { counterpartyId: Number(value.slice(2)) } : null)
  }
  const askLast = useEffectEvent((counterpartyId: number) => lastWith(kind, counterpartyId))
  const fill = useEffectEvent((last: NonNullable<LastOperationBody>) => {
    const by = fillFrom(kind, form.getValues(), last, options)
    if (by.purpose !== undefined) set('purpose', by.purpose)
    if (by.project !== undefined) chooseProject(by.project)
    if (by.account !== undefined) chooseAccount(by.account)
    if (by.product !== undefined) set('product', by.product)
    if (filledWords(by) !== null) setFilled({ from: spokenDate(last.occurredOn), by })
  })
  useEffect(() => {
    if (question === null) return
    let late = false
    void askLast(question.counterpartyId).then((answer) => {
      if (!late && answer.ok && answer.body !== null) fill(answer.body)
    })
    return () => {
      late = true
    }
  }, [question])

  // While the answer is awaited the fields are off and cannot take the focus.
  useEffect(() => {
    if (busy || atFault === null) return
    const place = body.current?.querySelector<HTMLElement>(`[data-control="${atFault.control}"]`)
    place?.scrollIntoView?.({ block: 'nearest' })
    place?.querySelector<HTMLElement>('input, button, textarea')?.focus({ preventScroll: true })
  }, [atFault, busy])

  /** The refusal stands at the field it names; where the form has no such field, by the acts. */
  const refuse = (said: RefusalBody, unknown = false) => {
    const control = controlOf(kind, said.field)
    if (control === 'documents') setDocumentsFault(links.words(said.message))
    else if (control !== null && isShown(control)) {
      form.setError(control, { message: links.words(said.message) })
      setAtFault({ control })
    } else setRefusal({ said, unknown })
  }
  const isShown = (control: string) =>
    body.current?.querySelector(`[data-control="${control}"]`) != null

  async function send({ another = false, confirmSimilar = false, key = entryKey } = {}) {
    if (busy) return
    for (const control of SUM_CONTROLS) writeBack(control)
    form.clearErrors()
    setAtFault(null)
    setRefusal(null)
    setRecorded(null)
    setDocumentsFault(null)
    const read = readForm(kind, form.getValues(), options, correction ?? null)
    for (const { control, message } of read.faults) {
      // A sum that left its field asks by itself, for as long as it is held.
      const asks = SUM_CONTROLS.some((sum) => sum === control && asked(sum) !== null)
      if (control !== null && control !== 'documents' && !asks) {
        form.setError(control, { message: links.words(message) })
      }
    }
    if (read.faults.length > 0) {
      setAtFault({ control: read.faults[0]!.control })
      return
    }
    setBusy(true)
    try {
      if (correction !== undefined) {
        const act = {
          act: 'correct' as const,
          reason: form.getValues('reason'),
          ...changesOf(correction, read),
        }
        const sent = JSON.stringify(act)
        const answer = await actOn(correction.operationId, act, lostBodies.length > 0)
        if (!answer.ok) {
          if (answer.lost) setLostBodies([...lostBodies, sent])
          refuse(answer.refusal, answer.unknown)
        } else if ('onCorrected' in props) {
          // Which of the sends was done is not known: one that differs may have been it, and
          // a colleague's correction of the same time is not the one sent at all.
          const { operationId, before, byOther = false } = answer.body
          const differs = byOther || lostBodies.some((one) => one !== sent)
          props.onCorrected(operationId, before && differs)
        }
        return
      }
      const stored: number[] = []
      for (const document of documents) {
        if (document.id === null) {
          const answer = await upload(document.file, document.kind)
          if (!answer.ok) {
            setDocumentsFault(`«${document.file.name}»: ${links.words(answer.refusal.message)}`)
            return
          }
          const { id } = answer.body
          setDocuments((all) => all.map((one) => (one.key === document.key ? { ...one, id } : one)))
          stored.push(id)
        } else stored.push(document.id)
      }
      const answer = await enter(
        entryBody(kind, read, {
          entryKey: key,
          documentIds: stored,
          confirmSimilar,
          note: form.getValues('note'),
        }),
      )
      if (!answer.ok) return refuse(answer.refusal, answer.lost)
      if (answer.body.status === 'similar') {
        setSimilar({ rows: answer.body.similar, another })
        return
      }
      const { itemStatus, repeated, changed } = answer.body
      const closed = CLOSED_WORDS[itemStatus] ?? null
      if (repeated && (changed || closed !== null)) {
        const { operationId, record } = answer.body
        const facts = recordWords(record, kind, options)
        setRecorded({ operationId, facts, closed, another })
        return
      }
      setSimilar(null)
      if (another) {
        form.reset(emptyForm(options.today))
        setDocuments([])
        setFilled(null)
        setQuestion(null)
        setShown({ fee: false, note: false })
        setCurrencyChosen(false)
        setEntryKey(crypto.randomUUID())
        setTimeout(() => form.setFocus(first))
      }
      if ('onEntered' in props) props.onEntered({ ...answer.body, another })
    } finally {
      setBusy(false)
    }
  }

  // ── fields ─────────────────────────────────────────────────────────────────

  const field = <Name extends keyof EntryForm>(
    name: Name,
    label: string,
    control: (field: ControllerRenderProps<EntryForm, Name>) => React.ReactNode,
    {
      hint,
      action,
      span = true,
      asks = null,
    }: {
      hint?: React.ReactNode
      action?: React.ReactNode
      span?: boolean
      /** The question of an empty sum: it stands while the form holds one, and no longer. */
      asks?: string | null
    } = {},
  ) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field: one, fieldState }) => (
        <FormItem
          data-control={name}
          className={cn('min-w-0 content-start gap-1.5', span && 'col-span-2')}
        >
          <div className="flex min-h-5 items-center gap-2">
            <FormLabel className={cn(LABEL, 'min-w-0 flex-1', asks !== null && 'text-neg')}>
              {label}
            </FormLabel>
            {action}
          </div>
          {control(one)}
          {/* A fault takes the place of the hint: one text under a field. */}
          {hint != null && asks === null && !fieldState.error && (
            <FormDescription className={HINT}>{hint}</FormDescription>
          )}
          <FormMessage
            className="text-12 text-pretty"
            aria-live="polite"
            {...(asks !== null && { id: askId(name) })}
          >
            {asks}
          </FormMessage>
        </FormItem>
      )}
    />
  )

  /** The question of a sum that had to leave its field; null where none did. */
  const asked = (control: SumControl) =>
    askedAgain(kind, control, typed, options, correction ?? null)
  /** Nothing where nothing on the form says a currency yet. */
  const signOf = (control: SumControl) => {
    const code = shownUnit(
      typed[control],
      unitOf(kind, control, typed, options, correction ?? null),
    )
    return code === null ? null : currencySign(code)
  }

  const sumField = (
    name: 'amount' | 'paid' | 'fee',
    label: string,
    sign: React.ReactNode,
    {
      big = false,
      ...rest
    }: {
      big?: boolean
      hint?: React.ReactNode
      span?: boolean
      action?: React.ReactNode
    } = {},
  ) =>
    field(
      name,
      label,
      (one) => (
        <InputGroup className={cn('rounded-md', big ? 'h-12' : 'h-9 max-md:h-11')}>
          <FormControl>
            <InputGroupInput
              ref={one.ref}
              name={one.name}
              value={typed[name].text}
              {...(asked(name) !== null && {
                'aria-invalid': true,
                'aria-describedby': askId(name),
              })}
              onChange={(event) =>
                setSum(name, typeInto(form.getValues(name), event.target.value, unit(name)))
              }
              onBlur={() => {
                one.onBlur()
                writeBack(name)
              }}
              inputMode="decimal"
              autoComplete="off"
              // Beside a question a pale zero would pass for an answer.
              placeholder={asked(name) === null ? '0' : undefined}
              disabled={busy}
              className={cn(
                'tabular-nums',
                big ? 'text-20 font-semibold md:text-20' : 'text-13 md:text-13',
              )}
            />
          </FormControl>
          <InputGroupAddon align="inline-end" className="text-14 font-normal text-ink-3">
            {sign}
          </InputGroupAddon>
        </InputGroup>
      ),
      { ...rest, asks: asked(name) },
    )

  const picker = (
    name: TextControl,
    label: string,
    groups: PickerGroup[],
    {
      onChange = (value: string) => set(name, value),
      shown: says,
      create,
      ...rest
    }: {
      onChange?: (value: string) => void
      shown?: string | null
      create?: (typed: string) => string
      hint?: React.ReactNode
      span?: boolean
    } = {},
  ) =>
    field(
      name,
      label,
      (one) => (
        <FormControl>
          <OptionPicker
            ref={one.ref}
            value={one.value}
            shown={
              says ??
              groups.flatMap((group) => group.options).find(({ value }) => value === one.value)
                ?.label ??
              null
            }
            groups={groups}
            placeholder="Выберите"
            search={create === undefined ? 'Найти' : 'Найти или вписать имя'}
            create={create}
            disabled={busy}
            onChange={onChange}
          />
        </FormControl>
      ),
      rest,
    )

  /** An archived record is offered only where the operation already names it (EARS-945). */
  const usable = <T extends { id: number; name: string; archived: boolean }>(
    list: readonly T[],
    recorded: number | null | undefined,
    note?: (one: T) => string | null,
  ): PickerGroup[] => [
    {
      options: list
        .filter(({ id, archived }) => !archived || id === recorded)
        .map((one) => ({
          value: String(one.id),
          label: one.archived ? `${one.name} (в архиве)` : one.name,
          note: note?.(one),
        })),
    },
  ]
  const accounts = (recorded: number | null | undefined) =>
    usable(options.accounts, recorded, ({ currency }) => currency)
  const balance = (one: typeof account) =>
    one === undefined ? undefined : `на счёте ${one.balance}`

  const partyLabel = kind === 'income' ? 'От кого' : kind === 'contribution' ? 'Кто внёс' : 'Кому'
  const filledNow = filledWords(stillFilled(typed, filled?.by ?? {}))
  const isNewParty = typed.party.startsWith('new:')
  const counterparties: PickerGroup = {
    ...(kind === 'contribution' && { title: 'Контрагенты' }),
    options: options.counterparties.map(({ id, name }) => ({ value: `c:${id}`, label: name })),
  }
  const members: PickerGroup = {
    title: 'Участники',
    options: options.members.map(({ id, name }) => ({ value: `m:${id}`, label: name })),
  }
  const party =
    has('counterpartyId') &&
    picker(
      'party',
      partyLabel,
      kind === 'contribution' ? [members, counterparties] : [counterparties],
      {
        ...(isNewParty && { shown: typed.party.slice(4) }),
        create: (name) => `new:${name}`,
        onChange: chooseParty,
        hint: isNewParty
          ? 'Новое имя: появится в справочнике контрагентов.'
          : filled !== null && filledNow !== null
            ? `Подставлено из операции от ${filled.from}: ${filledNow}.`
            : undefined,
      },
    )

  const sums =
    kind === 'conversion' ? (
      <>
        {sumField('amount', 'Списано', signOf('amount'), {
          big: true,
          span: false,
        })}
        {sumField('paid', 'Зачислено', signOf('paid'), {
          big: true,
          span: false,
        })}
        <ExchangeNote typed={typed} from={account} to={counter} options={options} />
      </>
    ) : (
      sumField(
        'amount',
        foreign ? 'Сумма по документу' : 'Сумма',
        kind === 'expense' ? (
          <Select
            value={typed.currency}
            disabled={busy}
            onValueChange={(value) => {
              // The kit calls this by itself, with '', when the list and the value change at once:
              // only another currency of the list is a person's choice.
              if (value === typed.currency) return
              if (!options.currencies.some(({ code }) => code === value)) return
              setCurrencyChosen(true)
              set('currency', value)
              sayIn('amount', value)
            }}
          >
            <SelectTrigger
              aria-label="Валюта документа"
              className="-mr-1 h-8 border-0 px-1.5 text-14 text-ink-2"
            >
              <SelectValue>{signOf('amount')}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {options.currencies
                .filter(
                  ({ code, archived }) =>
                    !archived || code === correction?.values.currency || code === typed.currency,
                )
                .map(({ code }) => (
                  <SelectItem key={code} value={code}>
                    {code === currencySign(code) ? code : `${code}, ${currencySign(code)}`}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        ) : (
          signOf('amount')
        ),
        { big: true },
      )
    )

  const accountFields = twoAccounts ? (
    <>
      {picker('account', 'Откуда', accounts(correction?.values.accountId), {
        onChange: chooseAccount,
        hint: balance(account),
        span: false,
      })}
      {picker('counterAccount', 'Куда', accounts(correction?.values.counterAccountId), {
        onChange: (value) => {
          set('counterAccount', value)
          settleSums()
        },
        hint: balance(counter),
        span: false,
      })}
    </>
  ) : correction?.personalFunds ? null : (
    picker('account', 'Счёт', accounts(correction?.values.accountId), {
      onChange: chooseAccount,
      hint: balance(account),
      span: !has('projectId'),
    })
  )

  const feeCurrencies = [account?.currency, counter?.currency].filter(
    (code): code is string => code !== undefined,
  )
  const feeUnit = shownUnit(typed.fee, unitOf(kind, 'fee', typed, options, correction ?? null))
  const fee =
    has('feeAmount') &&
    shown.fee &&
    sumField(
      'fee',
      comesIn ? 'Комиссия' : 'Комиссия банка',
      kind === 'conversion' && new Set(feeCurrencies).size === 2 ? (
        <Select
          value={feeUnit ?? ''}
          disabled={busy}
          onValueChange={(value) => {
            if (!feeCurrencies.includes(value) || value === feeUnit) return
            set('feeCurrency', value)
            sayIn('fee', value)
          }}
        >
          <SelectTrigger
            aria-label="Валюта комиссии"
            className="-mr-1 h-7 border-0 px-1.5 text-14 text-ink-2"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {feeCurrencies.map((code) => (
              <SelectItem key={code} value={code}>
                {currencySign(code)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        signOf('fee')
      ),
      {
        span: false,
        hint: comesIn
          ? 'удержана из суммы: на счёт придёт меньше'
          : 'спишется со счёта сверх суммы',
        // An empty fee would read as «no fee»: while it asks, that has to be said (EARS-932).
        action: asked('fee') !== null && (
          <Button
            variant="link"
            className="h-auto p-0 text-12 font-normal text-brand"
            aria-label="Убрать комиссию"
            disabled={busy}
            onClick={() => {
              setSum('fee', NO_SUM)
              form.clearErrors('fee')
              setShown({ ...shown, fee: false })
              // The field goes with its button: the way to have it again takes the focus.
              setTimeout(() =>
                body.current?.querySelector<HTMLElement>('[data-more="fee"]')?.focus(),
              )
            }}
          >
            убрать
          </Button>
        ),
      },
    )

  const more = [
    ...(has('feeAmount') && !shown.fee ? [['fee', 'Комиссия'] as const] : []),
    ...(correction === undefined && !shown.note ? [['note', 'Комментарий'] as const] : []),
  ]
  const willPost = posts && (correction !== undefined || documents.length > 0)

  return (
    <PanelFrame
      wide={wide}
      busy={busy}
      label={correction === undefined ? 'Новая операция' : 'Исправление операции'}
      title={
        correction === undefined
          ? 'Новая операция'
          : `Исправить операцию № ${correction.operationId}`
      }
      lead={correction?.lead}
      onClose={onClose}
      foot={
        <div className="flex flex-col gap-3">
          {refusal !== null && (
            <Alert variant="destructive" role="alert">
              <AlertTitle className="text-13">
                {correction === undefined
                  ? refusal.unknown
                    ? 'Записана ли операция, пока не видно'
                    : 'Операция не записана'
                  : refusal.unknown
                    ? 'Исправлена ли операция, пока не видно'
                    : 'Операция не исправлена'}
              </AlertTitle>
              <AlertDescription className="text-13">
                <RefusalText refusal={refusal.said} links={links} />
              </AlertDescription>
            </Alert>
          )}
          {recorded !== null && (
            <RecordedAlready
              {...recorded}
              posts={posts}
              busy={busy}
              links={links}
              onAnew={() => {
                const key = crypto.randomUUID()
                setEntryKey(key)
                void send({ another: recorded.another, key })
              }}
            />
          )}
          {similar !== null && (
            <SimilarQuestion
              similar={similar.rows}
              options={options}
              verb={willPost ? 'провести' : 'сохранить'}
              busy={busy}
              onConfirm={() => void send({ confirmSimilar: true, another: similar.another })}
              onBack={() => setSimilar(null)}
            />
          )}
          {similar === null && recorded === null && (
            <div className="flex flex-wrap items-center gap-2">
              <Button className="max-md:h-11" disabled={busy} onClick={() => void send()}>
                {correction !== undefined
                  ? busy
                    ? 'Исправляем…'
                    : 'Исправить'
                  : busy
                    ? 'Записываем…'
                    : willPost
                      ? 'Провести'
                      : 'Сохранить'}
              </Button>
              {correction === undefined ? (
                <Button
                  variant="outline"
                  className="max-md:h-11"
                  disabled={busy}
                  onClick={() => void send({ another: true })}
                >
                  {willPost ? 'Провести и ввести ещё' : 'Сохранить и ввести ещё'}
                </Button>
              ) : (
                <Button variant="ghost" className="max-md:h-11" disabled={busy} onClick={onClose}>
                  Отмена
                </Button>
              )}
              <span className="ml-auto text-12 text-ink-3 max-md:hidden">Ctrl+Enter</span>
            </div>
          )}
        </div>
      }
    >
      <Form {...form}>
        <form
          ref={body}
          noValidate
          aria-label={correction === undefined ? KIND_LABELS[kind] : 'Исправление'}
          className="flex flex-col gap-4"
          onSubmit={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              if (similar === null && recorded === null) void send()
            }
          }}
        >
          {'onKind' in props && (
            <div className="flex flex-col gap-2">
              <div className="[&_[role=tab]]:flex-1 [&_[role=tablist]]:w-full max-md:[&_[role=tab]]:min-h-10 max-md:[&_[role=tab]]:px-1">
                <SegmentedTabs
                  label="Вид операции"
                  value={kind}
                  options={KIND_OPTIONS}
                  onChange={(next) => {
                    setQuestion(null)
                    form.clearErrors()
                    // An expense has its document's currency beside the sum: the one typed in.
                    const { amount } = form.getValues()
                    const typedIn = amount.text === '' ? amount.held?.unit : amount.unit
                    if (next === 'expense' && typedIn) set('currency', typedIn)
                    setSimilar(null)
                    setRefusal(null)
                    setRecorded(null)
                    settleSums(next)
                    props.onKind(next)
                  }}
                />
              </div>
              <p className={HINT}>{KIND_NOTES[kind] ?? REQUESTS_NOTE}</p>
            </div>
          )}
          {correction !== undefined && correction.fixed.length > 0 && (
            <dl className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-md bg-raised px-3 py-2.5 text-13">
              {correction.fixed.map(({ label, value }) => (
                <div key={label} className="contents">
                  <dt className="text-ink-3">{label}</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4">
            {twoAccounts && accountFields}
            {sums}
            {party}
            {has('purposeId') &&
              picker(
                'purpose',
                'Назначение',
                usable(options.purposes, correction?.values.purposeId, ({ article }) => article),
                {
                  hint:
                    purpose === undefined
                      ? undefined
                      : `Статья: ${purpose.article ?? 'без статьи'}`,
                },
              )}
            {has('projectId') &&
              picker('project', 'Проект', usable(options.projects, correction?.values.projectId), {
                onChange: chooseProject,
                span: correction?.personalFunds === true,
              })}
            {!twoAccounts && accountFields}
            {foreign &&
              sumField('paid', 'Списано со счёта', signOf('paid'), {
                hint: `Счёт в другой валюте: впишите, сколько ${currencySign(charged)} ушло на самом деле. Если и документ в ${currencySign(charged)}, смените валюту рядом с суммой.`,
              })}
            {has('productId') &&
              productAsked(typed, options) &&
              picker(
                'product',
                'Продукт',
                [
                  { options: [{ value: '', label: 'без продукта' }] },
                  ...usable(
                    options.products.filter(({ projectId }) => String(projectId) === typed.project),
                    correction?.values.productId,
                  ),
                ],
                {
                  shown: typed.product === '' ? 'без продукта' : undefined,
                },
              )}
            {field(
              'date',
              'Дата денег',
              (one) => (
                <FormControl>
                  <Input {...one} type="date" disabled={busy} className={FIELD} />
                </FormControl>
              ),
              {
                span: false,
                action: correction === undefined && (
                  <DayButton
                    today={options.today}
                    value={typed.date}
                    onPick={(day) => set('date', day)}
                  />
                ),
              },
            )}
            {fee}
            {more.length > 0 && (
              <div
                className={cn(
                  'flex flex-wrap items-center gap-x-1',
                  shown.fee && has('feeAmount') ? 'col-span-2' : 'min-h-9 pt-6.5',
                )}
              >
                {more.map(([name, label]) => (
                  <Button
                    key={name}
                    data-more={name}
                    variant="ghost"
                    size="sm"
                    className="px-1.5 text-13 text-ink-2 max-md:h-11"
                    disabled={busy}
                    onClick={() => {
                      setShown({ ...shown, [name]: true })
                      setTimeout(() => form.setFocus(name))
                    }}
                  >
                    <PlusIcon aria-hidden />
                    {label}
                  </Button>
                ))}
              </div>
            )}
            {correction === undefined &&
              shown.note &&
              field(
                'note',
                'Комментарий',
                (one) => (
                  <FormControl>
                    <Textarea
                      {...one}
                      rows={2}
                      disabled={busy}
                      className="min-h-16 rounded-md px-2.5 text-13 md:text-13"
                    />
                  </FormControl>
                ),
                { hint: 'Увидят автор и финансовые роли.' },
              )}
          </div>

          {correction === undefined ? (
            <DocumentsField
              documents={documents}
              defaultKind={defaultDocumentKind(kind)}
              hint={documentsHint(posts, documents.length > 0)}
              error={documentsFault}
              disabled={busy}
              onChange={(next) => {
                setDocumentsFault(null)
                setSimilar(null)
                setRecorded(null)
                setDocuments(next)
              }}
              onRefused={(message) => setDocumentsFault(links.words(message))}
            />
          ) : (
            <div className="border-t border-line pt-4">
              {field(
                'reason',
                'Причина исправления',
                (one) => (
                  <FormControl>
                    <Textarea
                      {...one}
                      rows={2}
                      disabled={busy}
                      placeholder="Например: лишний ноль в сумме"
                      className="min-h-16 rounded-md px-2.5 text-13 md:text-13"
                    />
                  </FormControl>
                ),
                {
                  hint: 'В реестре останутся три связанные строки: прежняя, её сторно и новая. В итоги войдёт только новая.',
                },
              )}
            </div>
          )}
        </form>
      </Form>
    </PanelFrame>
  )
}

type RecordedBefore = {
  operationId: number | null
  /** «10 июня 2026, 100 ₽». */
  facts: string
  /** What became of the record, where it is closed: «отклонили». */
  closed: string | null
}

const CLOSED_WORDS: Partial<Record<ItemStatusBody, string>> = {
  refused: 'с тех пор её отклонили',
  cancelled: 'с тех пор её отозвали',
  reversed: 'с тех пор её операцию сторнировали',
}

/** The date and the sum of a record, to compare the form with. */
function recordWords(
  { occurredOn, amount, currency, paidAmount, paidCurrency }: RecordBody,
  kind: RegisterEntryKind,
  options: EntryOptions,
): string {
  const sum = (minor: string, code: string) => sumWords(BigInt(minor), code, options)
  const paid = paidAmount === null || paidCurrency === null ? null : sum(paidAmount, paidCurrency)
  const sums = [sum(amount, currency)]
  if (paid !== null) sums.push(kind === 'conversion' ? `→ ${paid}` : `(списано ${paid})`)
  return [...(occurredOn === null ? [] : [spokenDate(occurredOn)]), sums.join(' ')].join(', ')
}

/**
 * An earlier send of this form was recorded, and the record is not what the form holds
 * (EARS-927). Sending again records nothing, so the way on is the only act offered. Who
 * made the difference is not known: a colleague may have changed the record since.
 */
function RecordedAlready({
  operationId,
  facts,
  closed,
  posts,
  busy,
  links,
  onAnew,
}: RecordedBefore & { posts: boolean; busy: boolean; links: RefusalLinks; onAnew: () => void }) {
  const { onCorrect, onOpen, onWaiting } = links
  const [title, text, label, act] =
    closed !== null
      ? [
          'Запись уже закрыта',
          `Прошлая отправка была записана (${facts}), но ${closed}. Если операция всё же нужна, ` +
            'введите её заново: уйдёт то, что сейчас в форме.',
          'Ввести заново',
          onAnew,
        ]
      : operationId === null
        ? [
            'Запись уже есть, но отличается от формы',
            `Записано: ${facts}; запись ждёт проведения, и изменить её нельзя. Если верно то, что ` +
              `в форме, ${posts ? 'отклоните запись' : 'попросите согласующего отклонить запись'} ` +
              'в «Ждут проведения», а потом введите операцию через «Новая операция».',
            'Открыть «Ждут проведения»',
            onWaiting,
          ]
        : [
            'Операция уже записана, но отличается от формы',
            `Проведена операция № ${operationId}: ${facts}. Если верно то, что в форме, ` +
              (onCorrect === null
                ? 'попросите согласующего исправить операцию.'
                : 'откройте исправление и внесите это туда.'),
            `${onCorrect === null ? 'Открыть' : 'Исправить'} операцию № ${operationId}`,
            () => (onCorrect ?? onOpen)(operationId),
          ]
  return (
    <Alert role="alert" className="border-warn/40 bg-warn-bg">
      <AlertTitle className="text-13">{title}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3 text-13 text-ink-1">
        <p className="mb-0!">{text}</p>
        <Button className="max-md:h-11" disabled={busy} onClick={act}>
          {label}
        </Button>
      </AlertDescription>
    </Alert>
  )
}

/** The two payments that are not entered here, and where they are (EARS-959). */
const REQUESTS_NOTE = (
  <>
    Расход, который сотрудник оплатил сам, и оплата заявки — на{' '}
    <Button asChild variant="link" className="h-auto p-0 text-12 font-normal text-brand">
      <Link href="/p/finance/requests">странице заявок</Link>
    </Button>
    .
  </>
)
const KIND_NOTES: Partial<Record<RegisterEntryKind, string>> = {
  income: 'Статьи у доходов появятся позже: пока доход записывается без статьи.',
  transfer: 'Между счетами компании в одной валюте. Расходом считается только комиссия.',
  conversion: 'Между счетами компании в разных валютах. Впишите обе суммы, как они прошли.',
  contribution: 'Взнос увеличит остаток на счёте, но в доходы не попадёт.',
}

function documentsHint(posts: boolean, attached: boolean): string {
  if (!attached) {
    return 'Без документа операция сохранится, но в реестр не попадёт: она будет ждать его в «Ждут проведения».'
  }
  return posts
    ? 'Файл сохранится вместе с операцией.'
    : 'Операция сохранится и будет ждать, пока её проведёт согласующий.'
}

/** «вчера» while the date is today's, and the way back. */
function DayButton({
  today,
  value,
  onPick,
}: {
  today: string
  value: string
  onPick: (day: string) => void
}) {
  const yesterday = dayBefore(today)
  const [day, label] = value === yesterday ? [today, 'сегодня'] : [yesterday, 'вчера']
  return (
    <Button
      variant="link"
      className="h-auto p-0 text-12 font-normal text-brand"
      onClick={() => onPick(day)}
    >
      {label}
    </Button>
  )
}

function ExchangeNote({
  typed,
  from,
  to,
  options,
}: {
  typed: EntryForm
  from: EntryOptions['accounts'][number] | undefined
  to: EntryOptions['accounts'][number] | undefined
  options: EntryOptions
}) {
  if (from === undefined || to === undefined || from.currency === to.currency) return null
  const side = (text: string, code: string) => {
    const precision = options.currencies.find((one) => one.code === code)?.precision ?? 2
    return { amount: readSum(text, precision, code).amount ?? 0n, code, precision }
  }
  const rate = rateOf(side(typed.amount.text, from.currency), side(typed.paid.text, to.currency))
  if (rate === null) return null
  return (
    <p className="col-span-2 rounded-md bg-raised px-3 py-2 text-13 text-ink-2">
      Курс по этим суммам: {rate.rate} {currencySign(rate.of)} за 1 {currencySign(rate.per)}
    </p>
  )
}

/** The operation that may be the one being entered; it asks and never refuses (EARS-928). */
function SimilarQuestion({
  similar,
  options,
  verb,
  busy,
  onConfirm,
  onBack,
}: {
  similar: readonly SimilarBody[]
  options: EntryOptions
  verb: string
  busy: boolean
  onConfirm: () => void
  onBack: () => void
}) {
  const precisions = new Map(options.currencies.map(({ code, precision }) => [code, precision]))
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  return (
    <Alert
      ref={box}
      tabIndex={-1}
      role="alertdialog"
      aria-label="Похожая операция уже есть"
      className="border-warn/40 bg-warn-bg outline-none"
    >
      <AlertTitle className="text-13">
        {similar.length === 1 ? 'Похожая операция уже есть' : 'Похожие операции уже есть'}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2 text-13 text-ink-1">
        <ul className="flex max-h-40 flex-col gap-1.5 overflow-y-auto">
          {similar.map((one) => {
            const { title, facts } = similarView(one, precisions)
            return (
              <li key={`${one.operationId}/${one.itemId}`}>
                {one.operationId === null ? (
                  <b className="font-medium">{title}</b>
                ) : (
                  <Button
                    asChild
                    variant="link"
                    className="h-auto gap-1 p-0 text-13 font-medium text-brand"
                  >
                    <a
                      href={`/p/finance/operations?op=${one.operationId}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {title}
                      <ExternalLinkIcon aria-hidden className="size-3.5" />
                    </a>
                  </Button>
                )}
                <span className="block text-ink-2">{facts}</span>
              </li>
            )
          })}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button className="max-md:h-11" disabled={busy} onClick={onConfirm}>
            {busy ? 'Записываем…' : `Это другая, ${verb}`}
          </Button>
          <Button variant="outline" className="max-md:h-11" disabled={busy} onClick={onBack}>
            Вернуться к форме
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}
