export const dynamic = 'force-dynamic'

import { PageHeader } from '@/components/layout/PageHeader'
import { ResumeManager } from '@/components/resumes/ResumeManager'
import { getSupabaseClient } from '@/lib/supabase/server'
import type { ResumeVersion } from '@/lib/utils/resume'

async function fetchResumes(): Promise<ResumeVersion[]> {
  const sb = await getSupabaseClient()
  const { data, error } = await sb
    .from('resume_versions')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as ResumeVersion[]
}

export default async function ResumesPage() {
  const resumes = await fetchResumes()
  return (
    <>
      <PageHeader
        title="Job Profile Manager"
        description="Manage your evaluation profiles. Only one can be active at a time."
      />
      <ResumeManager initialResumes={resumes} />
    </>
  )
}
