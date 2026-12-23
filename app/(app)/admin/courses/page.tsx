'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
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
import { SemestersManagerTab } from '@/components/admin/SemestersManagerTab'
import { CourseContentManager } from '@/components/admin/CourseContentManager'
import type { CourseLevel } from '@/types/database.types'
import {
  createCourseAction,
  updateCourseAction,
  deleteCourseAction,
} from '../courseActions'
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
  Clock,
} from 'lucide-react'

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

type AdminCoursesTab = 'courses' | 'semesters'
type StatusFilter = 'all' | 'active' | 'inactive'

function AdminCoursesWorkspace() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const activeTab: AdminCoursesTab =
    searchParams.get('tab') === 'semesters' ? 'semesters' : 'courses'

  const [courses, setCourses] = useState<CourseItem[]>([])
  const [levels, setLevels] = useState<AcademicLevelOption[]>([])
  const [semesters, setSemesters] = useState<AcademicSemesterOption[]>([])
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [loading, setLoading] = useState(true)

  // Compact Filter State (Courses View)
  const [search, setSearch] = useState('')
  const [filterLevelId, setFilterLevelId] = useState('')
  const [filterSemId, setFilterSemId] = useState('')
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('all')

  // Row quick toggle state
  const [togglingCourseId, setTogglingCourseId] = useState<string | null>(null)

  // Course Modal State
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

  const switchTab = (nextTab: AdminCoursesTab) => {
    router.replace(
      nextTab === 'semesters' ? '/admin/courses?tab=semesters' : '/admin/courses',
      { scroll: false }
    )
  }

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

  const hasUnassignedCourses = useMemo(
    () => courses.some((c) => !c.semester_id || !c.semester?.level_id),
    [courses]
  )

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

  const openCreateModal = () => {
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
      filterSemId && semesters.some((s) => s.id === filterSemId) ? filterSemId : ''
    const semFromFilter = semesters.find((s) => s.id === targetSemId)

    const resolvedLevelId =
      semFromFilter?.level_id ||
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

  return (
    <div className="space-y-6 animate-fadeIn">
      <Link
        href="/admin"
        className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-[var(--blue-glow)] transition"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Admin Console
      </Link>

      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-wide flex items-center gap-2">
            <BookOpen className="w-8 h-8 text-[var(--blue-glow)]" /> Courses &{' '}
            <span className="glow-heading">Semesters</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Manage courses, academic year assignments, semesters, and enrollment modes from one workspace.
          </p>
        </div>
      </div>

      {/* View Switcher Tabs */}
      <div className="flex border-b border-slate-700/60 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => switchTab('courses')}
          className={`flex items-center gap-2 px-6 py-3 font-semibold text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'courses'
              ? 'text-[var(--blue-glow)] border-b-2 border-[var(--blue-glow)] bg-[var(--bg-primary)]/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
          }`}
        >
          <BookOpen className="w-4 h-4" /> Courses
        </button>

        <button
          type="button"
          onClick={() => switchTab('semesters')}
          className={`flex items-center gap-2 px-6 py-3 font-semibold text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'semesters'
              ? 'text-[var(--blue-glow)] border-b-2 border-[var(--blue-glow)] bg-[var(--bg-primary)]/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
          }`}
        >
          <Clock className="w-4 h-4" /> Semesters & Enrollment
        </button>
      </div>

      {/* View 1: Courses Management */}
      {activeTab === 'courses' && (
        <div className="space-y-5 animate-fadeIn">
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

          {/* Compact Filter & Primary Action Bar */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-3 flex-1">
              <div className="relative lg:w-64">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search title, code, doctor..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-[var(--bg-primary)]/40 backdrop-blur-md border border-[var(--blue-border)]/40 rounded-lg pl-10 pr-4 py-2 text-xs text-white placeholder-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--blue-border)]"
                />
              </div>

              <select
                aria-label="Filter by academic year"
                value={filterLevelId}
                onChange={(e) => handleSelectYearFilter(e.target.value)}
                className="bg-[var(--bg-primary)]/60 border border-[var(--blue-border)]/40 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[var(--blue-border)]"
              >
                <option value="">All Years ({courses.length})</option>
                {levels.map((lvl) => (
                  <option key={lvl.id} value={lvl.id}>
                    {lvl.name} (Y{lvl.level_number})
                  </option>
                ))}
                {hasUnassignedCourses && <option value="__unassigned__">Unassigned</option>}
              </select>

              <select
                aria-label="Filter by semester"
                value={filterSemId}
                onChange={(e) => setFilterSemId(e.target.value)}
                disabled={filterLevelId === '__unassigned__'}
                className="bg-[var(--bg-primary)]/60 border border-[var(--blue-border)]/40 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[var(--blue-border)] disabled:opacity-50"
              >
                <option value="">All Semesters</option>
                {visibleSemesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {filterLevelId ? s.name : `${s.level?.name || 'Level'} · ${s.name}`}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by visibility status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as StatusFilter)}
                className="bg-[var(--bg-primary)]/60 border border-[var(--blue-border)]/40 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[var(--blue-border)]"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Hidden Only</option>
              </select>
            </div>

            <Button onClick={openCreateModal} className="text-xs shrink-0 self-start lg:self-auto">
              <PlusCircle className="w-4 h-4" /> Create Course
            </Button>
          </div>

          {/* Courses View: Mobile Cards + Desktop Table */}
          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : filteredCourses.length === 0 ? (
            <div className="lms-card p-8 text-center text-xs text-slate-400">
              No courses match the selected filters.
            </div>
          ) : (
            <>
              {/* Mobile Cards View */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {filteredCourses.map((c) => (
                  <div key={c.id} className="lms-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {c.code && <Badge variant="blue">{c.code}</Badge>}
                          <span className="text-[10px] text-slate-400">
                            {c.category || 'General CS'}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-white truncate">{c.title}</h3>
                      </div>

                      <button
                        type="button"
                        disabled={togglingCourseId === c.id}
                        onClick={() => handleQuickToggleActive(c)}
                        title="Click to toggle course visibility"
                        className="shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {c.is_active ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/30 text-[10px] font-bold">
                            <Check className="w-3 h-3" /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-300 bg-slate-800 px-2.5 py-1 rounded-full border border-slate-700 text-[10px] font-bold">
                            <X className="w-3 h-3" /> Hidden
                          </span>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                      <span>
                        {c.semester?.level?.name ||
                          (c.academic_year ? `Year ${c.academic_year}` : 'Unassigned')}
                        {c.semester?.name ? ` • ${c.semester.name}` : ''}
                      </span>
                      <span className="flex items-center gap-1 text-slate-400">
                        <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        {c.doctor?.full_name || 'Dr. Unassigned'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
                      <div className="flex gap-1.5 flex-wrap">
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

                      <div className="flex items-center gap-1.5 shrink-0">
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
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop / Tablet Table View */}
              <div className="hidden md:block lms-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-[var(--bg-primary)]/70 backdrop-blur-md text-[var(--blue-glow)] uppercase font-semibold border-b border-[var(--blue-border)]/40">
                      <tr>
                        <th className="p-4">Code</th>
                        <th className="p-4">Title &amp; Category</th>
                        <th className="p-4">Level &amp; Semester</th>
                        <th className="p-4">Assigned Doctor</th>
                        <th className="p-4 text-center">Status</th>
                        <th className="p-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {filteredCourses.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-800/40 transition">
                          <td className="p-4 font-mono font-bold text-white whitespace-nowrap">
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
                          <td className="p-4 whitespace-nowrap">
                            <p className="font-semibold text-slate-200">
                              {c.semester?.level?.name ||
                                (c.academic_year ? `Year ${c.academic_year}` : 'Unassigned')}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {c.semester?.name || 'No Semester'}
                            </p>
                          </td>
                          <td className="p-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 font-medium text-slate-200">
                              <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>{c.doctor?.full_name || 'Dr. Unassigned'}</span>
                            </div>
                          </td>
                          <td className="p-4 text-center whitespace-nowrap">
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
                          <td className="p-4 text-right whitespace-nowrap">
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
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          <Modal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            title={editingCourse ? `Edit Course (${editingCourse.title})` : 'Create New Course'}
            footer={
              <>
                <Button variant="secondary" type="button" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" form="admin-course-form" isLoading={submitting}>
                  {editingCourse ? 'Update Course' : 'Publish Course'}
                </Button>
              </>
            }
          >
            <form id="admin-course-form" onSubmit={handleSaveCourse} className="space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-400 text-xs font-medium">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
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
                  className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[var(--blue-border)]"
                />
              </div>

              {/* Year & Semester Selection inside Add/Edit Course Modal */}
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
                  className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-[var(--blue-border)]"
                >
                  <option value="">-- Select Doctor --</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name || d.email} ({d.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-[var(--blue-border)]"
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

              {/* Course Components & Visibility Toggles */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-primary)]/40 border border-[var(--blue-border)]/40 space-y-3">
                <p className="text-xs font-bold text-white uppercase tracking-wider">
                  Course Components &amp; Visibility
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
            </form>
          </Modal>

          <Modal
            isOpen={!!managingContentCourseId}
            onClose={() => setManagingContentCourseId(null)}
            title="Manage Course Content"
            maxWidth="max-w-4xl"
          >
            {managingContentCourseId && (
              <CourseContentManager courseId={managingContentCourseId} />
            )}
          </Modal>
        </div>
      )}

      {/* View 2: Semesters & Enrollment Management (Separate View Tab) */}
      {activeTab === 'semesters' && (
        <div className="pt-1">
          <SemestersManagerTab onSemestersChange={loadData} />
        </div>
      )}
    </div>
  )
}

export default function AdminCoursesPage() {
  return (
    <RoleGuard allowedRoles={['admin']}>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <AdminCoursesWorkspace />
      </Suspense>
    </RoleGuard>
  )
}
