import { PageHeader } from '@/components/layout/PageHeader'
import { CleanupPage } from '@/components/cleanup/CleanupPage'

export default function Cleanup() {
  return (
    <>
      <PageHeader
        title="Cleanup"
        description="Delete stale job records by category. Qualified and Ambiguous jobs are never affected."
      />
      <CleanupPage />
    </>
  )
}
