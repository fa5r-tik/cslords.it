'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { CourseGrid } from '@/components/courses/CourseGrid'
import { CourseFilters } from '@/components/courses/CourseFilters'
import {
  CourseYearSemesterSelector,
  type AcademicLevelOption,
  type AcademicSemesterOption,
} from '@/components/courses/CourseYearSemesterControls'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { CourseLevel, UserRole } from '@/types/database.types'
import { PlusCircle, SlidersHorizontal, GraduationCap, Check } from 'lucide-react'

interface CatalogCourseItem {
  id: string
  title: string
  code?: string | null
  description: string | null
  thumbnail_url: string | null
  category: string | null
  level: CourseLevel
  department?: string | null
  academic_year?: number | null
  semester?: number | null
  semester_id?: string | null
  created_at?: string
  teacher?: { full_name: string | null } | null
  doctor?: { full_name: string | null } | null
  semester_info?: {
    level_id?: string | null
    semester_number?: number | null
    level?: { id: string; name: string; level_number: number } | null
  } | null
  enrolled?: boolean
  progress?: number
}

export default function CoursesPage() {
  const [courses, setCourses] = useState<CatalogCourseItem[]>([])
  const [academicLevels, setAcademicLevels] = useState<AcademicLevelOption[]>([])
  const [academicSemesters, setAcademicSemesters] = useState<AcademicSemesterOption[]>([])
  const [yearFilter, setYearFilter] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [level, setLevel] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [role, setRole] = useState<UserRole>('student')
  const [userId, setUserId] = useState<string | null>(null)

  // Create Course Modal State
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newCode, setNewCode] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newLevel, setNewLevel] = useState<CourseLevel>('beginner')
  const [newDepartment, setNewDepartment] = useState('Computer Science')
  const [selectedLevelId, setSelectedLevelId] = useState('')
  const [selectedSemesterId, setSelectedSemesterId] = useState('')
  const [newAcademicYear, setNewAcademicYear] = useState<number>(1)
  const [newSemester, setNewSemester] = useState<number>(1)
  const [newThumbnailUrl, setNewThumbnailUrl] = useState('')
  const [newHasTutorial, setNewHasTutorial] = useState(false)
  const [newHasLab, setNewHasLab] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const supabase = useMemo(() => createClient(), [])

  const fetchCoursesPayload = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    let currentRole: UserRole = 'student'

    if (user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, department, academic_year, semester, level_id')
        .eq('id', user.id)
        .single()

      if (profile) {
        currentRole = profile.role
      }
    }

    let enrolledCourseIds: string[] = []
    if (user) {
      const { data: scRows } = await supabase
        .from('student_courses')
        .select('course_id')
        .eq('student_id', user.id)

      enrolledCourseIds = (scRows || []).map((r) => r.course_id)
    }

    if (currentRole === 'student' || enrolledCourseIds.length > 0) {
      if (enrolledCourseIds.length === 0) {
        return {
          uid: user?.id ?? null,
          currentRole,
          list: [] as CatalogCourseItem[],
          cats: [] as string[],
          fetchedLevels: [] as AcademicLevelOption[],
          fetchedSemesters: [] as AcademicSemesterOption[],
        }
      }

      const { data: coursesData } = await supabase
        .from('courses')
        .select(`
          id,
          title,
          description,
          thumbnail_url,
          category,
          level,
          created_at,
          code,
          semester_id,
          is_active,
          teacher:profiles!courses_teacher_id_fkey(full_name),
          doctor:profiles!courses_doctor_id_fkey(full_name)
        `)
        .in('id', enrolledCourseIds)
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      const enrolled = ((coursesData as unknown as CatalogCourseItem[]) || []).map((c) => ({
        ...c,
        enrolled: true,
        progress: 0,
      }))

      const cats = Array.from(
        new Set(enrolled.map((c) => c.category).filter((v): v is string => Boolean(v)))
      )

      return {
        uid: user?.id ?? null,
        currentRole,
        list: enrolled,
        cats,
        fetchedLevels: [] as AcademicLevelOption[],
        fetchedSemesters: [] as AcademicSemesterOption[],
      }
    }

    const [coursesRes, levelsRes, semRes] = await Promise.all([
      supabase
        .from('courses')
        .select(`
          id,
          title,
          code,
          description,
          thumbnail_url,
          category,
          level,
          department,
          academic_year,
          semester,
          semester_id,
          created_at,
          teacher:profiles!courses_teacher_id_fkey(full_name),
          semester_info:semesters(level_id, semester_number, level:levels(id, name, level_number))
        `)
        .order('created_at', { ascending: false }),
      supabase.from('levels').select('*').order('level_number', { ascending: true }),
      supabase
        .from('semesters')
        .select('*, level:levels(*)')
        .order('semester_number', { ascending: true }),
    ])

    const visibleCourses = ((coursesRes.data as unknown as CatalogCourseItem[]) || []).map((c) => ({
      ...c,
      enrolled: false,
      progress: undefined,
    }))

    const fetchedLevels = (levelsRes.data as AcademicLevelOption[]) || []
    const fetchedSemesters = (semRes.data as unknown as AcademicSemesterOption[]) || []
    const cats = Array.from(
      new Set(visibleCourses.map((c) => c.category).filter((v): v is string => Boolean(v)))
    )

    return {
      uid: user?.id ?? null,
      currentRole,
      list: visibleCourses,
      cats,
      fetchedLevels,
      fetchedSemesters,
    }
  }, [supabase])

  const applyFetchedPayload = useCallback(
    (payload: Awaited<ReturnType<typeof fetchCoursesPayload>>) => {
      setUserId(payload.uid)
      setRole(payload.currentRole)
      setCourses(payload.list)
      setCategories(payload.cats)
      if (payload.fetchedLevels.length > 0) {
        setAcademicLevels(payload.fetchedLevels)
        setAcademicSemesters(payload.fetchedSemesters)
      }
      setLoading(false)
    },
    []
  )

  const loadCourses = useCallback(async () => {
    setLoading(true)
    const payload = await fetchCoursesPayload()
    applyFetchedPayload(payload)
  }, [fetchCoursesPayload, applyFetchedPayload])

  useEffect(() => {
    let active = true
    fetchCoursesPayload().then((payload) => {
      if (!active) return
      applyFetchedPayload(payload)
    })
    return () => {
      active = false
    }
  }, [fetchCoursesPayload, applyFetchedPayload])

  const filteredCourses = useMemo(() => {
    let result = courses

    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.description?.toLowerCase().includes(q) ||
          c.teacher?.full_name?.toLowerCase().includes(q)
      )
    }

    if (category) {
      result = result.filter((c) => c.category === category)
    }

    if (level) {
      result = result.filter((c) => c.level === level)
    }

    if (yearFilter !== null) {
      result = result.filter(
        (c) =>
          c.academic_year === yearFilter ||
          c.semester_info?.level?.level_number === yearFilter
      )
    }

    return result
  }, [search, category, level, yearFilter, courses])

  const openCourseModal = () => {
    if (academicLevels.length > 0) {
      const preferredLvl =
        (yearFilter !== null
          ? academicLevels.find((l) => l.level_number === yearFilter)
          : undefined) || academicLevels[0]
      setSelectedLevelId(preferredLvl.id)
      setNewAcademicYear(preferredLvl.level_number)
      const firstSem = academicSemesters.find((s) => s.level_id === preferredLvl.id)
      setSelectedSemesterId(firstSem?.id || '')
      setNewSemester(firstSem?.semester_number || 1)
    } else if (yearFilter !== null) {
      setNewAcademicYear(yearFilter)
    }
    setModalError(null)
    setIsModalOpen(true)
  }

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim() || !newDescription.trim() || !userId) return

    setIsSubmitting(true)
    setModalError(null)

    const chosenSem = academicSemesters.find((s) => s.id === selectedSemesterId) ?? null
    const chosenLvl =
      academicLevels.find((l) => l.id === (chosenSem?.level_id || selectedLevelId)) ?? null

    const { error } = await supabase.from('courses').insert({
      title: newTitle.trim(),
      code: newCode.trim() || null,
      description: newDescription.trim(),
      category: newCategory.trim() || null,
      level: newLevel,
      department: newDepartment.trim() || null,
      semester_id: chosenSem?.id ?? null,
      academic_year: chosenLvl?.level_number ?? Number(newAcademicYear),
      semester: chosenSem?.semester_number ?? Number(newSemester),
      thumbnail_url: newThumbnailUrl.trim() || null,
      image_url: newThumbnailUrl.trim() || null,
      teacher_id: userId,
      doctor_id: userId,
      is_active: true,
      has_tutorial: newHasTutorial,
      has_lab: newHasLab,
    })

    setIsSubmitting(false)

    if (error) {
      setModalError(error.message)
    } else {
      setIsModalOpen(false)
      setNewTitle('')
      setNewCode('')
      setNewDescription('')
      setNewCategory('')
      setNewThumbnailUrl('')
      setNewHasTutorial(false)
      setNewHasLab(false)
      loadCourses()
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-wide">
            {role === 'student' ? (
              <>My <span className="glow-heading">Courses</span></>
            ) : (
              <>Course <span className="glow-heading">Catalog</span></>
            )}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {role === 'student'
              ? `Showing ${courses.length} course${courses.length !== 1 ? 's' : ''} you are currently enrolled in this semester.`
              : 'Browse and manage all platform courses.'}
          </p>
        </div>

        {(role === 'teacher' || role === 'admin') && (
          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            {role === 'admin' && (
              <Link
                href="/admin/courses"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[var(--bg-secondary)]/80 border border-[var(--blue-border)]/40 text-slate-200 hover:text-white hover:border-[var(--blue-border)] transition"
              >
                <SlidersHorizontal className="w-4 h-4 text-[var(--blue-glow)]" /> Full Course & Year Controls
              </Link>
            )}
            <Button
              onClick={openCourseModal}
              className="text-xs"
            >
              <PlusCircle className="w-4 h-4" /> Create Course
            </Button>
          </div>
        )}
      </div>

      {/* Quick Year Filter Buttons for Admins & Teachers */}
      {(role === 'teacher' || role === 'admin') && academicLevels.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[var(--bg-secondary)]/60 border border-[var(--blue-border)]/30">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider mr-1">
            <GraduationCap className="w-4 h-4 text-[var(--blue-glow)]" /> Filter Year:
          </span>
          <button
            type="button"
            onClick={() => setYearFilter(null)}
            aria-pressed={yearFilter === null}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              yearFilter === null
                ? 'bg-[var(--blue-glow)]/20 text-white border-[var(--blue-glow)]'
                : 'bg-[var(--bg-primary)]/50 text-slate-300 border-slate-700/80 hover:text-white'
            }`}
          >
            All Years
          </button>
          {academicLevels.map((lvl) => {
            const active = yearFilter === lvl.level_number
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setYearFilter(lvl.level_number)}
                aria-pressed={active}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  active
                    ? 'bg-[var(--blue-glow)]/20 text-white border-[var(--blue-glow)] shadow-[0_0_10px_rgba(30,144,255,0.25)]'
                    : 'bg-[var(--bg-primary)]/50 text-slate-300 border-slate-700/80 hover:text-white'
                }`}
              >
                {lvl.name}
              </button>
            )
          })}
        </div>
      )}

      <CourseFilters
        search={search}
        setSearch={setSearch}
        category={category}
        setCategory={setCategory}
        level={level}
        setLevel={setLevel}
        categories={categories}
      />

      <CourseGrid courses={filteredCourses} loading={loading} />

      {/* Create Course Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Create New Course"
      >
        <form onSubmit={handleCreateCourse} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          {modalError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-400 text-xs">
              {modalError}
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Input
                label="Course Title"
                required
                placeholder="e.g. Next.js Web Architecture"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </div>

            <Input
              label="Course Code"
              placeholder="e.g. CS201"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
              Description
            </label>
            <textarea
              rows={3}
              required
              placeholder="Provide a comprehensive summary of this course..."
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-3 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[var(--blue-border)] focus:ring-1 focus:ring-[var(--blue-border)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Category"
              placeholder="e.g. Web Development"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
            />

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                Difficulty Level
              </label>
              <select
                value={newLevel}
                onChange={(e) => setNewLevel(e.target.value as CourseLevel)}
                className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-xs text-white focus:outline-none focus:border-[var(--blue-border)]"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
          </div>

          {/* Academic Year & Semester Button Controls */}
          {academicLevels.length > 0 ? (
            <CourseYearSemesterSelector
              levels={academicLevels}
              semesters={academicSemesters}
              selectedLevelId={selectedLevelId}
              selectedSemesterId={selectedSemesterId}
              onSelectLevel={(nextLvlId, defaultSemId) => {
                setSelectedLevelId(nextLvlId)
                setSelectedSemesterId(defaultSemId)
                const lvlObj = academicLevels.find((l) => l.id === nextLvlId)
                if (lvlObj) setNewAcademicYear(lvlObj.level_number)
                const semObj = academicSemesters.find((s) => s.id === defaultSemId)
                if (semObj) setNewSemester(semObj.semester_number)
              }}
              onSelectSemester={(nextSemId) => {
                setSelectedSemesterId(nextSemId)
                const semObj = academicSemesters.find((s) => s.id === nextSemId)
                if (semObj) setNewSemester(semObj.semester_number)
              }}
            />
          ) : (
            <div className="space-y-3 p-3.5 rounded-xl bg-[var(--bg-primary)]/40 border border-[var(--blue-border)]/40">
              <div>
                <span className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-2">
                  Target Academic Year
                </span>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4].map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setNewAcademicYear(yr)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        newAcademicYear === yr
                          ? 'bg-[var(--blue-glow)]/20 text-white border-[var(--blue-glow)]'
                          : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80'
                      }`}
                    >
                      Year {yr}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-2">
                  Target Semester
                </span>
                <div className="flex flex-wrap gap-2">
                  {[1, 2].map((semNum) => (
                    <button
                      key={semNum}
                      type="button"
                      onClick={() => setNewSemester(semNum)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        newSemester === semNum
                          ? 'bg-[var(--red-action)]/20 text-white border-[var(--red-action)]'
                          : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80'
                      }`}
                    >
                      Semester {semNum}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setNewHasTutorial((prev) => !prev)}
              aria-pressed={newHasTutorial}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                newHasTutorial
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/70'
                  : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80'
              }`}
            >
              {newHasTutorial && <Check className="w-3.5 h-3.5 text-amber-300" />}
              Has Tutorial (🎓)
            </button>
            <button
              type="button"
              onClick={() => setNewHasLab((prev) => !prev)}
              aria-pressed={newHasLab}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                newHasLab
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/70'
                  : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80'
              }`}
            >
              {newHasLab && <Check className="w-3.5 h-3.5 text-cyan-300" />}
              Has Lab (💻)
            </button>
          </div>

          <Input
            label="Target Department"
            placeholder="e.g. Computer Science"
            value={newDepartment}
            onChange={(e) => setNewDepartment(e.target.value)}
          />

          <Input
            label="Thumbnail Image URL (Optional)"
            placeholder="https://images.unsplash.com/..."
            value={newThumbnailUrl}
            onChange={(e) => setNewThumbnailUrl(e.target.value)}
          />

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-700/60">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={isSubmitting}>
              Publish Course
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
