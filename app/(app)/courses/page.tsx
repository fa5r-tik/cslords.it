'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { CourseGrid } from '@/components/courses/CourseGrid'
import { CourseFilters } from '@/components/courses/CourseFilters'
import {
  CourseYearSemesterSelector,
  type AcademicLevelOption,
  type AcademicSemesterOption,
} from '@/components/courses/CourseYearSemesterControls'
import { seedDefaultCourseFoldersAction } from '@/app/(app)/admin/materialActions'
import { isMissingMaterialsSchemaError, normalizeSearchText } from '@/lib/courses/links'
import { academicYearLabel } from '@/lib/utils/academic'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Skeleton } from '@/components/ui/Skeleton'
import type { CourseLevel, UserRole } from '@/types/database.types'
import { PlusCircle, SlidersHorizontal, Check } from 'lucide-react'

interface CatalogCourseItem {
  id: string
  title: string
  code?: string | null
  description: string | null
  thumbnail_url: string | null
  image_url?: string | null
  category: string | null
  level: CourseLevel
  department?: string | null
  academic_year?: number | null
  semester?: number | null
  semester_id?: string | null
  is_active?: boolean
  created_at?: string
  teacher?: { full_name: string | null } | null
  doctor?: { full_name: string | null } | null
  semester_info?: {
    id?: string
    name?: string
    level_id?: string | null
    semester_number?: number | null
    level?: { id: string; name: string; level_number: number } | null
  } | null
  enrolled?: boolean
  progress?: number
  year_label?: string | null
  semester_label?: string | null
  folder_count?: number
  file_count?: number
  searchableMaterials?: string[]
}

