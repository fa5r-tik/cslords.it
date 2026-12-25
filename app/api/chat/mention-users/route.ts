import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const rawQuery = (searchParams.get('q') || '').trim().slice(0, 60)
  const roomId = (searchParams.get('roomId') || '').trim()
  const rawLimit = Number(searchParams.get('limit') || '12')
  const maxResults = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100)
    : 12

  const admin = createAdminClient()

  const [{ data: callerProfile }, roomRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('account_status')
      .eq('id', user.id)
      .maybeSingle(),
    roomId
      ? admin.from('chat_rooms').select('level_id').eq('id', roomId).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  if (callerProfile?.account_status !== 'verified') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const roomLevelId = roomRes.data?.level_id ?? null

  let query = admin
    .from('profiles')
    .select('id, full_name, student_id, avatar_url, role, academic_year, level_id')
    .eq('account_status', 'verified')
    .neq('id', user.id)
    .limit(maxResults)

  if (rawQuery) {
    // Escape LIKE wildcards and PostgREST filter punctuation so input is treated literally
    const escaped = rawQuery.replace(/[%_\\,()]/g, '\\$&')
    query = query.or(`full_name.ilike.%${escaped}%,student_id.ilike.%${escaped}%`)
  } else {
    query = query.not('full_name', 'is', null).order('full_name', { ascending: true })
  }

  const { data: users, error } = await query

  if (error) {
    return NextResponse.json({ error: 'Failed to load mention users' }, { status: 500 })
  }

  const sorted = (users || [])
    .slice()
    .sort((a, b) => {
      if (roomLevelId) {
        const aMatch = a.level_id === roomLevelId ? 0 : 1
        const bMatch = b.level_id === roomLevelId ? 0 : 1
        if (aMatch !== bMatch) return aMatch - bMatch
      }
      return (a.full_name || '').localeCompare(b.full_name || '')
    })
    .slice(0, maxResults)
    .map((u) => ({
      id: u.id,
      full_name: u.full_name,
      student_id: u.student_id,
      avatar_url: u.avatar_url,
      role: u.role,
      academic_year: u.academic_year,
    }))

  return NextResponse.json({ users: sorted })
}
