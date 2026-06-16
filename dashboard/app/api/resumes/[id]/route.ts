import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'
import { assembleResumeText, type ResumeFields, type WorkAuthorization } from '@/lib/utils/resume'

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const fields: ResumeFields = await req.json()
  const resume_text = assembleResumeText(fields)
  const sb = getSupabaseClient()

  const work_authorization: WorkAuthorization | null = fields.auth_status
    ? { status: fields.auth_status as WorkAuthorization['status'], needs_sponsorship: !!fields.auth_needs_sponsorship, notes: fields.auth_notes || '' }
    : null

  const { data, error } = await sb.from('resume_versions').update({
    resume_name:           fields.resume_name           || null,
    first_name:            fields.first_name            || null,
    last_name:             fields.last_name             || null,
    phone:                 fields.phone                 || null,
    email:                 fields.email                 || null,
    linkedin_url:          fields.linkedin_url          || null,
    github_url:            fields.github_url            || null,
    target_role:           fields.target_role           || null,
    experience:            fields.experience            || null,
    current_location:      fields.current_location      || null,
    relocation_preference: fields.relocation_preference || null,
    relocation_notes:      fields.relocation_preference === 'LIMITED' ? (fields.relocation_notes || null) : null,
    work_authorization,
    resume_text,
  }).eq('id', id).select().single()

  if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  return NextResponse.json(data)
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const sb = getSupabaseClient()

  const { data: resume } = await sb
    .from('resume_versions')
    .select('is_active')
    .eq('id', id)
    .single()

  if (resume?.is_active) {
    return NextResponse.json(
      { error: 'Cannot delete the active resume. Activate another resume first.' },
      { status: 409 }
    )
  }

  const { error } = await sb.from('resume_versions').delete().eq('id', id)
  if (error) return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  return new NextResponse(null, { status: 204 })
}