function CoursesCatalogContent() {
  const searchParams = useSearchParams()
  const urlYearParam = searchParams.get('year')

  const [courses, setCourses] = useState<CatalogCourseItem[]>([])
  const [academicLevels, setAcademicLevels] = useState<AcademicLevelOption[]>([])
  const [academicSemesters, setAcademicSemesters] = useState<AcademicSemesterOption[]>([])
  const [yearFilter, setYearFilter] = useState<string>(urlYearParam || '')
  const [semesterFilter, setSemesterFilter] = useState<string>('')
  const [scopeFilter, setScopeFilter] = useState<'all' | 'enrolled'>('all')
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
    let studentYear: number | null = null
    let studentSemester: number | null = null

    if (user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, academic_year, semester')
        .eq('id', user.id)
        .single()

      if (profile) {
        currentRole = profile.role
        studentYear = profile.academic_year
        studentSemester = profile.semester
      }
    }

    const isStaff = currentRole === 'teacher' || currentRole === 'admin'

    const coursesQuery = supabase
      .from('courses')
      .select(`
        id,
        title,
        code,
        description,
        thumbnail_url,
        image_url,
        category,
        level,
        department,
        academic_year,
        semester,
        semester_id,
        is_active,
        created_at,
        teacher:profiles!courses_teacher_id_fkey(full_name),
        doctor:profiles!courses_doctor_id_fkey(full_name),
        semester_info:semesters(id, name, level_id, semester_number, level:levels(id, name, level_number))
      `)
      .order('created_at', { ascending: false })

    if (!isStaff) {
      coursesQuery.eq('is_active', true)
    }

    const [coursesRes, levelsRes, semRes, scRes, enrRes, foldersRes, filesRes] = await Promise.all([
      coursesQuery,
      supabase.from('levels').select('*').order('level_number', { ascending: true }),
      supabase
        .from('semesters')
        .select('*, level:levels(*)')
        .order('semester_number', { ascending: true }),
      user
        ? supabase.from('student_courses').select('course_id, progress').eq('student_id', user.id)
        : Promise.resolve({ data: [] as Array<{ course_id: string; progress: number }> }),
      user
        ? supabase.from('enrollments').select('course_id, progress').eq('student_id', user.id)
        : Promise.resolve({ data: [] as Array<{ course_id: string; progress: number }> }),
      supabase.from('course_folders').select('id, course_id, name, name_ar'),
      supabase.from('course_files').select('id, course_id, name'),
    ])

    const enrolledProgressMap = new Map<string, number>()
    for (const row of enrRes.data || []) {
      enrolledProgressMap.set(row.course_id, row.progress || 0)
    }
    for (const row of scRes.data || []) {
      const existing = enrolledProgressMap.get(row.course_id) ?? 0
      enrolledProgressMap.set(row.course_id, Math.max(existing, row.progress || 0))
    }

    // Build folder/file counts & searchable names safely
    const folderCountMap = new Map<string, number>()
    const fileCountMap = new Map<string, number>()
    const materialTextMap = new Map<string, string[]>()

    if (!isMissingMaterialsSchemaError(foldersRes.error) && foldersRes.data) {
      for (const folder of foldersRes.data) {
        folderCountMap.set(folder.course_id, (folderCountMap.get(folder.course_id) || 0) + 1)
        const list = materialTextMap.get(folder.course_id) || []
        list.push(folder.name)
        if (folder.name_ar) list.push(folder.name_ar)
        materialTextMap.set(folder.course_id, list)
      }
    }

    if (!isMissingMaterialsSchemaError(filesRes.error) && filesRes.data) {
      for (const file of filesRes.data) {
        fileCountMap.set(file.course_id, (fileCountMap.get(file.course_id) || 0) + 1)
        const list = materialTextMap.get(file.course_id) || []
        list.push(file.name)
        materialTextMap.set(file.course_id, list)
      }
    }

    const rawCourses = (coursesRes.data as unknown as CatalogCourseItem[]) || []
    const enrichedCourses = rawCourses.map((c) => {
      const yearNum = c.semester_info?.level?.level_number ?? c.academic_year ?? null
      const yearLabel =
        c.semester_info?.level?.name || (yearNum ? academicYearLabel(yearNum) : null)
      const semNum = c.semester_info?.semester_number ?? c.semester ?? null
      const semLabel =
        c.semester_info?.name || (semNum ? `Semester ${semNum}` : null)

      const isEnrolled = enrolledProgressMap.has(c.id)

      return {
        ...c,
        thumbnail_url: c.image_url || c.thumbnail_url,
        year_label: yearLabel,
        semester_label: semLabel,
        academic_year: yearNum,
        semester: semNum,
        folder_count: folderCountMap.get(c.id) || 0,
        file_count: fileCountMap.get(c.id) || 0,
        searchableMaterials: materialTextMap.get(c.id) || [],
        enrolled: isEnrolled,
        progress: isEnrolled ? enrolledProgressMap.get(c.id) : undefined,
      }
    })

    const cats = Array.from(
      new Set(enrichedCourses.map((c) => c.category).filter((v): v is string => Boolean(v)))
    )

    return {
      uid: user?.id ?? null,
      currentRole,
      studentYear,
      studentSemester,
      list: enrichedCourses,
      cats,
      fetchedLevels: (levelsRes.data as AcademicLevelOption[]) || [],
      fetchedSemesters: (semRes.data as unknown as AcademicSemesterOption[]) || [],
    }
  }, [supabase])

  const applyFetchedPayload = useCallback(
    (payload: Awaited<ReturnType<typeof fetchCoursesPayload>>, applyInitialDefaults: boolean) => {
      setUserId(payload.uid)
      setRole(payload.currentRole)
      setCourses(payload.list)
      setCategories(payload.cats)
      setAcademicLevels(payload.fetchedLevels)
      setAcademicSemesters(payload.fetchedSemesters)

      if (applyInitialDefaults && !urlYearParam && payload.currentRole === 'student') {
        if (payload.studentYear) {
          setYearFilter(String(payload.studentYear))
        }
        if (payload.studentSemester) {
          setSemesterFilter(String(payload.studentSemester))
        }
      }
      setLoading(false)
    },
    [urlYearParam]
  )

  const loadCourses = useCallback(async () => {
    setLoading(true)
    const payload = await fetchCoursesPayload()
    applyFetchedPayload(payload, false)
  }, [fetchCoursesPayload, applyFetchedPayload])

  useEffect(() => {
    let active = true
    fetchCoursesPayload().then((payload) => {
      if (!active) return
      applyFetchedPayload(payload, true)
    })
    return () => {
      active = false
    }
  }, [fetchCoursesPayload, applyFetchedPayload])

  const semesterOptions = useMemo(() => {
    const nums = new Set<number>()
    for (const s of academicSemesters) {
      if (!yearFilter || s.level?.level_number === Number(yearFilter)) {
        nums.add(s.semester_number)
      }
    }
    for (const c of courses) {
      if (!yearFilter || c.academic_year === Number(yearFilter)) {
        if (c.semester) nums.add(c.semester)
      }
    }
    return Array.from(nums).sort((a, b) => a - b)
  }, [academicSemesters, courses, yearFilter])

  const filteredCourses = useMemo(() => {
    let result = courses

    if (role === 'student' && scopeFilter === 'enrolled') {
      result = result.filter((c) => c.enrolled)
    }

    if (yearFilter) {
      result = result.filter((c) => c.academic_year === Number(yearFilter))
    }

    if (semesterFilter) {
      result = result.filter((c) => c.semester === Number(semesterFilter))
    }

    if (search.trim()) {
      const q = normalizeSearchText(search)
      result = result.filter(
        (c) =>
          normalizeSearchText(c.title).includes(q) ||
          (c.code ? normalizeSearchText(c.code).includes(q) : false) ||
          (c.description ? normalizeSearchText(c.description).includes(q) : false) ||
          (c.doctor?.full_name ? normalizeSearchText(c.doctor.full_name).includes(q) : false) ||
          (c.teacher?.full_name ? normalizeSearchText(c.teacher.full_name).includes(q) : false) ||
          Boolean(
            c.searchableMaterials?.some((mat) => normalizeSearchText(mat).includes(q))
          )
      )
    }

    if (category) {
      result = result.filter((c) => c.category === category)
    }

    if (level) {
      result = result.filter((c) => c.level === level)
    }

    return result
  }, [role, scopeFilter, yearFilter, semesterFilter, search, category, level, courses])

  const openCourseModal = () => {
    if (academicLevels.length > 0) {
      const preferredLvl =
        (yearFilter
          ? academicLevels.find((l) => l.level_number === Number(yearFilter))
          : undefined) || academicLevels[0]
      setSelectedLevelId(preferredLvl.id)
      setNewAcademicYear(preferredLvl.level_number)
      const firstSem =
        (semesterFilter
          ? academicSemesters.find(
              (s) => s.level_id === preferredLvl.id && s.semester_number === Number(semesterFilter)
            )
          : undefined) || academicSemesters.find((s) => s.level_id === preferredLvl.id)
      setSelectedSemesterId(firstSem?.id || '')
      setNewSemester(firstSem?.semester_number || 1)
    } else if (yearFilter) {
      setNewAcademicYear(Number(yearFilter))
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

    const { data: inserted, error } = await supabase
      .from('courses')
      .insert({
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
      .select('id, has_tutorial, has_lab')
      .single()

    if (error) {
      setIsSubmitting(false)
      setModalError(error.message)
      return
    }

    if (inserted?.id) {
      try {
        await seedDefaultCourseFoldersAction(inserted.id, {
          has_tutorial: inserted.has_tutorial,
          has_lab: inserted.has_lab,
        })
      } catch {
        // Non-fatal before migration
      }
    }

    setIsSubmitting(false)
    setIsModalOpen(false)
    setNewTitle('')
    setNewCode('')
    setNewDescription('')
    setNewCategory('')
    setNewThumbnailUrl('')
    setNewHasTutorial(false)
    setNewHasLab(false)
    await loadCourses()
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-wide">
            Academic <span className="glow-heading">Courses</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Browse courses organized by Academic Year and Semester, or search any file and folder.
          </p>
        </div>

        {(role === 'teacher' || role === 'admin') && (
          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            {role === 'admin' && (
              <Link
                href="/admin/courses"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[var(--bg-secondary)]/80 border border-[var(--blue-border)]/40 text-slate-200 hover:text-white hover:border-[var(--blue-border)] transition"
              >
                <SlidersHorizontal className="w-4 h-4 text-[var(--blue-glow)]" /> Courses &amp; Semesters
              </Link>
            )}
            <Button onClick={openCourseModal} className="text-xs">
              <PlusCircle className="w-4 h-4" /> Create Course
            </Button>
          </div>
        )}
      </div>

      {/* Compact Year & Semester Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl bg-[var(--bg-secondary)]/60 border border-[var(--blue-border)]/30">
        {role === 'student' && (
          <select
            aria-label="Course view scope"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as 'all' | 'enrolled')}
            className="bg-[var(--bg-primary)]/70 border border-[var(--blue-border)]/40 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-[var(--blue-border)]"
          >
            <option value="all">All Catalog Courses</option>
            <option value="enrolled">My Enrolled Courses Only</option>
          </select>
        )}

        <select
          aria-label="Filter by academic year"
          value={yearFilter}
          onChange={(e) => {
            setYearFilter(e.target.value)
            setSemesterFilter('')
          }}
          className="bg-[var(--bg-primary)]/70 border border-[var(--blue-border)]/40 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-[var(--blue-border)]"
        >
          <option value="">All Academic Years</option>
          {academicLevels.map((lvl) => (
            <option key={lvl.id} value={String(lvl.level_number)}>
              {lvl.name} (Year {lvl.level_number})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by semester"
          value={semesterFilter}
          onChange={(e) => setSemesterFilter(e.target.value)}
          className="bg-[var(--bg-primary)]/70 border border-[var(--blue-border)]/40 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-[var(--blue-border)]"
        >
          <option value="">All Semesters</option>
          {semesterOptions.map((semNum) => (
            <option key={semNum} value={String(semNum)}>
              Semester {semNum}
            </option>
          ))}
        </select>

        <span className="ml-auto text-[11px] text-slate-400 font-medium">
          Showing {filteredCourses.length} course{filteredCourses.length !== 1 ? 's' : ''}
        </span>
      </div>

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

      {/* Create Course Modal (Teacher / Admin) */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Create New Course"
        footer={
          <>
            <Button variant="secondary" type="button" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="catalog-course-form" isLoading={isSubmitting}>
              Publish Course
            </Button>
          </>
        }
      >
        <form id="catalog-course-form" onSubmit={handleCreateCourse} className="space-y-4">
          {modalError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-400 text-xs">
              {modalError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input
                label="Course Title"
                required
                placeholder="e.g. Data Structures"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </div>

            <Input
              label="Code"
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
              required
              rows={3}
              placeholder="Brief summary of syllabus and learning outcomes..."
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              className="w-full bg-[var(--bg-primary)]/40 backdrop-blur-md border border-[var(--blue-border)]/40 rounded-lg p-3 text-xs text-white placeholder-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--blue-border)]"
            />
          </div>

          <CourseYearSemesterSelector
            levels={academicLevels}
            semesters={academicSemesters}
            selectedLevelId={selectedLevelId}
            selectedSemesterId={selectedSemesterId}
            onSelectLevel={(nextLvlId, defaultSemId) => {
              setSelectedLevelId(nextLvlId)
              setSelectedSemesterId(defaultSemId)
              const lvl = academicLevels.find((l) => l.id === nextLvlId)
              if (lvl) setNewAcademicYear(lvl.level_number)
              const sem = academicSemesters.find((s) => s.id === defaultSemId)
              if (sem) setNewSemester(sem.semester_number)
            }}
            onSelectSemester={(nextSemId) => {
              setSelectedSemesterId(nextSemId)
              const sem = academicSemesters.find((s) => s.id === nextSemId)
              if (sem) setNewSemester(sem.semester_number)
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Category"
              placeholder="e.g. Computer Science"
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
                className="w-full bg-[var(--bg-primary)]/40 backdrop-blur-md border border-[var(--blue-border)]/40 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-[var(--blue-border)]"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
          </div>

          <Input
            label="Department"
            placeholder="e.g. Computer Science"
            value={newDepartment}
            onChange={(e) => setNewDepartment(e.target.value)}
          />

          <Input
            label="Banner Image URL (Optional)"
            placeholder="https://images.unsplash.com/..."
            value={newThumbnailUrl}
            onChange={(e) => setNewThumbnailUrl(e.target.value)}
          />

          <div className="p-3.5 rounded-xl bg-[var(--bg-primary)]/40 border border-[var(--blue-border)]/40 space-y-2">
            <p className="text-xs font-bold text-white uppercase tracking-wider">
              Course Components
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setNewHasTutorial((prev) => !prev)}
                aria-pressed={newHasTutorial}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  newHasTutorial
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/70'
                    : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80 hover:text-white'
                }`}
              >
                {newHasTutorial && <Check className="w-3.5 h-3.5 text-amber-300" />}
                Tutorial (🎓)
              </button>

              <button
                type="button"
                onClick={() => setNewHasLab((prev) => !prev)}
                aria-pressed={newHasLab}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  newHasLab
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/70'
                    : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80 hover:text-white'
                }`}
              >
                {newHasLab && <Check className="w-3.5 h-3.5 text-cyan-300" />}
                Lab (💻)
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default function CoursesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <CoursesCatalogContent />
    </Suspense>
  )
}
