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
  PlusCircle,
  MinusCircle,
  Search,
  Globe,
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
  is_active?: boolean
  level?: Level | null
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
  academic_year: number | null
  semester_info?: Semester | null
}

export default function MySemesterPage() {
  const [profile, setProfile] = useState<ProfileWithLevel | null>(null)
  const [level, setLevel] = useState<Level | null>(null)
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [allLevels, setAllLevels] = useState<Level[]>([])
  const [activeSemesterId, setActiveSemesterId] = useState<string>('')
  const [allSemesterCourses, setAllSemesterCourses] = useState<CourseItem[]>([])
  const [otherYearCourses, setOtherYearCourses] = useState<CourseItem[]>([])
  const [otherYearFilter, setOtherYearFilter] = useState<string>('all')
  const [otherSearch, setOtherSearch] = useState<string>('')
  const [togglingCourseId, setTogglingCourseId] = useState<string | null>(null)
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

    const [profRes, levelsRes, allSemRes, coursesRes, enrollmentsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, academic_year, semester, level:levels(*)')
        .eq('id', user.id)
        .single(),
      supabase.from('levels').select('*').order('level_number', { ascending: true }),
      supabase
        .from('semesters')
        .select('*, level:levels(*)')
        .order('semester_number', { ascending: true }),
      supabase
        .from('courses')
        .select(
          '*, doctor:profiles!courses_doctor_id_fkey(full_name), semester_info:semesters(*, level:levels(*))'
        )
        .eq('is_active', true)
        .order('title', { ascending: true }),
      supabase.from('student_courses').select('course_id').eq('student_id', user.id),
    ])

    if (!profRes.data) return null

    const typedProfile = profRes.data as unknown as ProfileWithLevel
    const studentLevel = typedProfile.level || null
    const studentLevelNumber = studentLevel?.level_number ?? typedProfile.academic_year ?? null

    // Only expose active semesters (is_active !== false)
    const activeSemestersAll = ((allSemRes.data as unknown as Semester[]) || []).filter(
      (s) => s.is_active !== false
    )

    const fetchedSemesters = studentLevel
      ? activeSemestersAll.filter((s) => s.level_id === studentLevel.id)
      : []

    const activeSemIds = new Set(activeSemestersAll.map((s) => s.id))
    const ownSemIds = new Set(fetchedSemesters.map((s) => s.id))

    const allActiveCourses = ((coursesRes.data as unknown as CourseItem[]) || []).filter((c) => {
      if (c.semester_id && !activeSemIds.has(c.semester_id)) return false
      return true
    })

    const fetchedCourses =
      ownSemIds.size > 0
        ? allActiveCourses.filter((c) => c.semester_id && ownSemIds.has(c.semester_id))
        : []

    const crossYearCourses = allActiveCourses.filter((c) => {
      if (c.semester_id && ownSemIds.has(c.semester_id)) return false
      const courseYear = c.semester_info?.level?.level_number ?? c.academic_year ?? null
      if (studentLevelNumber !== null && courseYear === studentLevelNumber) return false
      return true
    })

    const enrolled = new Set<string>()
    for (const e of enrollmentsRes.data || []) {
      enrolled.add(e.course_id)
    }

    return {
      typedProfile,
      studentLevel,
      fetchedLevels: (levelsRes.data as Level[]) || [],
      fetchedSemesters,
      fetchedCourses,
      crossYearCourses,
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
      setAllLevels(res.fetchedLevels)
      setSemesters(res.fetchedSemesters)
      setAllSemesterCourses(res.fetchedCourses)
      setOtherYearCourses(res.crossYearCourses)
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

  const handleToggleOtherYearEnrollment = async (course: CourseItem) => {
    if (!profile) return
    const isCurrentlyEnrolled = enrolledIdsSet.has(course.id)
    setTogglingCourseId(course.id)
    setToastMsg(null)

    try {
      if (isCurrentlyEnrolled) {
        const { error } = await supabase
          .from('student_courses')
          .delete()
          .eq('student_id', profile.id)
          .eq('course_id', course.id)
        if (error) {
          showToast('error', error.message || 'Failed to drop course.')
          return
        }
        setEnrolledIdsSet((prev) => {
          const next = new Set(prev)
          next.delete(course.id)
          return next
        })
        showToast('success', `Removed ${course.title} from your courses.`)
      } else {
        const { error } = await supabase.from('student_courses').insert({
          student_id: profile.id,
          course_id: course.id,
          progress: 0,
        })
        if (error) {
          showToast('error', error.message || 'Failed to enroll in course.')
          return
        }
        setEnrolledIdsSet((prev) => {
          const next = new Set(prev)
          next.add(course.id)
          return next
        })
        showToast('success', `Enrolled in ${course.title}!`)
      }
    } finally {
      setTogglingCourseId(null)
    }
  }

  const otherYearsAvailable = useMemo(() => {
    const myYear = level?.level_number ?? profile?.academic_year ?? null
    return allLevels.filter((l) => l.level_number !== myYear)
  }, [allLevels, level, profile])

  const filteredOtherYearCourses = useMemo(() => {
    return otherYearCourses.filter((c) => {
      const courseYear = c.semester_info?.level?.level_number ?? c.academic_year ?? null
      if (otherYearFilter !== 'all' && courseYear !== Number(otherYearFilter)) {
        return false
      }
      if (otherSearch.trim()) {
        const q = otherSearch.trim().toLowerCase()
        const titleMatch = c.title.toLowerCase().includes(q)
        const codeMatch = (c.code || '').toLowerCase().includes(q)
        if (!titleMatch && !codeMatch) return false
      }
      return true
    })
  }, [otherYearCourses, otherYearFilter, otherSearch])

  const enrolledOtherCount = useMemo(
    () => otherYearCourses.filter((c) => enrolledIdsSet.has(c.id)).length,
    [otherYearCourses, enrolledIdsSet]
  )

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

        {semesters.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-xs">
            No active semesters are currently available for your academic year.
          </div>
        ) : availableCourses.length === 0 ? (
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

      {/* Enroll in Courses from Other Academic Years */}
      {otherYearCourses.length > 0 && (
        <div className="lms-card p-6 sm:p-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-700/60">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Globe className="w-5 h-5 text-[var(--blue-glow)]" />
                Courses from Other Academic Years
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Need to register a course from another year? Enroll or drop any active course below.
                {enrolledOtherCount > 0 && ` • ${enrolledOtherCount} enrolled`}
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search other years..."
                value={otherSearch}
                onChange={(e) => setOtherSearch(e.target.value)}
                className="w-full bg-[var(--bg-primary)]/50 border border-slate-700/80 rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[var(--blue-border)]"
              />
            </div>
          </div>

          {/* Year Filter Pills */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setOtherYearFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                otherYearFilter === 'all'
                  ? 'bg-[var(--blue-glow)]/20 border-[var(--blue-border)] text-white'
                  : 'bg-[var(--bg-primary)]/40 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              All Other Years ({otherYearCourses.length})
            </button>
            {otherYearsAvailable.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setOtherYearFilter(String(lvl.level_number))}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  otherYearFilter === String(lvl.level_number)
                    ? 'bg-[var(--blue-glow)]/20 border-[var(--blue-border)] text-white'
                    : 'bg-[var(--bg-primary)]/40 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {lvl.name}
              </button>
            ))}
          </div>

          {filteredOtherYearCourses.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No courses match your filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredOtherYearCourses.map((c) => {
                const isEnrolled = enrolledIdsSet.has(c.id)
                const isBusy = togglingCourseId === c.id
                const courseYearLabel =
                  c.semester_info?.level?.name ||
                  (c.academic_year ? academicYearLabel(c.academic_year) : 'Other Year')
                const courseSemLabel = c.semester_info?.name || null

                return (
                  <div
                    key={c.id}
                    className={`p-4 rounded-xl border transition-all flex items-start justify-between gap-3 ${
                      isEnrolled
                        ? 'bg-[var(--bg-secondary)]/90 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.12)]'
                        : 'bg-[var(--bg-primary)]/40 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <Badge variant="blue">{courseYearLabel}</Badge>
                        {courseSemLabel && <Badge variant="red">{courseSemLabel}</Badge>}
                        {c.code && <Badge variant="blue">{c.code}</Badge>}
                      </div>
                      <h3 className="text-sm font-bold text-white truncate">{c.title}</h3>
                      {c.description && (
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">{c.description}</p>
                      )}
                      {c.doctor?.full_name && (
                        <p className="text-[11px] text-amber-300 flex items-center gap-1 mt-2 font-medium">
                          <User className="w-3 h-3 text-amber-400" /> {c.doctor.full_name}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleOtherYearEnrollment(c)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer disabled:opacity-50 ${
                          isEnrolled
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-red-500/15 hover:border-red-500/40 hover:text-red-300'
                            : 'bg-[var(--blue-glow)]/15 border-[var(--blue-border)]/60 text-white hover:bg-[var(--blue-glow)]/30'
                        }`}
                      >
                        {isEnrolled ? (
                          <>
                            <MinusCircle className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Updating...' : 'Enrolled'}</span>
                          </>
                        ) : (
                          <>
                            <PlusCircle className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Enrolling...' : 'Enroll'}</span>
                          </>
                        )}
                      </button>

                      <Link
                        href={`/courses/${c.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-primary)]/80 border border-slate-700 hover:border-[var(--blue-border)] text-[11px] font-semibold text-slate-200 hover:text-white transition"
                      >
                        Open <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
