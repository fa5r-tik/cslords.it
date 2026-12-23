import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireVerifiedUser } from '@/lib/auth/requireVerifiedUser'
import { normalizeSearchText } from '@/lib/courses/links'

export const dynamic = 'force-dynamic'

type SearchResultKind = 'year' | 'course' | 'folder' | 'file'

interface SearchResult {
  kind: SearchResultKind
  title: string
  subtitle: string
  href: string
  external?: boolean
}

export async function GET(req: Request) {
  try {
    const session = await requireVerifiedUser()
    const { searchParams } = new URL(req.url)
    const rawQuery = (searchParams.get('q') || '').trim()
    const kindFilter = searchParams.get('kind') || 'all'

    const q = normalizeSearchText(rawQuery)
    if (!q || q.length < 2) {
      return NextResponse.json({ results: [] })
    }

    const supabase = await createClient()
    const isStaff = session.role === 'admin' || session.role === 'teacher'

    const courseQuery = supabase
      .from('courses')
      .select(
        'id, title, code, academic_year, semester, is_active, semester_info:semesters(id, name, level:levels(id, name))'
      )
      .order('created_at', { ascending: false })

    if (!isStaff) {
      courseQuery.eq('is_active', true)
    }

    const [levelsRes, coursesRes, foldersRes, filesRes] = await Promise.all([
      supabase.from('levels').select('id, name, level_number').order('level_number', { ascending: true }),
      courseQuery,
      supabase
        .from('course_folders')
        .select('id, course_id, name, name_ar, order_index')
        .order('order_index', { ascending: true }),
      supabase
        .from('course_files')
        .select('id, folder_id, course_id, name, description, file_type, order_index')
        .order('order_index', { ascending: true }),
    ])

    const results: SearchResult[] = []

    // 1. Academic Years
    if (kindFilter === 'all' || kindFilter === 'year') {
      for (const lvl of levelsRes.data || []) {
        if (normalizeSearchText(lvl.name).includes(q)) {
          results.push({
            kind: 'year',
            title: lvl.name,
            subtitle: `Academic Year ${lvl.level_number}`,
            href: `/courses?year=${lvl.level_number}`,
          })
        }
      }
    }

    // Build course lookup map
    type CourseRow = {
      id: string
      title: string
      code: string | null
      academic_year: number | null
      semester: number | null
      is_active: boolean
      semester_info?: {
        id: string
        name: string
        level?: { id: string; name: string } | null
      } | null
    }

    const courseMap = new Map<string, CourseRow>()
    for (const c of (coursesRes.data as unknown as CourseRow[]) || []) {
      courseMap.set(c.id, c)

      if (results.length >= 25) break
      if (kindFilter !== 'all' && kindFilter !== 'course') continue

      const matchesCourse =
        normalizeSearchText(c.title).includes(q) ||
        (c.code ? normalizeSearchText(c.code).includes(q) : false)

      if (matchesCourse) {
        const yearLabel =
          c.semester_info?.level?.name ||
          (c.academic_year ? `Year ${c.academic_year}` : 'Course')
        const semLabel =
          c.semester_info?.name ||
          (c.semester ? `Semester ${c.semester}` : '')
        const subtitle = [yearLabel, semLabel, c.code].filter(Boolean).join(' • ')

        results.push({
          kind: 'course',
          title: c.title,
          subtitle,
          href: `/courses/${c.id}`,
        })
      }
    }

    // Build folder map & search folders (graceful if table does not exist yet)
    type FolderRow = {
      id: string
      course_id: string
      name: string
      name_ar: string | null
    }
    const folderMap = new Map<string, FolderRow>()
    if (!foldersRes.error && foldersRes.data) {
      for (const f of foldersRes.data as FolderRow[]) {
        folderMap.set(f.id, f)

        if (results.length >= 25) break
        if (kindFilter !== 'all' && kindFilter !== 'folder') continue

        const parentCourse = courseMap.get(f.course_id)
        if (!parentCourse) continue

        if (
          normalizeSearchText(f.name).includes(q) ||
          (f.name_ar ? normalizeSearchText(f.name_ar).includes(q) : false)
        ) {
          results.push({
            kind: 'folder',
            title: f.name,
            subtitle: parentCourse.title,
            href: `/courses/${parentCourse.id}/folders/${f.id}`,
          })
        }
      }
    }

    // Search files (graceful if table does not exist yet)
    if (!filesRes.error && filesRes.data && (kindFilter === 'all' || kindFilter === 'file')) {
      for (const fl of filesRes.data) {
        if (results.length >= 25) break

        const parentCourse = courseMap.get(fl.course_id)
        if (!parentCourse) continue

        const matchesFile =
          normalizeSearchText(fl.name).includes(q) ||
          (fl.description ? normalizeSearchText(fl.description).includes(q) : false)

        if (matchesFile) {
          const parentFolder = folderMap.get(fl.folder_id)
          results.push({
            kind: 'file',
            title: fl.name,
            subtitle: [parentCourse.title, parentFolder?.name].filter(Boolean).join(' • '),
            href: `/api/go/${fl.id}`,
            external: true,
          })
        }
      }
    }

    return NextResponse.json({ results: results.slice(0, 25) })
  } catch {
    return NextResponse.json({ results: [] }, { status: 401 })
  }
}
