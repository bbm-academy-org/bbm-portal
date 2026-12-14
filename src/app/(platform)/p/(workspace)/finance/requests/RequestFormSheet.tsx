'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useForm } from 'react-hook-form'

import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Checkbox } from '@/ui/checkbox'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Textarea } from '@/ui/textarea'
import { cn } from '@/ui/utils'

import { FinanceSheet, FinanceSheetBody, FinanceSheetFoot, FinanceSheetHead } from '../FinanceSheet'
import type { RequestBoardItem, RequestBoardReferences } from './request-board-contract'
import { useSheetOverlayMark } from './sheet-overlay'
import {
  createRequestFormSchema,
  productEmptyFact,
  productFieldMode,
  productOptions,
  requestFormDefaults,
  requestSubmitBlockReason,
  type RequestFormValue,
} from './request-form-model'

const NONE = '—'

/** One question of the form: its heading, then the fields that answer it. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-5 first:border-0 first:pt-0">
      <h3 className="text-14 font-semibold text-ink-1">{title}</h3>
      {children}
    </section>
  )
}

/** Two answers abreast, each with what it opens under it; one under the other on a phone. */
const PAIR = 'grid items-start gap-x-4 gap-y-4 sm:grid-cols-2'
const COLUMN = 'flex min-w-0 flex-col gap-4'
const HINT = 'text-12 text-pretty text-ink-3'

/**
 * «Новая заявка» — the EARS-508 field contract as a form, in the SAME sheet the
 * board reads records in.
 *
 * GROUPING IS THE DECISION HERE (owner ruling 2026-09-02; the defect #433 filed
 * against the previous version was «eleven ungrouped fields»). The reader
 * answers two questions and then makes one declaration: WHAT was bought and
 * for what (purpose, project, product, note), HOW MUCH and to whom (amount,
 * currency, counterparty) — and then «как оплачено», which is a declaration
 * rather than another field, because it changes what the rest MEANS.
 *
 * A REQUEST IS AN INTENT (owner ruling, Антон, 2026-09-03, #388 — EARS-508/533),
 * and that is why the money facts now live INSIDE «Как оплачено» instead of in
 * the sections above: the paying account, the date money moved and the
 * account-side amount only exist once «Уже потрачено» is ticked. Unticked, the
 * member is not asked to guess them and the form says who fills them in
 * instead. Revealing them under the checkbox rather than disabling them is the
 * choice: a disabled field still reads as something you owe an answer to.
 *
 * CONTROLS ARE THE KIT'S. Every field is `@/ui/form` + the kit control that
 * matches its type — the hand-rolled `NativeSelect` beside `src/ui/select.tsx`
 * is exactly what `pnpm lint:primitives-first` was filed for. Field state is
 * react-hook-form's, and the rules are one zod schema (`request-form-model.ts`)
 * whose messages land under the field that is wrong instead of in a summary
 * Alert above the form.
 *
 * EVERY SELECT CARRIES `min-w-0` (PR #470 review, measured at 390×844). A
 * `FormItem` is `grid gap-2`, so its implicit column is `auto` and the column's
 * automatic minimum is the largest min-content among its items; the kit's
 * `SelectTrigger` is `whitespace-nowrap`, so that min-content is the whole
 * label of the selected option — «Нет подходящего — предложу новое» was 282 px
 * against a 245 px column — and `w-full` cannot clamp below `min-width: auto`.
 * Without the class the column grew to 283 px, the sheet body scrolled
 * sideways (clientWidth 277 vs scrollWidth 299) and the chevron sat 8 px off a
 * 390 px screen. With it, `SelectValue`'s `line-clamp-1` truncates the option
 * and the sheet does not grow.
 */
