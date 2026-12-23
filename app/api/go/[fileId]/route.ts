import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireVerifiedUser } from '@/lib/auth/requireVerifiedUser'
import { isSafeExternalHttpUrl } from '@/lib/courses/links'

export const dynamic = 'force-dynamic'

export async function GET(
  req: Request,
  { params }: { params: Promise<{ fileId: string }> }
) {
  try {
    const session = await requireVerifiedUser()
    const { fileId } = await params
    const mode = new URL(req.url).searchParams.get('mode')

    if (!fileId) {
      return NextResponse.redirect(new URL('/not-found', req.url), 302)
    }

    const supabase = await createClient()
    const { data: file, error } = await supabase
      .from('course_files')
      .select('id, url, download_url, course_id')
      .eq('id', fileId)
      .maybeSingle()

    if (error || !file) {
      return NextResponse.redirect(new URL('/not-found', req.url), 302)
    }

    // Verify course visibility for students
    if (session.role !== 'admin' && session.role !== 'teacher') {
      const { data: course } = await supabase
        .from('courses')
        .select('id, is_active')
        .eq('id', file.course_id)
        .maybeSingle()

      if (!course || !course.is_active) {
        return NextResponse.redirect(new URL('/not-found', req.url), 302)
      }
    }

    const target = mode === 'view' ? file.url : file.download_url || file.url
    if (!isSafeExternalHttpUrl(target)) {
      return NextResponse.redirect(new URL('/not-found', req.url), 302)
    }

    return NextResponse.redirect(target, 302)
  } catch {
    return NextResponse.redirect(new URL('/login', req.url), 302)
  }
}
