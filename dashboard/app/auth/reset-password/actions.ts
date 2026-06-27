'use server'

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'

export async function updatePassword(password: string): Promise<{ error: string }> {
  if (!z.string().min(8).safeParse(password).success) {
    return { error: 'Password must be at least 8 characters' }
  }

  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cs) => cs.forEach(({ name, value, options }) =>
          cookieStore.set(name, value, options)
        ),
      },
    }
  )

  const { error } = await supabase.auth.updateUser({ password })
  if (error) return { error: 'Failed to update password. Please try again.' }
  redirect('/approved')
}
