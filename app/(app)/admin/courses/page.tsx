'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { RoleGuard } from '@/components/auth/RoleGuard'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import {
  CourseYearSemesterSelector,
  type AcademicLevelOption,
  type AcademicSemesterOption,
} from '@/components/courses/CourseYearSemesterControls'
import type { CourseLevel, EnrollmentMode } from '@/types/database.types'
import {
  createCourseAction,
  updateCourseAction,
  deleteCourseAction,
} from '../courseActions'
import { toggleSemesterModeAction } from '../semesterActions'
import {
  BookOpen,
  PlusCircle,
  Edit2,
  Trash2,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  User,
  Search,
  Check,
  X,
  Calendar,
  GraduationCap,
  Layers,
  Clock,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react'
import { CourseContentManager } from '@/components/admin/CourseContentManager'

interface Doctor {
  id: string
  full_name: string | null
  email: string
  role: string
}

interface CourseItem {
  id: string
  title: string
  code: string | null
  description: string | null
  image_url: string | null
  thumbnail_url: string | null
  doctor_id: string | null
  semester_id: string | null
  academic_year: number | null
  semester_number?: number | null
  category: string | null
  level: CourseLevel
  is_active: boolean
  has_tutorial?: boolean
  has_lab?: boolean
  created_at: string
  semester?: AcademicSemesterOption | null
  doctor?: Doctor | null
}

type StatusFilter = 'all' | 'active' | 'inactive'

export default function AdminCoursesPage() {
  const [courses, setCourses] = useState<CourseItem[]>([])
  const [levels, setLevels] = useState<AcademicLevelOption[]>([])
  const [semesters, setSemesters] = useState<AcademicSemesterOption[]>([])
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [loading, setLoading] = useState(true)

  // Interactive Filters & Year/Semester Control State
  const [search, setSearch] = useState('')
  const [filterLevelId, setFilterLevelId] = useState('')
  const [filterSemId, setFilterSemId] = useState('')
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('all')

  // Row & quick-action loading flags
  const [togglingCourseId, setTogglingCourseId] = useState<string | null>(null)
  const [togglingSemesterId, setTogglingSemesterId] = useState<string | null>(null)

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null)
  const [titleInput, setTitleInput] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [descriptionInput, setDescriptionInput] = useState('')
  const [levelIdInput, setLevelIdInput] = useState('')
  const [semesterIdInput, setSemesterIdInput] = useState('')
  const [doctorIdInput, setDoctorIdInput] = useState('')
  const [categoryInput, setCategoryInput] = useState('Computer Science')
  const [levelInput, setLevelInput] = useState<CourseLevel>('beginner')
  const [imageUrlInput, setImageUrlInput] = useState('')
  const [isActiveInput, setIsActiveInput] = useState(true)
  const [hasTutorialInput, setHasTutorialInput] = useState(false)
  const [hasLabInput, setHasLabInput] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [managingContentCourseId, setManagingContentCourseId] = useState<string | null>(null)

  const supabase = useMemo(() => createClient(), [])

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text })
    setTimeout(() => setToastMsg(null), 4000)
  }, [])

  const fetchAllAdminCourseData = useCallback(async () => {
    const [coursesRes, levelsRes, semRes, doctorsRes] = await Promise.all([
      supabase
        .from('courses')
        .select(
          '*, semester:semesters(*, level:levels(*)), doctor:profiles!courses_doctor_id_fkey(id, full_name, email, role)'
        )
        .order('created_at', { ascending: false }),
      supabase.from('levels').select('*').order('level_number', { ascending: true }),
      supabase
        .from('semesters')
        .select('*, level:levels(*)')
        .order('semester_number', { ascending: true }),
      supabase
        .from('profiles')
        .select('id, full_name, email, role')
        .in('role', ['teacher', 'admin']),
    ])

    return {
      fetchedCourses: (coursesRes.data as unknown as CourseItem[]) || [],
      fetchedLevels: (levelsRes.data as unknown as AcademicLevelOption[]) || [],
      fetchedSemesters: (semRes.data as unknown as AcademicSemesterOption[]) || [],
      fetchedDoctors: (doctorsRes.data as Doctor[]) || [],
    }
  }, [supabase])

  const loadData = useCallback(async () => {
    setLoading(true)
    const { fetchedCourses, fetchedLevels, fetchedSemesters, fetchedDoctors } =
      await fetchAllAdminCourseData()
    setCourses(fetchedCourses)
    setLevels(fetchedLevels)
    setSemesters(fetchedSemesters)
    setDoctors(fetchedDoctors)
    setLoading(false)
  }, [fetchAllAdminCourseData])

  useEffect(() => {
    let active = true
    fetchAllAdminCourseData().then(
      ({ fetchedCourses, fetchedLevels, fetchedSemesters, fetchedDoctors }) => {
        if (!active) return
        setCourses(fetchedCourses)
        setLevels(fetchedLevels)
        setSemesters(fetchedSemesters)
        setDoctors(fetchedDoctors)
        setLoading(false)
      }
    )
    return () => {
      active = false
    }
  }, [fetchAllAdminCourseData])

  const courseCountsByLevel = useMemo(() => {
    const counts = new Map<string, number>()
    let unassigned = 0
    for (const c of courses) {
      const lvlId = c.semester?.level_id ?? c.semester?.level?.id
      if (lvlId) {
        counts.set(lvlId, (counts.get(lvlId) || 0) + 1)
      } else {
        unassigned++
      }
    }
    return { counts, unassigned }
  }, [courses])

  const courseCountsBySemester = useMemo(() => {
    const counts = new Map<string, number>()
    for (const c of courses) {
      if (c.semester_id) {
        counts.set(c.semester_id, (counts.get(c.semester_id) || 0) + 1)
      }
    }
    return counts
  }, [courses])

  const visibleSemesters = useMemo(() => {
    if (filterLevelId === '__unassigned__') return []
    const list = filterLevelId
      ? semesters.filter((s) => s.level_id === filterLevelId)
      : semesters
    return [...list].sort((a, b) => {
      const lvlDiff = (a.level?.level_number ?? 99) - (b.level?.level_number ?? 99)
      if (lvlDiff !== 0) return lvlDiff
      return a.semester_number - b.semester_number
    })
  }, [filterLevelId, semesters])

  const activeFilterLevel = useMemo(
    () => levels.find((l) => l.id === filterLevelId) ?? null,
    [levels, filterLevelId]
  )

  const activeFilterSemester = useMemo(
    () => semesters.find((s) => s.id === filterSemId) ?? null,
    [semesters, filterSemId]
  )

  const filteredCourses = useMemo(() => {
    let result = courses

    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.code && c.code.toLowerCase().includes(q)) ||
          (c.doctor?.full_name && c.doctor.full_name.toLowerCase().includes(q))
      )
    }

    if (filterLevelId === '__unassigned__') {
      result = result.filter((c) => !c.semester_id || !c.semester?.level_id)
    } else if (filterLevelId) {
      result = result.filter(
        (c) => (c.semester?.level_id ?? c.semester?.level?.id) === filterLevelId
      )
    }

    if (filterSemId) {
      result = result.filter((c) => c.semester_id === filterSemId)
    }

    if (filterStatus === 'active') {
      result = result.filter((c) => c.is_active)
    } else if (filterStatus === 'inactive') {
      result = result.filter((c) => !c.is_active)
    }

    return result
  }, [search, filterLevelId, filterSemId, filterStatus, courses])

  const handleSelectYearFilter = (nextLevelId: string) => {
    setFilterLevelId(nextLevelId)
    if (nextLevelId === '__unassigned__' || nextLevelId === '') {
      setFilterSemId('')
      return
    }
    if (filterSemId) {
      const currentSem = semesters.find((s) => s.id === filterSemId)
      if (!currentSem || currentSem.level_id !== nextLevelId) {
        setFilterSemId('')
      }
    }
  }

  const openCreateModal = (presetLevelId?: string, presetSemesterId?: string) => {
    setEditingCourse(null)
    setTitleInput('')
    setCodeInput('')
    setDescriptionInput('')
    setCategoryInput('Computer Science')
    setLevelInput('beginner')
    setImageUrlInput('')
    setIsActiveInput(true)
    setHasTutorialInput(false)
    setHasLabInput(false)

    const targetSemId =
      presetSemesterId ||
      (filterSemId && semesters.some((s) => s.id === filterSemId) ? filterSemId : '')
    const semFromPreset = semesters.find((s) => s.id === targetSemId)

    const resolvedLevelId =
      semFromPreset?.level_id ||
      presetLevelId ||
      (filterLevelId && filterLevelId !== '__unassigned__' ? filterLevelId : '') ||
      levels[0]?.id ||
      ''

    const resolvedSemesterId =
      targetSemId ||
      semesters.find((s) => s.level_id === resolvedLevelId)?.id ||
      semesters[0]?.id ||
      ''

    setLevelIdInput(resolvedLevelId)
    setSemesterIdInput(resolvedSemesterId)
    setDoctorIdInput(doctors[0]?.id ?? '')
    setFormError(null)
    setIsModalOpen(true)
  }

  const openEditModal = (c: CourseItem) => {
    setEditingCourse(c)
    setTitleInput(c.title)
    setCodeInput(c.code || '')
    setDescriptionInput(c.description || '')
    setCategoryInput(c.category || 'Computer Science')
    setLevelInput(c.level || 'beginner')
    setImageUrlInput(c.image_url || c.thumbnail_url || '')
    setIsActiveInput(c.is_active)
    setHasTutorialInput(!!c.has_tutorial)
    setHasLabInput(!!c.has_lab)
    const courseLevelId =
      c.semester?.level_id ||
      c.semester?.level?.id ||
      levels.find((l) => l.level_number === c.academic_year)?.id ||
      levels[0]?.id ||
      ''
    setLevelIdInput(courseLevelId)
    setSemesterIdInput(c.semester_id || '')
    setDoctorIdInput(c.doctor_id || '')
    setFormError(null)
    setIsModalOpen(true)
  }

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!titleInput.trim()) {
      setFormError('Course Title is required')
      return
    }

    const chosenSemester = semesters.find((s) => s.id === semesterIdInput) ?? null
    const chosenLevel =
      levels.find((l) => l.id === (chosenSemester?.level_id || levelIdInput)) ?? null

    setSubmitting(true)
    setFormError(null)

    const payload = {
      title: titleInput.trim(),
      code: codeInput.trim() || null,
      description: descriptionInput.trim() || null,
      semester_id: semesterIdInput || null,
      academic_year: chosenLevel?.level_number ?? null,
      semester: chosenSemester?.semester_number ?? null,
      doctor_id: doctorIdInput || null,
      teacher_id: doctorIdInput || null,
      category: categoryInput.trim() || null,
      level: levelInput,
      image_url: imageUrlInput.trim() || null,
      thumbnail_url: imageUrlInput.trim() || null,
      is_active: isActiveInput,
      has_tutorial: hasTutorialInput,
      has_lab: hasLabInput,
    }

    try {
      if (editingCourse) {
        await updateCourseAction(editingCourse.id, payload)
      } else {
        await createCourseAction(payload)
      }
      setIsModalOpen(false)
      showToast(
        'success',
        editingCourse ? 'Course updated successfully!' : 'Course published successfully!'
      )
      await loadData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Operation failed.'
      setFormError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleQuickToggleActive = async (c: CourseItem) => {
    setTogglingCourseId(c.id)
    const nextActive = !c.is_active
    try {
      await updateCourseAction(c.id, { is_active: nextActive })
      setCourses((prev) =>
        prev.map((item) => (item.id === c.id ? { ...item, is_active: nextActive } : item))
      )
      showToast(
        'success',
        `"${c.title}" is now ${nextActive ? 'Active & Visible' : 'Hidden'}.`
      )
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update course status.'
      showToast('error', msg)
    } finally {
      setTogglingCourseId(null)
    }
  }

  const handleQuickToggleSemesterMode = async (sem: AcademicSemesterOption) => {
    const currentMode: EnrollmentMode = sem.enrollment_mode ?? 'Automatic'
    const nextMode: EnrollmentMode = currentMode === 'Automatic' ? 'Manual' : 'Automatic'
    setTogglingSemesterId(sem.id)
    try {
      await toggleSemesterModeAction(sem.id, nextMode)
      setSemesters((prev) =>
        prev.map((item) =>
          item.id === sem.id ? { ...item, enrollment_mode: nextMode } : item
        )
      )
      showToast(
        'success',
        `${sem.level?.name || ''} — ${sem.name} switched to ${nextMode} enrollment.`
      )
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to toggle enrollment mode.'
      showToast('error', msg)
    } finally {
      setTogglingSemesterId(null)
    }
  }

  const handleDeleteCourse = async (id: string, title: string) => {
    if (!confirm(`Are you sure you want to delete course "${title}"?`)) return
    try {
      await deleteCourseAction(id)
      showToast('success', `Course "${title}" deleted.`)
      await loadData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete course.'
      showToast('error', msg)
    }
  }

  const createButtonLabel = activeFilterSemester
    ? `Add to ${activeFilterLevel?.name ? `${activeFilterLevel.name} · ` : ''}${activeFilterSemester.name}`
    : activeFilterLevel
    ? `Add to ${activeFilterLevel.name}`
    : 'Create Course'

  return (
    <RoleGuard allowedRoles={['admin']}>
      <div className="space-y-6 animate-fadeIn">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-[var(--blue-glow)] transition"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Admin Console
        </Link>

        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-wide flex items-center gap-2">
              <BookOpen className="w-8 h-8 text-[var(--blue-glow)]" /> Course{' '}
              <span className="glow-heading">Management</span>
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Control academic years, semesters, course creation, and course visibility from one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/admin/academic-structure"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[var(--bg-secondary)]/80 border border-[var(--blue-border)]/40 text-slate-200 hover:text-white hover:border-[var(--blue-border)] transition"
            >
              <Layers className="w-3.5 h-3.5 text-[var(--blue-glow)]" /> Years & Rules
            </Link>
            <Link
              href="/admin/semesters"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[var(--bg-secondary)]/80 border border-[var(--blue-border)]/40 text-slate-200 hover:text-white hover:border-[var(--blue-border)] transition"
            >
              <Clock className="w-3.5 h-3.5 text-amber-400" /> Semesters
            </Link>
            <Button onClick={() => openCreateModal()} className="text-xs shrink-0">
              <PlusCircle className="w-4 h-4" /> {createButtonLabel}
            </Button>
          </div>
        </div>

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

        {/* Interactive Academic Year, Semester, Status & Search Controls */}
        <div className="lms-card p-4 sm:p-5 space-y-4">
          {/* 1. Academic Year Control Buttons */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                <GraduationCap className="w-4 h-4 text-[var(--blue-glow)]" /> Academic Year Controls
              </span>
              {activeFilterLevel && (
                <button
                  type="button"
                  onClick={() => openCreateModal(activeFilterLevel.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--blue-glow)] hover:text-white transition cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Quick Add to {activeFilterLevel.name}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSelectYearFilter('')}
                aria-pressed={filterLevelId === ''}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  filterLevelId === ''
                    ? 'bg-[var(--blue-glow)]/20 text-white border-[var(--blue-glow)] shadow-[0_0_12px_rgba(30,144,255,0.28)]'
                    : 'bg-[var(--bg-primary)]/50 text-slate-300 border-slate-700/80 hover:border-[var(--blue-border)]/60 hover:text-white'
                }`}
              >
                All Years
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800/90 text-slate-300">
                  {courses.length}
                </span>
              </button>

              {levels.map((lvl) => {
                const count = courseCountsByLevel.counts.get(lvl.id) || 0
                const selected = filterLevelId === lvl.id
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => handleSelectYearFilter(lvl.id)}
                    aria-pressed={selected}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      selected
                        ? 'bg-[var(--blue-glow)]/20 text-white border-[var(--blue-glow)] shadow-[0_0_12px_rgba(30,144,255,0.28)]'
                        : 'bg-[var(--bg-primary)]/50 text-slate-300 border-slate-700/80 hover:border-[var(--blue-border)]/60 hover:text-white'
                    }`}
                  >
                    <span>{lvl.name}</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800/90 text-slate-300">
                      {count}
                    </span>
                  </button>
                )
              })}

              {courseCountsByLevel.unassigned > 0 && (
                <button
                  type="button"
                  onClick={() => handleSelectYearFilter('__unassigned__')}
                  aria-pressed={filterLevelId === '__unassigned__'}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    filterLevelId === '__unassigned__'
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400'
                      : 'bg-[var(--bg-primary)]/50 text-amber-300/80 border-slate-700/80 hover:border-amber-500/50'
                  }`}
                >
                  Unassigned
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800/90 text-amber-200">
                    {courseCountsByLevel.unassigned}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* 2. Semester & Enrollment Mode Control Buttons */}
          {visibleSemesters.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  <Clock className="w-3.5 h-3.5 text-amber-400" /> Semester Controls
                </span>

                {activeFilterSemester && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={togglingSemesterId === activeFilterSemester.id}
                      onClick={() => handleQuickToggleSemesterMode(activeFilterSemester)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                        activeFilterSemester.enrollment_mode === 'Automatic'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                      }`}
                      title="Click to switch between Automatic and Manual enrollment"
                    >
                      {activeFilterSemester.enrollment_mode === 'Automatic' ? (
                        <ToggleRight className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <ToggleLeft className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      Mode: {activeFilterSemester.enrollment_mode || 'Automatic'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        openCreateModal(activeFilterSemester.level_id, activeFilterSemester.id)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--red-action)]/15 border border-[var(--red-action)]/40 text-[11px] font-semibold text-white hover:bg-[var(--red-action)]/25 transition cursor-pointer"
                    >
                      <PlusCircle className="w-3 h-3 text-[var(--red-glow)]" /> Add Course Here
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFilterSemId('')}
                  aria-pressed={filterSemId === ''}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    filterSemId === ''
                      ? 'bg-[var(--red-action)]/20 text-white border-[var(--red-action)] shadow-[0_0_10px_rgba(255,40,40,0.25)]'
                      : 'bg-[var(--bg-primary)]/50 text-slate-300 border-slate-700/80 hover:border-[var(--blue-border)]/60 hover:text-white'
                  }`}
                >
                  All Semesters
                </button>

                {visibleSemesters.map((s) => {
                  const selected = filterSemId === s.id
                  const count = courseCountsBySemester.get(s.id) || 0
                  const label = filterLevelId
                    ? s.name
                    : `${s.level?.name || 'Level'} · ${s.name}`
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setFilterSemId(s.id)}
                      aria-pressed={selected}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        selected
                          ? 'bg-[var(--red-action)]/20 text-white border-[var(--red-action)] shadow-[0_0_10px_rgba(255,40,40,0.25)]'
                          : 'bg-[var(--bg-primary)]/50 text-slate-300 border-slate-700/80 hover:border-[var(--blue-border)]/60 hover:text-white'
                      }`}
                    >
                      <span>{label}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800/90 text-slate-300">
                        {count}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* 3. Search & Visibility Filter Buttons */}
          <div className="pt-3 border-t border-slate-800/80 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search by title, code, doctor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-[var(--bg-primary)]/40 backdrop-blur-md border border-[var(--blue-border)]/40 rounded-lg pl-10 pr-4 py-2 text-xs text-white placeholder-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--blue-border)]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-1">
                Visibility:
              </span>
              {(['all', 'active', 'inactive'] as StatusFilter[]).map((statusKey) => {
                const selected = filterStatus === statusKey
                const label =
                  statusKey === 'all' ? 'All' : statusKey === 'active' ? 'Active' : 'Hidden'
                return (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => setFilterStatus(statusKey)}
                    aria-pressed={selected}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      selected
                        ? 'bg-[var(--blue-glow)]/20 text-white border-[var(--blue-glow)]'
                        : 'bg-[var(--bg-primary)]/40 text-slate-400 border-slate-700/80 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Courses Table */}
        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <div className="lms-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-[var(--bg-primary)]/70 backdrop-blur-md text-[var(--blue-glow)] uppercase font-semibold border-b border-[var(--blue-border)]/40">
                  <tr>
                    <th className="p-4">Code</th>
                    <th className="p-4">Title & Category</th>
                    <th className="p-4">Level & Semester</th>
                    <th className="p-4">Assigned Doctor</th>
                    <th className="p-4 text-center">Status (Quick Toggle)</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredCourses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400 space-y-3">
                        <p>No courses match the selected filters.</p>
                        <Button
                          type="button"
                          onClick={() => openCreateModal()}
                          className="text-xs mx-auto"
                        >
                          <PlusCircle className="w-4 h-4" /> {createButtonLabel}
                        </Button>
                      </td>
                    </tr>
                  ) : (
                    filteredCourses.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-800/40 transition">
                        <td className="p-4 font-mono font-bold text-white">
                          {c.code ? <Badge variant="blue">{c.code}</Badge> : '—'}
                        </td>
                        <td className="p-4">
                          <p className="font-bold text-white text-sm">{c.title}</p>
                          <p className="text-[10px] text-slate-400">
                            {c.category || 'General CS'}
                          </p>
                          <div className="flex gap-1.5 mt-1">
                            {c.has_tutorial && (
                              <span className="text-[9px] font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30">
                                Tutorial (🎓)
                              </span>
                            )}
                            {c.has_lab && (
                              <span className="text-[9px] font-bold text-cyan-300 bg-cyan-500/10 px-1.5 py-0.5 rounded border border-cyan-500/30">
                                Lab (💻)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-4">
                          <p className="font-semibold text-slate-200">
                            {c.semester?.level?.name ||
                              (c.academic_year ? `Year ${c.academic_year}` : 'Unassigned')}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {c.semester?.name || 'No Semester'}
                          </p>
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-1.5 font-medium text-slate-200">
                            <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>{c.doctor?.full_name || 'Dr. Unassigned'}</span>
                          </div>
                        </td>
                        <td className="p-4 text-center">
                          <button
                            type="button"
                            disabled={togglingCourseId === c.id}
                            onClick={() => handleQuickToggleActive(c)}
                            title="Click to toggle course visibility"
                            className="inline-flex items-center focus:outline-none cursor-pointer disabled:opacity-50"
                          >
                            {c.is_active ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 rounded-full border border-emerald-500/30 text-[10px] font-bold transition">
                                <Check className="w-3 h-3" /> Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-300 bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-full border border-slate-700 text-[10px] font-bold transition">
                                <X className="w-3 h-3" /> Hidden
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setManagingContentCourseId(c.id)}
                              className="p-1.5 rounded-lg text-[var(--blue-glow)] hover:text-white hover:bg-[var(--blue-glow)]/20 transition cursor-pointer"
                              title="Manage Content"
                            >
                              <Calendar className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(c)}
                              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                              title="Edit Course"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCourse(c.id, c.title)}
                              className="p-1.5 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-500/20 transition cursor-pointer"
                              title="Delete Course"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={editingCourse ? `Edit Course (${editingCourse.title})` : 'Create New Course'}
        >
          <form onSubmit={handleSaveCourse} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            {formError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-400 text-xs font-medium">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Input
                  label="Course Title"
                  required
                  placeholder="e.g. Data Structures & Algorithms"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                />
              </div>

              <Input
                label="Course Code"
                placeholder="e.g. CS201"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                Description
              </label>
              <textarea
                rows={3}
                placeholder="Detailed summary of course objectives..."
                value={descriptionInput}
                onChange={(e) => setDescriptionInput(e.target.value)}
                className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[var(--blue-border)]"
              />
            </div>

            {/* Year & Semester Control Buttons inside Modal */}
            <CourseYearSemesterSelector
              levels={levels}
              semesters={semesters}
              selectedLevelId={levelIdInput}
              selectedSemesterId={semesterIdInput}
              onSelectLevel={(nextLevelId, defaultSemId) => {
                setLevelIdInput(nextLevelId)
                setSemesterIdInput(defaultSemId)
              }}
              onSelectSemester={(nextSemId) => setSemesterIdInput(nextSemId)}
            />

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                Assign Doctor / Teacher
              </label>
              <select
                value={doctorIdInput}
                onChange={(e) => setDoctorIdInput(e.target.value)}
                className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-xs text-white focus:outline-none focus:border-[var(--blue-border)]"
              >
                <option value="">-- Select Doctor --</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name || d.email} ({d.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Input
                label="Category"
                placeholder="e.g. Computer Science"
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
              />

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                  Difficulty Level
                </label>
                <select
                  value={levelInput}
                  onChange={(e) => setLevelInput(e.target.value as CourseLevel)}
                  className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-xs text-white focus:outline-none focus:border-[var(--blue-border)]"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
            </div>

            <Input
              label="Image URL (Optional)"
              placeholder="https://images.unsplash.com/..."
              value={imageUrlInput}
              onChange={(e) => setImageUrlInput(e.target.value)}
            />

            {/* Course Components & Status Toggle Buttons */}
            <div className="p-3.5 rounded-xl bg-[var(--bg-primary)]/40 border border-[var(--blue-border)]/40 space-y-3">
              <p className="text-xs font-bold text-white uppercase tracking-wider">
                Course Components & Visibility Controls
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setHasTutorialInput((prev) => !prev)}
                  aria-pressed={hasTutorialInput}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    hasTutorialInput
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/70'
                      : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80 hover:text-white'
                  }`}
                >
                  {hasTutorialInput && <Check className="w-3.5 h-3.5 text-amber-300" />}
                  Tutorial (🎓)
                </button>

                <button
                  type="button"
                  onClick={() => setHasLabInput((prev) => !prev)}
                  aria-pressed={hasLabInput}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    hasLabInput
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/70'
                      : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80 hover:text-white'
                  }`}
                >
                  {hasLabInput && <Check className="w-3.5 h-3.5 text-cyan-300" />}
                  Lab (💻)
                </button>

                <button
                  type="button"
                  onClick={() => setIsActiveInput((prev) => !prev)}
                  aria-pressed={isActiveInput}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    isActiveInput
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/70'
                      : 'bg-slate-800 text-slate-300 border-slate-600'
                  }`}
                >
                  {isActiveInput ? (
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                  ) : (
                    <X className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  {isActiveInput ? 'Active & Visible' : 'Hidden (Draft)'}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-700/60">
              <Button variant="secondary" type="button" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={submitting}>
                {editingCourse ? 'Update Course' : 'Publish Course'}
              </Button>
            </div>
          </form>
        </Modal>

        <Modal
          isOpen={!!managingContentCourseId}
          onClose={() => setManagingContentCourseId(null)}
          title="Manage Course Content"
          maxWidth="max-w-4xl"
        >
          {managingContentCourseId && <CourseContentManager courseId={managingContentCourseId} />}
        </Modal>
      </div>
    </RoleGuard>
  )
}
