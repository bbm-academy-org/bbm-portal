import React from 'react'

import { contractorProcessSchema } from '@/lib/contractor-process'
import { ContractorProcessLayout } from '@/modules/contractor-process/view/ContractorProcessLayout'
import { ContractorProcessView } from '@/modules/contractor-process/view/ContractorProcessView'

import committedProcess from '../../../../../../../content/finance/contractor-process.json'

// «Работа с исполнителями» (#545): a read-only map of how the team works with
// contractors, from the decision to engage one to the closing documents. The
// process is committed in this repo and bundled at build; a file that breaks
// its schema fails the build, and `contractor-process-data.spec.ts` names every
// error before that. Auth and the per-request rendering are the layouts' above
// this route: the (platform) root layout and `/p/layout.tsx`.
const contractorProcess = contractorProcessSchema.parse(committedProcess)

export const metadata = {
  title: 'Работа с исполнителями · BBM',
}

export default function ContractorProcessPage() {
  return (
    <ContractorProcessLayout interactive>
      <ContractorProcessView process={contractorProcess} />
    </ContractorProcessLayout>
  )
}
