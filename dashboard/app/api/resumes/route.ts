import { NextResponse } from 'next/server'
import { getSupabaseClient } from '@/lib/supabase/server'
import { assembleResumeText, type ResumeFields } from '@/lib/utils/resume'

export async function POST(req: Request) {
  const fields: ResumeFields = await req.json()
  const resume_text = assembleResumeText(fields)
  const sb = getSupabaseClient()

  const { data, error } = await sb.from('resume_versions').insert({
    resume_name:  fields.resume_name  || null,
    first_name:   fields.first_name   || null,
    last_name:    fields.last_name    || null,
    phone:        fields.phone        || null,
    email:        fields.email        || null,
    linkedin_url: fields.linkedin_url || null,
    github_url:   fields.github_url   || null,
    target_role:  fields.target_role  || null,
    experience:   fields.experience   || null,
    resume_text,
    is_active: false,
  }).select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data, { status: 201 })
}
