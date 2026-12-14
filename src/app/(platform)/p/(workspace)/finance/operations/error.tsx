'use client'

import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Button } from '@/ui/button'

import { PageBody, PageHead } from '../PageHead'

export default function OperationsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <section aria-labelledby="operations-error">
      <PageHead title="Операции" titleId="operations-error" />
      <PageBody>
        <Alert variant="destructive" role="alert">
          <AlertTitle>Не удалось прочитать операции</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>Фильтры остались в адресе страницы, запрос можно повторить.</p>
            <Button variant="outline" onClick={reset}>
              Попробовать снова
            </Button>
          </AlertDescription>
        </Alert>
      </PageBody>
    </section>
  )
}
