'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { academicYearLabel } from '@/lib/utils/academic'
import type { EnrollmentMode } from '@/types/database.types'
import {
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Save,
  Lock,
  CheckSquare,
  Square,
  Clock,
  Layers,
  User,
  ArrowRight,
} from 'lucide-react'

interface Level {
  id: string
  name: string
  level_number: number
}

interface Semester {
  id: string
  level_id: string
  name: string
  semester_number: number
  enrollment_mode: EnrollmentMode
}

interface ProfileWithLevel {
  id: string
  academic_year: number | null
  semester: number | null
  level?: Level | null
}

interface CourseItem {
  id: string
  title: string
  code: string | null
  description: string | null
  image_url: string | null
  thumbnail_url: string | null
  doctor?: { full_name: string | null } | null
  is_active: boolean
  semester_id: string | null
}

export default function MySemesterPage() {
  const [profile, setProfile] = useState<ProfileWithLevel | null>(null)
  const [level, setLevel] = useState<Level | null>(null)
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [activeSemesterId, setActiveSemesterId] = useState<string>('')
  const [allSemesterCourses, setAllSemesterCourses] = useState<CourseItem[]>([])
  const [enrolledIdsSet, setEnrolledIdsSet] = useState<Set<string>>(new Set())
  const [manualSelectedIds, setManualSelectedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const supabase = useMemo(() => createClient(), [])

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text })
    setTimeout(() => setToastMsg(null), 4000)
  }, [])

  const fetchSemesterState = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return null

    const { data: profData } = await supabase
      .from('profiles')
      .select('id, academic_year, semester, level:levels(*)')
      .eq('id', user.id)
      .single()

    if (!profData) return null

    const typedProfile = profData as unknown as ProfileWithLevel
    const studentLevel = typedProfile.level || null

    let fetchedSemesters: Semester[] = []
    if (studentLevel) {
      const { data: semData } = await supabase
        .from('semesters')
        .select('*')
        .eq('level_id', studentLevel.id)
        .order('semester_number', { ascending: true })
      fetchedSemesters = (semData as Semester[]) || []
    }

    const semIds = fetchedSemesters.map((s) => s.id)
    let fetchedCourses: CourseItem[] = []

    if (semIds.length > 0) {
      const { data } = await supabase
        .from('courses')
        .select('*, doctor:profiles!courses_doctor_id_fkey(full_name)')
        .in('semester_id', semIds)
        .eq('is_active', true)
        .order('title', { ascending: true })
      fetchedCourses = (data as unknown as CourseItem[]) || []
    } else {
      const { data } = await supabase
        .from('courses')
        .select('*, doctor:profiles!courses_doctor_id_fkey(full_name)')
        .eq('is_active', true)
        .order('title', { ascending: true })
      fetchedCourses = (data as unknown as CourseItem[]) || []
    }

    const { data: enrollments } = await supabase
      .from('student_courses')
      .select('course_id')
      .eq('student_id', user.id)

    const enrolled = new Set<string>()
    for (const e of enrollments || []) {
      enrolled.add(e.course_id)
    }

    return {
      typedProfile,
      studentLevel,
      fetchedSemesters,
      fetchedCourses,
      enrolled,
    }
  }, [supabase])

  useEffect(() => {
    let active = true
    fetchSemesterState().then((res) => {
      if (!active) return
      if (!res) {
        setLoading(false)
        return
      }
      setProfile(res.typedProfile)
      setLevel(res.studentLevel)
      setSemesters(res.fetchedSemesters)
      setAllSemesterCourses(res.fetchedCourses)
      setEnrolledIdsSet(res.enrolled)
      setManualSelectedIds(new Set(res.enrolled))

      const preferredSem =
        res.fetchedSemesters.find(
          (s) => s.semester_number === res.typedProfile.semester
        ) ?? res.fetchedSemesters[0]
      if (preferredSem) {
        setActiveSemesterId(preferredSem.id)
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [fetchSemesterState])

  const activeSemester = useMemo(
    () => semesters.find((s) => s.id === activeSemesterId) ?? semesters[0] ?? null,
    [semesters, activeSemesterId]
  )

  const availableCourses = useMemo(() => {
    if (!activeSemester) return allSemesterCourses
    return allSemesterCourses.filter((c) => c.semester_id === activeSemester.id)
  }, [activeSemester, allSemesterCourses])

  const isAutomatic = activeSemester?.enrollment_mode === 'Automatic'

  const effectiveSelectedIds = useMemo(() => {
    if (isAutomatic) {
      return new Set(availableCourses.map((c) => c.id))
    }
    return manualSelectedIds
  }, [isAutomatic, availableCourses, manualSelectedIds])

  const toggleCourseSelection = (courseId: string) => {
    if (isAutomatic) return
    setManualSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(courseId)) next.delete(courseId)
      else next.add(courseId)
      return next
    })
  }

  const handleSaveCourseSelections = async () => {
    if (!profile) return
    setSaving(true)
    setToastMsg(null)

    try {
      const currentAvailableIds = availableCourses.map((c) => c.id)
      if (currentAvailableIds.length > 0) {
        await supabase
          .from('student_courses')
          .delete()
          .eq('student_id', profile.id)
          .in('course_id', currentAvailableIds)
      }

      const selectedForSemester = currentAvailableIds.filter((id) =>
        manualSelectedIds.has(id)
      )

      if (selectedForSemester.length > 0) {
        const payload = selectedForSemester.map((cId) => ({
          student_id: profile.id,
          course_id: cId,
          progress: 0,
        }))

        const { error: insertErr } = await supabase.from('student_courses').insert(payload)
        if (insertErr) {
          showToast('error', insertErr.message || 'Failed to save course selections.')
          return
        }
      }

      setEnrolledIdsSet((prev) => {
        const next = new Set(prev)
        for (const id of currentAvailableIds) next.delete(id)
        for (const id of selectedForSemester) next.add(id)
        return next
      })

      showToast(
        'success',
        `Course selections saved for ${activeSemester?.name || 'your semester'}!`
      )
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save courses.')
    } finally {
      setSaving(false)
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

  const selectedInThisSemesterCount = availableCourses.filter((c) =>
    effectiveSelectedIds.has(c.id)
  ).length

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[var(--bg-secondary)] via-[var(--bg-primary)] to-[var(--red-action)]/20 p-6 border border-[var(--blue-border)]/40 shadow-[0_0_20px_rgba(46,111,217,0.15)]">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="blue">
                <Layers className="w-3 h-3 mr-1 inline" />
                {level?.name || academicYearLabel(profile?.academic_year)}
              </Badge>
              {activeSemester && (
                <Badge variant="red">
                  <Clock className="w-3 h-3 mr-1 inline" />
                  {activeSemester.name}
                </Badge>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-wide">
              My <span className="glow-heading">Semester &amp; Courses</span>
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {isAutomatic
                ? 'Courses in this semester are automatically assigned by the administration.'
                : 'Select the courses you are officially enrolled in for this semester.'}
            </p>
          </div>

          <div className="shrink-0 flex items-center gap-3">
            <div className="p-3 rounded-xl bg-[var(--bg-primary)]/80 border border-[var(--blue-border)]/40 text-xs">
              <span className="text-slate-400 block text-[10px]">Enrollment Mode:</span>
              {isAutomatic ? (
                <span className="text-emerald-400 font-bold flex items-center gap-1 mt-0.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-400" /> Automatic (Locked)
                </span>
              ) : (
                <span className="text-amber-300 font-bold flex items-center gap-1 mt-0.5">
                  <CheckSquare className="w-3.5 h-3.5 text-amber-400" /> Manual Selection
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="absolute right-0 top-0 bottom-0 w-1/3 opacity-10 bg-[radial-gradient(#1e90ff_1px,transparent_1px)] [background-size:14px_14px] pointer-events-none" />
      </div>

      {/* Semester Switcher Tabs when Level has multiple Semesters */}
      {semesters.length > 0 && (
        <div className="flex border-b border-slate-700/60 overflow-x-auto no-scrollbar">
          {semesters.map((sem) => {
            const active = activeSemester?.id === sem.id
            return (
              <button
                key={sem.id}
                type="button"
                onClick={() => setActiveSemesterId(sem.id)}
                className={`flex items-center gap-2 px-5 py-3 text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-[var(--blue-glow)] border-b-2 border-[var(--blue-glow)] bg-[var(--bg-primary)]/40'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{sem.name}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                  {sem.enrollment_mode}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {toastMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 animate-fadeIn ${
            toastMsg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
              : 'bg-red-500/10 border-red-500/40 text-red-400'
          }`}
        >
          {toastMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          )}
          {toastMsg.text}
        </div>
      )}

      {/* Course Selection Container */}
      <div className="lms-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-700/60">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[var(--blue-glow)]" />
              {activeSemester ? `${activeSemester.name} Courses` : 'Select Your Courses'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {selectedInThisSemesterCount} of {availableCourses.length} courses{' '}
              {isAutomatic ? 'assigned' : 'selected'}
              {!isAutomatic && enrolledIdsSet.size > 0 && ' • Click Save to update enrollment'}
            </p>
          </div>

          {!isAutomatic && (
            <Button
              onClick={handleSaveCourseSelections}
              isLoading={saving}
              className="text-xs"
            >
              <Save className="w-4 h-4" /> Save Course Selections
            </Button>
          )}
        </div>

        {availableCourses.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-xs">
            No active courses available for this semester yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {availableCourses.map((c) => {
              const selected = effectiveSelectedIds.has(c.id)
              return (
                <div
                  key={c.id}
                  onClick={() => toggleCourseSelection(c.id)}
                  className={`p-4 rounded-xl border transition-all flex items-start justify-between gap-3.5 ${
                    selected
                      ? 'bg-[var(--bg-secondary)]/90 border-[var(--blue-border)] shadow-[0_0_15px_rgba(46,111,217,0.2)]'
                      : 'bg-[var(--bg-primary)]/40 border-slate-800 hover:border-slate-700'
                  } ${isAutomatic ? 'cursor-default opacity-95' : 'cursor-pointer'}`}
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div className="mt-0.5 shrink-0">
                      {selected ? (
                        <CheckSquare className="w-5 h-5 text-[var(--blue-glow)]" />
                      ) : (
                        <Square className="w-5 h-5 text-slate-500" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        {c.code && <Badge variant="blue">{c.code}</Badge>}
                        <h3 className="text-sm font-bold text-white truncate">{c.title}</h3>
                      </div>
                      {c.description && (
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">{c.description}</p>
                      )}
                      {c.doctor?.full_name && (
                        <p className="text-[11px] text-amber-300 flex items-center gap-1 mt-2 font-medium">
                          <User className="w-3 h-3 text-amber-400" /> {c.doctor.full_name}
                        </p>
                      )}
                    </div>
                  </div>

                  <Link
                    href={`/courses/${c.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)]/80 border border-slate-700 hover:border-[var(--blue-border)] text-[11px] font-semibold text-slate-200 hover:text-white transition shrink-0"
                  >
                    Open <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
