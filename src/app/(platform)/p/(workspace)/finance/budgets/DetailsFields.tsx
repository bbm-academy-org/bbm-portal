'use client'

import React from 'react'
import { useFormContext } from 'react-hook-form'
import { z } from 'zod'

import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/ui/form'
import { Input } from '@/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'

/** What a budget is about: asked when it is created and corrected in its draft (EARS-1004, 1042). */
export const DETAILS = {
  name: z.string().trim().min(1, 'Укажите название бюджета.'),
  projectId: z.string().min(1, 'Выберите проект или BBM в целом.'),
  startsOn: z.iso.date({ error: 'Укажите первый день.' }),
  endsOn: z.iso.date({ error: 'Укажите последний день.' }),
}
type Details = z.infer<z.ZodObject<typeof DETAILS>>

export const DAYS_IN_ORDER = [
  (value: Pick<Details, 'startsOn' | 'endsOn'>) => value.endsOn >= value.startsOn,
  { path: ['endsOn'], message: 'Последний день раньше первого.' },
] as const satisfies [unknown, { path: string[]; message: string }]

const DAYS = [
  ['startsOn', 'Первый день'],
  ['endsOn', 'Последний день'],
] as const

export function DetailsFields({
  projects,
  wholeId,
}: {
  projects: { id: number; name: string }[]
  /** BBM as a whole; null when the directory has no such row. */
  wholeId: number | null
}) {
  const { control } = useFormContext<Details>()
  return (
    <>
      <FormField
        control={control}
        name="name"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Название</FormLabel>
            <FormControl>
              <Input {...field} placeholder="Весенний цикл" autoComplete="off" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="projectId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>На что бюджет</FormLabel>
            <Select value={field.value} onValueChange={field.onChange}>
              <FormControl>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Проект или BBM в целом" />
                </SelectTrigger>
              </FormControl>
              <SelectContent position="popper">
                {wholeId !== null && <SelectItem value={String(wholeId)}>BBM в целом</SelectItem>}
                {projects.map((project) => (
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
      <div className="grid items-start gap-x-3 gap-y-5 sm:grid-cols-2">
        {DAYS.map(([name, label]) => (
          <FormField
            key={name}
            control={control}
            name={name}
            render={({ field }) => (
              <FormItem>
                <FormLabel>{label}</FormLabel>
                <FormControl>
                  <Input {...field} type="date" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        ))}
      </div>
    </>
  )
}
