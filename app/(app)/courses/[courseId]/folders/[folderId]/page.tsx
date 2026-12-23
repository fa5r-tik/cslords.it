'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { FileList, type CourseResourceFile } from '@/components/courses/FileList'
import { ResourceTracker } from '@/components/courses/ResourceTracker'
import { CourseContentManager } from '@/components/admin/CourseContentManager'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { academicYearLabel } from '@/lib/utils/academic'
import type { UserRole } from '@/types/database.types'
import { ArrowLeft, ChevronRight, FolderOpen, Settings } from 'lucide-react'

interface CourseInfo {
  id: string
  title: string
  code: string | null
  teacher_id: string | null
  doctor_id: string | null
  academic_year: number | null
  semester: number | null
  semester_info?: {
    name: string
    level?: { name: string } | null
  } | null
}

interface FolderInfo {
  id: string
  course_id: string
  name: string
  name_ar: string | null
  slug: string
}

export default function CourseFolderPage() {
  const params = useParams()
  const courseId = params.courseId as string
  const folderId = params.folderId as string

  const supabase = useMemo(() => createClient(), [])

  const [course, setCourse] = useState<CourseInfo | null>(null)
  const [folder, setFolder] = useState<FolderInfo | null>(null)
  const [files, setFiles] = useState<CourseResourceFile[]>([])
  const [role, setRole] = useState<UserRole>('student')
  const [userId, setUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [isManagerOpen, setIsManagerOpen] = useState(false)

  const fetchFolderData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser()

    let currentRole: UserRole = 'student'
    if (user) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()
      if (prof?.role) currentRole = prof.role
    }

    const [courseRes, folderRes, filesRes] = await Promise.all([
      supabase
        .from('courses')
        .select(
          'id, title, code, teacher_id, doctor_id, academic_year, semester, semester_info:semesters(name, level:levels(name))'
        )
        .eq('id', courseId)
        .maybeSingle(),
      supabase
        .from('course_folders')
        .select('id, course_id, name, name_ar, slug')
        .eq('id', folderId)
        .eq('course_id', courseId)
        .maybeSingle(),
      supabase
        .from('course_files')
        .select('id, name, url, download_url, file_type, description, created_at')
        .eq('folder_id', folderId)
        .eq('course_id', courseId)
        .order('order_index', { ascending: true }),
    ])

    return {
      uid: user?.id ?? null,
      currentRole,
      courseData: (courseRes.data as unknown as CourseInfo | null) ?? null,
      folderData: (folderRes.data as FolderInfo | null) ?? null,
      fileList: (filesRes.data as CourseResourceFile[]) || [],
    }
  }, [courseId, folderId, supabase])

  const loadFolderData = useCallback(async () => {
    setLoading(true)
    const res = await fetchFolderData()
    setUserId(res.uid)
    setRole(res.currentRole)
    setCourse(res.courseData)
    setFolder(res.folderData)
    setFiles(res.fileList)
    setLoading(false)
  }, [fetchFolderData])

  useEffect(() => {
    let active = true
    fetchFolderData().then((res) => {
      if (!active) return
      setUserId(res.uid)
      setRole(res.currentRole)
      setCourse(res.courseData)
      setFolder(res.folderData)
      setFiles(res.fileList)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [fetchFolderData])

  const canManage =
    role === 'admin' ||
    (role === 'teacher' &&
      (course?.teacher_id === userId || course?.doctor_id === userId))

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (!course || !folder) {
    return (
      <div className="lms-card p-12 text-center space-y-4">
        <h2 className="text-xl font-bold text-white">Folder Not Found</h2>
        <p className="text-xs text-slate-400">
          This material folder does not exist or is unavailable.
        </p>
        <Link href={`/courses/${courseId}`} className="btn-secondary text-xs">
          Back to Course
        </Link>
      </div>
    )
  }

  const yearLabel =
    course.semester_info?.level?.name ||
    (course.academic_year ? academicYearLabel(course.academic_year) : null)
  const semesterLabel =
    course.semester_info?.name ||
    (course.semester ? `Semester ${course.semester}` : null)

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Breadcrumb & Save Bar */}
      <nav className="lms-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-slate-300">
          <Link
            href={`/courses/${courseId}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 px-3 py-1.5 font-semibold text-white transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </Link>

          <Link href="/courses" className="hover:text-white transition">
            Courses
          </Link>
          {yearLabel && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-slate-400">{yearLabel}</span>
            </>
          )}
          {semesterLabel && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-slate-400">{semesterLabel}</span>
            </>
          )}
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <Link href={`/courses/${courseId}`} className="hover:text-white transition">
            {course.title}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <span className="font-bold text-white">{folder.name}</span>
        </div>

        <div className="flex items-center gap-2">
          {canManage && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsManagerOpen(true)}
              className="text-xs"
            >
              <Settings className="w-3.5 h-3.5 text-[var(--blue-glow)]" /> Manage Files
            </Button>
          )}
          <ResourceTracker
            id={`fld:${course.id}:${folder.id}`}
            kind="folder"
            title={`${course.title} / ${folder.name}`}
            href={`/courses/${course.id}/folders/${folder.id}`}
          />
        </div>
      </nav>

      {/* Folder Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[var(--blue-glow)]/15 border border-[var(--blue-border)]/50 flex items-center justify-center">
            <FolderOpen className="w-6 h-6 text-[var(--blue-glow)]" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white">{folder.name}</h1>
            <p className="text-xs text-slate-400">
              {course.title} • {files.length} material{files.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
      </div>

      {/* File List */}
      <FileList files={files} />

      <Modal
        isOpen={isManagerOpen}
        onClose={() => {
          setIsManagerOpen(false)
          void loadFolderData()
        }}
        title={`Manage Materials — ${course.title}`}
        maxWidth="max-w-4xl"
      >
        <CourseContentManager courseId={course.id} />
      </Modal>
    </div>
  )
}
