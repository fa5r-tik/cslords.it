'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { CourseGrid, type CourseGridItem } from '@/components/courses/CourseGrid'
import { Skeleton } from '@/components/ui/Skeleton'
import type { UserRole } from '@/types/database.types'
import {
  BookOpen,
  FileCheck,
  Award,
  Clock,
  ArrowRight,
  Star,
  X,
} from 'lucide-react'

interface SavedLocalItem {
  id: string
  name: string
  type: string
  href?: string
  viewedAt?: string
}

interface PendingSubmission {
  id: string
  submitted_at: string
  assignment: { id?: string; title: string; max_score: number } | null
  student: { full_name: string | null; email: string } | null
}

interface GradedSubmission {
  id: string
  grade: number | null
  feedback: string | null
  assignment: { title: string; max_score: number; course: { title: string } | null } | null
}

export default function DashboardPage() {
  const [profile, setProfile] = useState<{ role: UserRole; full_name: string | null } | null>(null)
  const [enrolledCourses, setEnrolledCourses] = useState<CourseGridItem[]>([])
  const [taughtCourses, setTaughtCourses] = useState<CourseGridItem[]>([])
  const [pendingSubmissions, setPendingSubmissions] = useState<PendingSubmission[]>([])
  const [recentGrades, setRecentGrades] = useState<GradedSubmission[]>([])
  const [favorites, setFavorites] = useState<SavedLocalItem[]>([])
  const [recentItems, setRecentItems] = useState<SavedLocalItem[]>([])
  const [loading, setLoading] = useState(true)

  const supabase = useMemo(() => createClient(), [])

  useEffect(() => {
    let active = true

    try {
      const rawFav = JSON.parse(localStorage.getItem('cslords_favorites') || '[]')
      if (Array.isArray(rawFav)) Promise.resolve().then(() => active && setFavorites(rawFav))
      const rawRecent = JSON.parse(localStorage.getItem('cslords_recent') || '[]')
      if (Array.isArray(rawRecent)) Promise.resolve().then(() => active && setRecentItems(rawRecent))
    } catch {
      // ignore localStorage read errors
    }

    async function loadDashboardData() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user || !active) return

      const { data: userProfile } = await supabase
        .from('profiles')
        .select('role, full_name')
        .eq('id', user.id)
        .single()

      if (userProfile && active) setProfile(userProfile)

      // Fetch Student Enrolled Courses from both student_courses and legacy enrollments
      const [{ data: scRows }, { data: legacyRows }] = await Promise.all([
        supabase
          .from('student_courses')
          .select(`
            progress,
            course:courses(
              id,
              title,
              code,
              description,
              thumbnail_url,
              image_url,
              category,
              level,
              doctor:profiles!courses_doctor_id_fkey(full_name),
              teacher:profiles!courses_teacher_id_fkey(full_name)
            )
          `)
          .eq('student_id', user.id),
        supabase
          .from('enrollments')
          .select(`
            progress,
            course:courses(
              id,
              title,
              code,
              description,
              thumbnail_url,
              image_url,
              category,
              level,
              doctor:profiles!courses_doctor_id_fkey(full_name),
              teacher:profiles!courses_teacher_id_fkey(full_name)
            )
          `)
          .eq('student_id', user.id),
      ])

      const courseMap = new Map<string, CourseGridItem>()
      const ingestEnrollment = (rows: unknown[] | null) => {
        for (const row of rows || []) {
          const item = row as { progress?: number; course?: Record<string, unknown> | null }
          if (!item.course) continue
          const cid = String(item.course.id)
          const existing = courseMap.get(cid)
          const img =
            (item.course.image_url as string | null) ||
            (item.course.thumbnail_url as string | null) ||
            null
          courseMap.set(cid, {
            id: cid,
            title: String(item.course.title),
            code: (item.course.code as string | null) ?? null,
            description: (item.course.description as string | null) ?? null,
            thumbnail_url: img,
            category: (item.course.category as string | null) ?? null,
            level: item.course.level as CourseGridItem['level'],
            doctor: item.course.doctor as { full_name: string | null } | null,
            teacher: item.course.teacher as { full_name: string | null } | null,
            enrolled: true,
            progress: Math.max(existing?.progress ?? 0, item.progress ?? 0),
          })
        }
      }
      ingestEnrollment(legacyRows as unknown[] | null)
      ingestEnrollment(scRows as unknown[] | null)

      if (active) setEnrolledCourses(Array.from(courseMap.values()))

      if (userProfile?.role === 'teacher' || userProfile?.role === 'admin') {
        const { data: taught } = await supabase
          .from('courses')
          .select('id, title, code, description, thumbnail_url, image_url, category, level')
          .or(`teacher_id.eq.${user.id},doctor_id.eq.${user.id}`)

        if (taught && active) {
          setTaughtCourses(
            taught.map((t) => ({
              ...t,
              thumbnail_url: t.image_url || t.thumbnail_url,
            }))
          )
        }

        const { data: subs } = await supabase
          .from('submissions')
          .select(`
            id,
            submitted_at,
            assignment:assignments(id, title, max_score),
            student:profiles(full_name, email)
          `)
          .is('grade', null)
          .order('submitted_at', { ascending: false })
          .limit(5)

        if (subs && active) {
          setPendingSubmissions(subs as unknown as PendingSubmission[])
        }
      }

      const { data: gradesData } = await supabase
        .from('submissions')
        .select(`
          id,
          grade,
          feedback,
          assignment:assignments(title, max_score, course:courses(title))
        `)
        .eq('student_id', user.id)
        .not('grade', 'is', null)
        .order('submitted_at', { ascending: false })
        .limit(5)

      if (gradesData && active) {
        setRecentGrades(gradesData as unknown as GradedSubmission[])
      }

      if (active) setLoading(false)
    }

    void loadDashboardData()
    return () => {
      active = false
    }
  }, [supabase])

  const removeFavorite = (id: string) => {
    const next = favorites.filter((f) => f.id !== id)
    setFavorites(next)
    try {
      localStorage.setItem('cslords_favorites', JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  const clearRecent = () => {
    setRecentItems([])
    try {
      localStorage.removeItem('cslords_recent')
    } catch {
      // ignore
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="space-y-8 animate-fadeIn">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-wide">
          Learning <span className="glow-heading">Dashboard</span>
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          Overview of your enrolled courses, saved materials, recently viewed files, and grades.
        </p>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="lms-card p-5">
          <p className="text-xs text-slate-400 font-medium">Courses Enrolled</p>
          <p className="text-2xl font-extrabold text-white mt-1">{enrolledCourses.length}</p>
        </div>

        <div className="lms-card p-5">
          <p className="text-xs text-slate-400 font-medium">Saved Materials</p>
          <p className="text-2xl font-extrabold text-amber-300 mt-1">{favorites.length}</p>
        </div>

        {profile?.role === 'teacher' ? (
          <div className="lms-card p-5">
            <p className="text-xs text-slate-400 font-medium">Courses Taught</p>
            <p className="text-2xl font-extrabold text-[var(--blue-glow)] mt-1">
              {taughtCourses.length}
            </p>
          </div>
        ) : (
          <div className="lms-card p-5">
            <p className="text-xs text-slate-400 font-medium">Completed Grades</p>
            <p className="text-2xl font-extrabold text-white mt-1">{recentGrades.length}</p>
          </div>
        )}
      </div>

      {/* Saved Favorites & Recently Viewed (from study-hub) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="lms-card p-5 space-y-3">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" /> Favorite Materials (
            {favorites.length})
          </h2>
          {favorites.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No saved items yet. Click ★ next to any course, folder, or file to bookmark it here.
            </p>
          ) : (
            <ul className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {favorites.map((item) => {
                const targetHref = item.href || `/api/go/${item.id}`
                const isExternalApi = targetHref.startsWith('/api/go/')
                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[var(--bg-primary)]/40 px-3.5 py-2.5 text-xs"
                  >
                    {isExternalApi ? (
                      <a
                        href={targetHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 flex-1 truncate font-semibold text-white hover:text-[var(--blue-glow)] transition"
                        dir="ltr"
                      >
                        {item.name}
                      </a>
                    ) : (
                      <Link
                        href={targetHref}
                        className="min-w-0 flex-1 truncate font-semibold text-white hover:text-[var(--blue-glow)] transition"
                      >
                        {item.name}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => removeFavorite(item.id)}
                      aria-label="Remove favorite"
                      className="text-slate-400 hover:text-red-400 transition shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="lms-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--blue-glow)]" /> Recently Viewed (
              {recentItems.length})
            </h2>
            {recentItems.length > 0 && (
              <button
                type="button"
                onClick={clearRecent}
                className="text-[11px] font-semibold text-slate-400 hover:text-white transition cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          {recentItems.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Files and folders you open will appear here for quick access.
            </p>
          ) : (
            <ul className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {recentItems.map((item) => {
                const targetHref = item.href || `/api/go/${item.id}`
                const isExternalApi = targetHref.startsWith('/api/go/')
                return (
                  <li
                    key={`${item.id}-${item.viewedAt || ''}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[var(--bg-primary)]/40 px-3.5 py-2.5 text-xs"
                  >
                    {isExternalApi ? (
                      <a
                        href={targetHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 flex-1 truncate font-semibold text-white hover:text-[var(--blue-glow)] transition"
                        dir="ltr"
                      >
                        {item.name}
                      </a>
                    ) : (
                      <Link
                        href={targetHref}
                        className="min-w-0 flex-1 truncate font-semibold text-white hover:text-[var(--blue-glow)] transition"
                      >
                        {item.name}
                      </Link>
                    )}
                    <span className="text-[10px] uppercase font-mono text-slate-400 shrink-0">
                      {item.type}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Student View: Enrolled Courses */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white tracking-wide flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[var(--blue-glow)]" /> Enrolled Courses
          </h2>
          <Link
            href="/courses"
            className="text-xs font-semibold text-[var(--blue-glow)] hover:underline flex items-center gap-1"
          >
            Explore Catalog <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <CourseGrid courses={enrolledCourses} />
      </div>

      {/* Teacher View: Pending Submissions */}
      {(profile?.role === 'teacher' || profile?.role === 'admin') && (
        <div className="space-y-4">
          <h2 className="text-xl font-bold text-white tracking-wide flex items-center gap-2">
            <FileCheck className="w-5 h-5 text-amber-400" /> Pending Grading Queue (
            {pendingSubmissions.length})
          </h2>

          {pendingSubmissions.length === 0 ? (
            <div className="lms-card p-6 text-center text-xs text-slate-400">
              All student submissions are graded!
            </div>
          ) : (
            <div className="lms-card overflow-hidden">
              <div className="divide-y divide-slate-800/80">
                {pendingSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 flex items-center justify-between gap-4 hover:bg-slate-800/40 transition"
                  >
                    <div>
                      <h4 className="text-sm font-semibold text-white">
                        {sub.assignment?.title}
                      </h4>
                      <p className="text-xs text-slate-400">
                        Student: {sub.student?.full_name || sub.student?.email}
                      </p>
                    </div>
                    {sub.assignment?.id && (
                      <Link
                        href={`/assignments/${sub.assignment.id}`}
                        className="btn-secondary text-xs"
                      >
                        Grade Submission &rarr;
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Recent Grades Summary */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-white tracking-wide flex items-center gap-2">
          <Award className="w-5 h-5 text-[#9180ff]" /> Recent Graded Assignments
        </h2>

        {recentGrades.length === 0 ? (
          <div className="lms-card p-6 text-center text-xs text-slate-400">
            No graded submissions available yet.
          </div>
        ) : (
          <div className="lms-card p-4 divide-y divide-slate-800/60">
            {recentGrades.map((g) => (
              <div key={g.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <p className="font-semibold text-white">{g.assignment?.title}</p>
                  <p className="text-[10px] text-slate-400">{g.assignment?.course?.title}</p>
                </div>
                <span className="font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-500/20">
                  {g.grade} / {g.assignment?.max_score} pts
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
