'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { Alert, AlertDescription } from '@/ui/alert'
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
import { Textarea } from '@/ui/textarea'

/**
 * A few words that go with an answer: the reason of an objection, a wish, a reply. What was
 * typed is given to `keep`, so that neither a refusal nor closing the form loses it.
 */
export function WordsForm({
  label,
  note,
  missing,
  submit,
  busyText,
  first = '',
  keep,
  onSubmit,
  onCancel,
}: {
  label: string
  /** What is to be known before it is sent. */
  note?: React.ReactNode
  /** What an empty field says. */
  missing: string
  submit: string
  busyText: string
  /** The text to begin with: what was typed before, or the words that stand. */
  first?: string
  /** Gets every change; null once the words are sent. */
  keep: (text: string | null) => void
  /** The refusal, null when it was done, undefined when the person turned back. */
  onSubmit: (text: string) => Promise<string | null | undefined>
  onCancel: () => void
}) {
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const [schema] = React.useState(() => z.object({ text: z.string().trim().min(1, missing) }))
  const form = useForm<{ text: string }>({
    resolver: zodResolver(schema),
    defaultValues: { text: first },
  })
  const busy = form.formState.isSubmitting

  async function send({ text }: { text: string }) {
    setRefusal(null)
    const said = await onSubmit(text)
    if (said === null) keep(null)
    else if (said !== undefined) setRefusal(said)
  }
  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(send)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || busy) return
          event.stopPropagation()
          onCancel()
        }}
        className="flex flex-col gap-2"
      >
        <FormField
          control={form.control}
          name="text"
          render={({ field }) => (
            <FormItem className="gap-1.5">
              <FormLabel className="text-12 font-normal text-ink-2">{label}</FormLabel>
              <FormControl>
                <Textarea
                  {...field}
                  autoFocus
                  readOnly={busy}
                  onChange={(event) => {
                    field.onChange(event)
                    keep(event.target.value)
                  }}
                  className="max-h-60 text-13 text-ink-1 md:text-13"
                />
              </FormControl>
              {note !== undefined && (
                <FormDescription className="text-12 text-ink-2">{note}</FormDescription>
              )}
              <FormMessage className="text-12" />
            </FormItem>
          )}
        />
        {refusal !== null && (
          <Alert variant="destructive">
            <AlertDescription>{refusal}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          {/* Not `disabled`: that would drop the focus of the keyboard while it is sent. */}
          <Button
            type="submit"
            size="sm"
            aria-disabled={busy || undefined}
            onClick={(event) => {
              if (busy) event.preventDefault()
            }}
            className="aria-disabled:opacity-60 max-md:h-11"
          >
            {busy ? busyText : submit}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-ink-2 max-md:h-11"
            onClick={() => {
              if (!busy) onCancel()
            }}
          >
            Отмена
          </Button>
        </div>
      </form>
    </Form>
  )
}