export function RequestFormSheet({
  references,
  request,
  canNameCompanyAccount,
  pending,
  failure,
  opener,
  onSubmit,
  onClose,
}: {
  references: RequestBoardReferences
  request?: RequestBoardItem
  /**
   * Whether this submitter may say «the company paid» — `finance-entry` or
   * `finance-approve` (owner decision 36, Антон, 2026-09-14, spec 339 EARS-508
   * revision 2026-09-14). False hides the whole company-account branch and
   * files the already-paid request as own money; the REFUSAL that matters is
   * the module's own, in `request-utils.ts`.
   */
  canNameCompanyAccount: boolean
  pending: boolean
  failure?: string
  /** Set when the form stands in for the details sheet: what had opened that one. */
  opener?: React.RefObject<HTMLElement | null>
  onSubmit: (value: RequestFormValue) => void
  onClose: () => void
}) {
  const schema = React.useMemo(
    () => createRequestFormSchema(references, { canNameCompanyAccount }),
    [canNameCompanyAccount, references],
  )
  // The form is the other overlay of this surface: while it is up, the
  // notification channel steps over its footer too (#473 item 1).
  useSheetOverlayMark()
  const form = useForm<RequestFormValue>({
    resolver: zodResolver(schema),
    defaultValues: requestFormDefaults(references, request),
    mode: 'onSubmit',
  })

  const [currency, accountId, purposeId, projectId, counterpartyId, alreadyPaid, personalFunds] =
    form.watch([
      'currency',
      'accountId',
      'purposeId',
      'projectId',
      'counterpartyId',
      'alreadyPaid',
      'personalFunds',
    ])
  /**
   * WHY «Подать заявку» IS STILL GREY — said out loud, next to the button and
   * on its tooltip (owner acceptance, Антон, 2026-09-15). A disabled control
   * with no reason is the reader guessing which of eleven fields it means.
   *
   * Only the EMPTY answers disable it. A malformed one — a sum that is not a
   * number — leaves the button live on purpose, so pressing it delivers that
   * field's own `FormMessage` instead of the message being swallowed by a
   * button that refuses to be pressed.
   */
  const blockReason = requestSubmitBlockReason(form.watch(), { canNameCompanyAccount })
  const account = references.accounts.find((row) => String(row.id) === accountId) ?? null
  const crossCurrency = account !== null && account.currency !== currency
  const products = productOptions(references, purposeId, projectId)
  // A purpose that DEMANDS a product on a project that has none: the field
  // stays on the form as the place its refusal is read, instead of vanishing
  // and taking the message with it (#388 journey, state 09).
  const productMode = productFieldMode(references, purposeId, projectId)

  return (
    <FinanceSheet
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      width="details"
      opener={opener}
    >
      <Form {...form}>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
        >
          <FinanceSheetHead
            title={request === undefined ? 'Новая заявка' : `Заявка №${request.id}`}
            description="Заявка на расход: что купили, сколько и кому. Документ прикладывается к карточке после сохранения."
          />
          <FinanceSheetBody className="flex flex-col gap-5">
            {failure ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{failure}</AlertDescription>
              </Alert>
            ) : null}

            <Section title="Что и зачем">
              <div className={PAIR}>
                <div className={COLUMN}>
                  <FormField
                    control={form.control}
                    name="purposeId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Назначение</FormLabel>
                        <Select
                          value={field.value === '' ? NONE : field.value}
                          disabled={pending}
                          onValueChange={(value) => field.onChange(value === NONE ? '' : value)}
                        >
                          <FormControl>
                            <SelectTrigger className="w-full min-w-0">
                              <SelectValue placeholder="Выберите назначение" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value={NONE}>Нет в списке — предложу новое</SelectItem>
                            {references.purposes.map((purpose) => (
                              <SelectItem key={purpose.id} value={String(purpose.id)}>
                                {purpose.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {purposeId === '' ? (
                    <FormField
                      control={form.control}
                      name="purposeProposal"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Предложение назначения</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              disabled={pending}
                              placeholder="Например: аренда студии"
                            />
                          </FormControl>
                          <FormDescription className={HINT}>
                            Предложение уйдёт админу в справочники; заявка ждёт, пока назначение не
                            появится.
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ) : null}
                </div>
                <div className={COLUMN}>
                  <FormField
                    control={form.control}
                    name="projectId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Проект</FormLabel>
                        <Select
                          value={field.value}
                          disabled={pending}
                          onValueChange={field.onChange}
                        >
                          <FormControl>
                            <SelectTrigger className="w-full min-w-0">
                              <SelectValue placeholder="Выберите проект" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {references.projects.map((project) => (
                              <SelectItem key={project.id} value={String(project.id)}>
                                {project.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {productMode === 'empty' ? (
                    <FormField
                      control={form.control}
                      name="productId"
                      render={() => (
                        <FormItem>
                          <FormLabel>Продукт</FormLabel>
                          <Select disabled value={NONE}>
                            <FormControl>
                              <SelectTrigger className="w-full min-w-0">
                                <SelectValue placeholder="У проекта нет продуктов" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value={NONE}>У проекта нет продуктов</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormDescription className={HINT}>
                            {productEmptyFact(references, projectId)}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ) : null}

                  {productMode === 'options' ? (
                    <FormField
                      control={form.control}
                      name="productId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Продукт</FormLabel>
                          <Select
                            value={field.value === '' ? NONE : field.value}
                            disabled={pending}
                            onValueChange={(value) => field.onChange(value === NONE ? '' : value)}
                          >
                            <FormControl>
                              <SelectTrigger className="w-full min-w-0">
                                <SelectValue placeholder="Выберите продукт" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value={NONE}>Без продукта</SelectItem>
                              {products.map((product) => (
                                <SelectItem key={product.id} value={String(product.id)}>
                                  {product.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ) : null}
                </div>
              </div>

              <FormField
                control={form.control}
                name="note"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Комментарий</FormLabel>
                    <FormControl>
                      <Textarea {...field} disabled={pending} rows={2} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* «ГДЕ ЭТО ОБСУЖДАЛИ» (#517, EARS-554), last in «Что покупаем»
                  and optional.
                  It sits here rather than in «Сколько и кому» because it
                  describes the REQUEST, not the money, and it sits LAST because
                  most requests are typed straight into this form and have no
                  source elsewhere — an optional field asked before the required
                  ones reads as one more thing owed.
                  Only offered on a NEW request: provenance is immutable after
                  submit (EARS-555), so a reopened request has nothing to fill
                  in here and is not shown an input that would do nothing. */}
              {request === undefined ? (
                <FormField
                  control={form.control}
                  name="sourceRef"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Ссылка на источник</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="url"
                          inputMode="url"
                          disabled={pending}
                          placeholder="https://chat.bbm.academy/bbm/pl/…"
                        />
                      </FormControl>
                      <FormDescription className={HINT}>
                        Необязательно. Пост в Mattermost или другое место, где трату обсуждали, — в
                        заявке появится ссылка «Источник».
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}
            </Section>

            <Section title="Сколько и кому">
              {/* The currency cell holds three letters, so below `sm` it is the one
                  that gives: at 390 px a fixed 9rem track left «Сумма документа»
                  88.5 px, wrapping its label and its refusal (PR #470 review). */}
              <div className="grid grid-cols-[minmax(0,1fr)_6rem] items-start gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
                <FormField
                  control={form.control}
                  name="amount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Сумма документа</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          inputMode="decimal"
                          disabled={pending}
                          placeholder="0,00"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Валюта</FormLabel>
                      <Select value={field.value} disabled={pending} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger className="w-full min-w-0">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {references.currencies.map((row) => (
                            <SelectItem key={row.code} value={row.code}>
                              {row.code}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className={cn(PAIR, counterpartyId !== '' && 'sm:grid-cols-1')}>
                <FormField
                  control={form.control}
                  name="counterpartyId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Контрагент</FormLabel>
                      <Select
                        value={field.value === '' ? NONE : field.value}
                        disabled={pending}
                        onValueChange={(value) => field.onChange(value === NONE ? '' : value)}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full min-w-0">
                            <SelectValue placeholder="Выберите контрагента" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value={NONE}>Нет в списке — впишу нового</SelectItem>
                          {references.counterparties.map((row) => (
                            <SelectItem key={row.id} value={String(row.id)}>
                              {row.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* EARS-508/532 asks for ONE counterparty — picked from the
                  reference or created inline. The select above answers that
                  question; the free text only exists for the answer it cannot
                  give, exactly as the purpose / proposal pair above. Standing
                  under a picked counterparty it asked the same question twice
                  and never said which of the two would be filed (#388). */}
                {counterpartyId === '' ? (
                  <FormField
                    control={form.control}
                    name="counterpartyName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Новый контрагент</FormLabel>
                        <FormControl>
                          <Input {...field} disabled={pending} placeholder="Название" />
                        </FormControl>
                        <FormDescription className={HINT}>
                          Появится в справочнике: заявка будет числиться за ним.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ) : null}
              </div>
            </Section>

            <Section title="Как оплачено">
              <FormField
                control={form.control}
                name="alreadyPaid"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        disabled={pending}
                        onCheckedChange={(checked) => {
                          const on = checked === true
                          field.onChange(on)
                          // Decision 36: a submitter who is not offered the
                          // company-account branch declares own funds by
                          // ticking this one box — the fact is SET here rather
                          // than left to a control that is not on the form.
                          if (on && !canNameCompanyAccount) {
                            form.setValue('personalFunds', true)
                            form.setValue('accountId', '')
                          }
                          // Unticking must not leave a paying account and a date
                          // behind in hidden fields — a pre-spend request carries
                          // neither (EARS-533), and the body it files says so.
                          if (!on) {
                            form.setValue('occurredOn', '')
                            form.setValue('accountId', '')
                            form.setValue('paidAmount', '')
                            form.setValue('personalFunds', false)
                          }
                        }}
                      />
                    </FormControl>
                    <div className="flex flex-col gap-0.5">
                      <FormLabel>Уже потрачено</FormLabel>
                      <FormDescription className={HINT}>
                        {alreadyPaid
                          ? 'Деньги уже ушли; это подтверждение траты — назовите счёт и дату.'
                          : 'Деньги ещё не двигались. Счёт списания и дату впишет финансовая роль в момент проведения.'}
                      </FormDescription>
                      <FormMessage />
                    </div>
                  </FormItem>
                )}
              />

              {alreadyPaid ? (
                <div className="flex flex-col gap-4 rounded-md bg-raised p-4">
                  {/* DECISION 36 — the company-account branch is a role's. A
                      submitter holding neither finance role is not shown a
                      choice they cannot make; they are TOLD what was filed,
                      because a silently-set fact that creates a debt to them is
                      exactly the kind of thing a form must say out loud. */}
                  {canNameCompanyAccount ? null : (
                    <p className="text-13 text-pretty text-ink-2">
                      Оформлено как оплаченное своими средствами: BBM останется должен эту сумму —
                      долг попадёт в «Обязательства». Списание с корпоративного счёта оформляет
                      финансовая роль.
                    </p>
                  )}
                  {canNameCompanyAccount ? (
                    <FormField
                      control={form.control}
                      name="personalFunds"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-start gap-3">
                          <FormControl>
                            <Checkbox
                              checked={field.value}
                              disabled={pending}
                              onCheckedChange={(checked) => {
                                field.onChange(checked === true)
                                if (checked === true) form.setValue('accountId', '')
                              }}
                            />
                          </FormControl>
                          <div className="flex flex-col gap-0.5">
                            <FormLabel>Оплачено своими средствами</FormLabel>
                            <FormDescription className={HINT}>
                              BBM останется должен эту сумму — долг попадёт в «Обязательства».
                            </FormDescription>
                            <FormMessage />
                          </div>
                        </FormItem>
                      )}
                    />
                  ) : null}

                  <div className={PAIR}>
                    {personalFunds || !canNameCompanyAccount ? null : (
                      <FormField
                        control={form.control}
                        name="accountId"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Счёт списания</FormLabel>
                            <Select
                              value={field.value === '' ? NONE : field.value}
                              disabled={pending}
                              onValueChange={(value) => field.onChange(value === NONE ? '' : value)}
                            >
                              <FormControl>
                                <SelectTrigger className="w-full min-w-0">
                                  <SelectValue placeholder="Выберите счёт" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value={NONE}>Не выбран</SelectItem>
                                {references.accounts.map((row) => (
                                  <SelectItem key={row.id} value={String(row.id)}>
                                    {row.name} · {row.currency}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}

                    {crossCurrency ? (
                      <FormField
                        control={form.control}
                        name="paidAmount"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Списано со счёта, {account.currency}</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                inputMode="decimal"
                                disabled={pending}
                                placeholder="0,00"
                              />
                            </FormControl>
                            <FormDescription className={HINT}>
                              Счёт в {account.currency}, документ в {currency} — нужна фактически
                              списанная сумма.
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    ) : null}

                    <FormField
                      control={form.control}
                      name="occurredOn"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Дата движения денег</FormLabel>
                          <FormControl>
                            <Input {...field} type="date" disabled={pending} />
                          </FormControl>
                          <FormDescription className={HINT}>
                            День, когда деньги действительно ушли, — не дата документа.
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>
              ) : null}
            </Section>
          </FinanceSheetBody>

          {/* HELPER TEXT, NOT A TOOLTIP. A tooltip on a disabled button is
                unreachable by pointer (a `disabled` control fires no pointer
                events) exactly while it is needed, and a reason worth showing
                is worth showing without being asked. */}
          <FinanceSheetFoot
            note={
              blockReason === null ? null : (
                <p
                  id="submit-block-reason"
                  className="min-w-0 text-12 text-pretty text-ink-3 sm:flex-1"
                >
                  {blockReason}
                </p>
              )
            }
          >
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              Отмена
            </Button>
            <Button
              type="submit"
              disabled={pending || blockReason !== null}
              aria-describedby={blockReason === null ? undefined : 'submit-block-reason'}
            >
              {pending ? 'Сохраняем…' : 'Подать заявку'}
            </Button>
          </FinanceSheetFoot>
        </form>
      </Form>
    </FinanceSheet>
  )
}
