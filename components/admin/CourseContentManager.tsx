'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Skeleton } from '@/components/ui/Skeleton'
import { Badge } from '@/components/ui/Badge'
import {
  MATERIAL_FILE_ICONS,
  isMissingMaterialsSchemaError,
  type MaterialFileType,
} from '@/lib/courses/links'
import {
  createWeekAction,
  updateWeekAction,
  deleteWeekAction,
  reorderWeeksAction,
  createLessonAction,
  updateLessonAction,
  deleteLessonAction,
  createAssignmentAction,
  updateAssignmentAction,
  deleteAssignmentAction,
} from '@/app/(app)/admin/contentActions'
import {
  seedDefaultCourseFoldersAction,
  createCourseFolderAction,
  renameCourseFolderAction,
  reorderCourseFoldersAction,
  deleteCourseFolderAction,
  addCourseFilesSingleAction,
  addCourseFilesBulkAction,
  renameCourseFileAction,
  reorderCourseFilesAction,
  deleteCourseFileAction,
  updateCourseBannerAction,
  assignMaterialsToWeekAction,
  removeWeekMaterialAction,
  setFileWeeksAction,
} from '@/app/(app)/admin/materialActions'
import {
  Calendar,
  PlusCircle,
  Edit2,
  Trash2,
  ArrowLeft,
  BookOpen,
  Check,
  X,
  Clock,
  GraduationCap,
  Laptop,
  FolderOpen,
  FileText,
  ExternalLink,
  Download,
  ArrowUp,
  ArrowDown,
  Image as ImageIcon,
  AlertTriangle,
  Link2,
  Search,
} from 'lucide-react'

interface CourseContentManagerProps {
  courseId: string
}

interface CourseSummary {
  id: string
  title: string
  image_url: string | null
  thumbnail_url: string | null
  has_tutorial: boolean
  has_lab: boolean
}

interface CourseFolderItem {
  id: string
  course_id: string
  slug: string
  name: string
  name_ar: string | null
  order_index: number
  created_at: string
}

interface CourseFileItem {
  id: string
  folder_id: string
  course_id: string
  name: string
  url: string
  download_url: string | null
  file_type: MaterialFileType
  description: string | null
  order_index: number
  created_at: string
}

interface CourseWeekItem {
  id: string
  course_id: string
  title: string
  start_date: string | null
  end_date: string | null
  order_index: number
  is_active: boolean
}

interface LessonItem {
  id: string
  course_id: string
  week_id: string | null
  component_type: 'lecture' | 'tutorial' | 'lab'
  title: string
  description: string | null
  content: string | null
  video_url: string | null
  order_index: number
}

interface AssignmentItem {
  id: string
  course_id: string
  week_id: string | null
  component_type: 'lecture' | 'tutorial' | 'lab'
  title: string
  description: string | null
  due_date: string | null
  max_score: number
}

interface WeekFileLinkItem {
  id: string
  course_id: string
  week_id: string
  file_id: string
  component_type: 'lecture' | 'tutorial' | 'lab'
  order_index: number
}

type ManagerTab = 'materials' | 'curriculum'

export function CourseContentManager({ courseId }: CourseContentManagerProps) {
  const supabase = useMemo(() => createClient(), [])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<ManagerTab>('materials')

  const [course, setCourse] = useState<CourseSummary | null>(null)
  const [folders, setFolders] = useState<CourseFolderItem[]>([])
  const [files, setFiles] = useState<CourseFileItem[]>([])
  const [materialsSchemaMissing, setMaterialsSchemaMissing] = useState(false)

  // Materials management state
  const [selectedFolderId, setSelectedFolderId] = useState<string>('')
  const [bannerUrlInput, setBannerUrlInput] = useState('')
  const [newFolderName, setNewFolderName] = useState('')
  const [newFolderNameAr, setNewFolderNameAr] = useState('')
  const [fileAddMode, setFileAddMode] = useState<'single' | 'bulk'>('single')
  const [singleRows, setSingleRows] = useState<
    Array<{ name: string; link: string; description: string }>
  >([{ name: '', link: '', description: '' }])
  const [bulkLines, setBulkLines] = useState('')

  // Rename Folder / File Modal State
  const [renamingFolder, setRenamingFolder] = useState<CourseFolderItem | null>(null)
  const [renameFolderName, setRenameFolderName] = useState('')
  const [renameFolderAr, setRenameFolderAr] = useState('')

  const [renamingFile, setRenamingFile] = useState<CourseFileItem | null>(null)
  const [renameFileName, setRenameFileName] = useState('')
  const [renameFileDesc, setRenameFileDesc] = useState('')
  const [editFileWeekIds, setEditFileWeekIds] = useState<string[]>([])
  const [editFileComponentType, setEditFileComponentType] = useState<'lecture' | 'tutorial' | 'lab'>('lecture')

  // Curriculum (Weeks, Lessons, Assignments, Week-Material Links) State
  const [weeks, setWeeks] = useState<CourseWeekItem[]>([])
  const [lessons, setLessons] = useState<LessonItem[]>([])
  const [assignments, setAssignments] = useState<AssignmentItem[]>([])
  const [weekFileLinks, setWeekFileLinks] = useState<WeekFileLinkItem[]>([])
  const [weekLinksSchemaMissing, setWeekLinksSchemaMissing] = useState(false)
  const [expandedWeekId, setExpandedWeekId] = useState<string | null>(null)

  // Link Materials to Week Modal
  const [linkingWeekTarget, setLinkingWeekTarget] = useState<{
    weekId: string
    componentType: 'lecture' | 'tutorial' | 'lab'
  } | null>(null)
  const [selectedLinkFileIds, setSelectedLinkFileIds] = useState<string[]>([])
  const [linkSearchQuery, setLinkSearchQuery] = useState('')
  const [linkFolderFilter, setLinkFolderFilter] = useState<string>('all')

  // Week Modal
  const [isWeekModalOpen, setIsWeekModalOpen] = useState(false)
  const [editingWeek, setEditingWeek] = useState<CourseWeekItem | null>(null)
  const [weekTitle, setWeekTitle] = useState('')
  const [weekStart, setWeekStart] = useState('')
  const [weekEnd, setWeekEnd] = useState('')
  const [weekActive, setWeekActive] = useState(true)

  // Lesson Modal
  const [isLessonModalOpen, setIsLessonModalOpen] = useState(false)
  const [editingLesson, setEditingLesson] = useState<LessonItem | null>(null)
  const [lessonWeekId, setLessonWeekId] = useState('')
  const [lessonComponentType, setLessonComponentType] = useState<'lecture' | 'tutorial' | 'lab'>(
    'lecture'
  )
  const [lessonTitle, setLessonTitle] = useState('')
  const [lessonDesc, setLessonDesc] = useState('')
  const [lessonContent, setLessonContent] = useState('')
  const [lessonVideo, setLessonVideo] = useState('')

  // Assignment Modal
  const [isAssignmentModalOpen, setIsAssignmentModalOpen] = useState(false)
  const [editingAssignment, setEditingAssignment] = useState<AssignmentItem | null>(null)
  const [assignmentWeekId, setAssignmentWeekId] = useState('')
  const [assignmentComponentType, setAssignmentComponentType] = useState<
    'lecture' | 'tutorial' | 'lab'
  >('lecture')
  const [assignmentTitle, setAssignmentTitle] = useState('')
  const [assignmentDesc, setAssignmentDesc] = useState('')
  const [assignmentDue, setAssignmentDue] = useState('')
  const [assignmentScore, setAssignmentScore] = useState(100)

  const [submitting, setSubmitting] = useState(false)
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  )

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text })
    setTimeout(() => setToastMsg(null), 4000)
  }, [])

  const fetchContentPayload = useCallback(async () => {
    const [cRes, fRes, flRes, wRes, lRes, aRes, wfRes] = await Promise.all([
      supabase
        .from('courses')
        .select('id, title, image_url, thumbnail_url, has_tutorial, has_lab')
        .eq('id', courseId)
        .single(),
      supabase
        .from('course_folders')
        .select('*')
        .eq('course_id', courseId)
        .order('order_index', { ascending: true }),
      supabase
        .from('course_files')
        .select('*')
        .eq('course_id', courseId)
        .order('order_index', { ascending: true }),
      supabase
        .from('course_weeks')
        .select('*')
        .eq('course_id', courseId)
        .order('order_index', { ascending: true }),
      supabase
        .from('lessons')
        .select('*')
        .eq('course_id', courseId)
        .order('order_index', { ascending: true }),
      supabase
        .from('assignments')
        .select('*')
        .eq('course_id', courseId)
        .order('due_date', { ascending: true }),
      supabase
        .from('course_week_files')
        .select('*')
        .eq('course_id', courseId)
        .order('order_index', { ascending: true }),
    ])

    const schemaMissing =
      isMissingMaterialsSchemaError(fRes.error) || isMissingMaterialsSchemaError(flRes.error)
    const weekLinksMissing = isMissingMaterialsSchemaError(wfRes.error)

    return {
      courseData: (cRes.data as CourseSummary | null) ?? null,
      folderList: schemaMissing ? [] : ((fRes.data as CourseFolderItem[]) || []),
      fileList: schemaMissing ? [] : ((flRes.data as CourseFileItem[]) || []),
      schemaMissing,
      weekList: (wRes.data as CourseWeekItem[]) || [],
      lessonList: (lRes.data as LessonItem[]) || [],
      assignmentList: (aRes.data as AssignmentItem[]) || [],
      weekFileLinkList: weekLinksMissing
        ? []
        : ((wfRes.data as WeekFileLinkItem[]) || []),
      weekLinksMissing,
    }
  }, [courseId, supabase])

  const applyPayload = useCallback(
    (payload: Awaited<ReturnType<typeof fetchContentPayload>>) => {
      if (payload.courseData) {
        setCourse(payload.courseData)
        setBannerUrlInput(
          payload.courseData.image_url || payload.courseData.thumbnail_url || ''
        )
      }
      setMaterialsSchemaMissing(payload.schemaMissing)
      setFolders(payload.folderList)
      setFiles(payload.fileList)
      setSelectedFolderId((prev) =>
        prev && payload.folderList.some((f) => f.id === prev)
          ? prev
          : payload.folderList[0]?.id || ''
      )
      setWeeks(payload.weekList)
      setExpandedWeekId((prev) =>
        prev && payload.weekList.some((w) => w.id === prev)
          ? prev
          : payload.weekList[0]?.id || null
      )
      setLessons(payload.lessonList)
      setAssignments(payload.assignmentList)
      setWeekFileLinks(payload.weekFileLinkList)
      setWeekLinksSchemaMissing(payload.weekLinksMissing)
      setLoading(false)
    },
    []
  )

  const loadData = useCallback(async () => {
    setLoading(true)
    const payload = await fetchContentPayload()
    applyPayload(payload)
  }, [fetchContentPayload, applyPayload])

  useEffect(() => {
    if (!courseId) return
    let active = true
    fetchContentPayload().then((payload) => {
      if (!active) return
      applyPayload(payload)
    })
    return () => {
      active = false
    }
  }, [courseId, fetchContentPayload, applyPayload])

  const activeFolder = useMemo(
    () => folders.find((f) => f.id === selectedFolderId) ?? folders[0] ?? null,
    [folders, selectedFolderId]
  )

  const activeFolderFiles = useMemo(() => {
    if (!activeFolder) return []
    return files
      .filter((f) => f.folder_id === activeFolder.id)
      .sort((a, b) => a.order_index - b.order_index)
  }, [activeFolder, files])

  const fileCountByFolder = useMemo(() => {
    const map = new Map<string, number>()
    for (const fl of files) {
      map.set(fl.folder_id, (map.get(fl.folder_id) || 0) + 1)
    }
    return map
  }, [files])

  // ---- MATERIALS ACTIONS ----
  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await updateCourseBannerAction(courseId, bannerUrlInput)
      showToast('success', 'Course banner updated.')
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update banner.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSeedDefaultFolders = async () => {
    if (!course) return
    setSubmitting(true)
    try {
      const res = await seedDefaultCourseFoldersAction(courseId, {
        has_tutorial: course.has_tutorial,
        has_lab: course.has_lab,
      })
      if (res.schemaPending) {
        showToast('error', 'Run migration_course_materials.sql in Supabase first.')
      } else {
        showToast('success', 'Default folders initialized.')
        await loadData()
      }
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to seed folders.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newFolderName.trim()) return
    setSubmitting(true)
    try {
      const res = await createCourseFolderAction({
        course_id: courseId,
        name: newFolderName,
        name_ar: newFolderNameAr || null,
      })
      setNewFolderName('')
      setNewFolderNameAr('')
      if (res.folder?.id) setSelectedFolderId(res.folder.id)
      showToast('success', `Folder "${res.folder?.name || newFolderName}" created.`)
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to create folder.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRenameFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!renamingFolder || !renameFolderName.trim()) return
    setSubmitting(true)
    try {
      await renameCourseFolderAction(
        courseId,
        renamingFolder.id,
        renameFolderName,
        renameFolderAr
      )
      setRenamingFolder(null)
      showToast('success', 'Folder updated.')
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to rename folder.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleMoveFolder = async (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return
    if (direction === 'down' && index === folders.length - 1) return

    const updated = [...folders]
    const targetIdx = direction === 'up' ? index - 1 : index + 1
    const orderA = updated[index].order_index
    const orderB = updated[targetIdx].order_index
    const safeOrderA = orderA === orderB ? index : orderA
    const safeOrderB = orderA === orderB ? targetIdx : orderB

    updated[index] = { ...updated[index], order_index: safeOrderB }
    updated[targetIdx] = { ...updated[targetIdx], order_index: safeOrderA }
    updated.sort((a, b) => a.order_index - b.order_index)
    setFolders(updated)

    try {
      await reorderCourseFoldersAction(
        courseId,
        updated[index].id,
        updated[index].order_index,
        updated[targetIdx].id,
        updated[targetIdx].order_index
      )
    } catch {
      await loadData()
    }
  }

  const handleDeleteFolder = async (folder: CourseFolderItem) => {
    if (
      !confirm(
        `Delete folder "${folder.name}" and all ${fileCountByFolder.get(folder.id) || 0} file(s) inside it?`
      )
    ) {
      return
    }
    setSubmitting(true)
    try {
      await deleteCourseFolderAction(courseId, folder.id)
      showToast('success', `Folder "${folder.name}" deleted.`)
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete folder.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleAddSingleFiles = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeFolder) return
    setSubmitting(true)
    try {
      const res = await addCourseFilesSingleAction({
        course_id: courseId,
        folder_id: activeFolder.id,
        rows: singleRows,
      })
      if (res.added.length === 0 && res.rejected.length > 0) {
        showToast('error', `Rejected ${res.rejected.length} invalid row(s). Check URLs (http/https).`)
      } else {
        showToast(
          'success',
          `Added ${res.added.length} file(s)${res.rejected.length ? ` (Rejected ${res.rejected.length})` : ''}.`
        )
        if (res.rejected.length === 0) {
          setSingleRows([{ name: '', link: '', description: '' }])
        }
        await loadData()
      }
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to add files.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleAddBulkFiles = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeFolder || !bulkLines.trim()) return
    setSubmitting(true)
    try {
      const res = await addCourseFilesBulkAction({
        course_id: courseId,
        folder_id: activeFolder.id,
        lines: bulkLines,
      })
      if (res.added.length === 0 && res.rejected.length > 0) {
        showToast('error', `All ${res.rejected.length} line(s) rejected. Format: File Name | Link`)
      } else {
        showToast(
          'success',
          `Added ${res.added.length} file(s)${res.rejected.length ? ` (Rejected ${res.rejected.length})` : ''}.`
        )
        if (res.rejected.length === 0) {
          setBulkLines('')
        }
        await loadData()
      }
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to add bulk files.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRenameFileSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!renamingFile || !renameFileName.trim()) return
    setSubmitting(true)
    try {
      await renameCourseFileAction(
        courseId,
        renamingFile.id,
        renameFileName,
        renameFileDesc
      )
      if (!weekLinksSchemaMissing) {
        await setFileWeeksAction({
          course_id: courseId,
          file_id: renamingFile.id,
          week_ids: editFileWeekIds,
          component_type: editFileComponentType,
        })
      }
      setRenamingFile(null)
      showToast('success', 'File updated.')
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update file.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleMoveFile = async (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return
    if (direction === 'down' && index === activeFolderFiles.length - 1) return

    const targetIdx = direction === 'up' ? index - 1 : index + 1
    const itemA = activeFolderFiles[index]
    const itemB = activeFolderFiles[targetIdx]
    const orderA = itemA.order_index === itemB.order_index ? index : itemA.order_index
    const orderB = itemA.order_index === itemB.order_index ? targetIdx : itemB.order_index

    setFiles((prev) =>
      prev.map((f) => {
        if (f.id === itemA.id) return { ...f, order_index: orderB }
        if (f.id === itemB.id) return { ...f, order_index: orderA }
        return f
      })
    )

    try {
      await reorderCourseFilesAction(courseId, itemA.id, orderB, itemB.id, orderA)
    } catch {
      await loadData()
    }
  }

  const handleDeleteFile = async (file: CourseFileItem) => {
    if (!confirm(`Delete "${file.name}"?`)) return
    setSubmitting(true)
    try {
      await deleteCourseFileAction(courseId, file.id)
      showToast('success', `Deleted "${file.name}".`)
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete file.')
    } finally {
      setSubmitting(false)
    }
  }

  // ---- WEEK / LESSON / ASSIGNMENT ACTIONS ----
  const openWeekModal = (week?: CourseWeekItem) => {
    setEditingWeek(week || null)
    setWeekTitle(week ? week.title : `Week ${weeks.length + 1}`)
    setWeekStart(week?.start_date || '')
    setWeekEnd(week?.end_date || '')
    setWeekActive(week ? week.is_active : true)
    setIsWeekModalOpen(true)
  }

  const saveWeek = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)

    const payload = {
      course_id: courseId,
      title: weekTitle,
      start_date: weekStart || null,
      end_date: weekEnd || null,
      is_active: weekActive,
      order_index: editingWeek ? editingWeek.order_index : weeks.length,
    }

    try {
      if (editingWeek) {
        await updateWeekAction(editingWeek.id, payload)
      } else {
        await createWeekAction(payload)
      }
      showToast('success', editingWeek ? 'Week updated' : 'Week created')
      setIsWeekModalOpen(false)
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Operation failed')
    } finally {
      setSubmitting(false)
    }
  }

  const deleteWeek = async (id: string) => {
    if (!confirm('Delete this week? This will unassign its lessons and assignments.')) return
    try {
      await deleteWeekAction(id)
      showToast('success', 'Week deleted')
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete week')
    }
  }

  const moveWeek = async (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return
    if (direction === 'down' && index === weeks.length - 1) return

    const newWeeks = [...weeks]
    const targetIdx = direction === 'up' ? index - 1 : index + 1
    const temp = newWeeks[index].order_index
    newWeeks[index] = { ...newWeeks[index], order_index: newWeeks[targetIdx].order_index }
    newWeeks[targetIdx] = { ...newWeeks[targetIdx], order_index: temp }

    newWeeks.sort((a, b) => a.order_index - b.order_index)
    setWeeks(newWeeks)

    try {
      await reorderWeeksAction(
        newWeeks[index].id,
        newWeeks[index].order_index,
        newWeeks[targetIdx].id,
        newWeeks[targetIdx].order_index
      )
    } catch {
      await loadData()
    }
  }

  const openLessonModal = (
    lesson?: LessonItem | null,
    defaultWeekId?: string,
    defaultType: 'lecture' | 'tutorial' | 'lab' = 'lecture'
  ) => {
    setEditingLesson(lesson || null)
    setLessonWeekId(lesson?.week_id || defaultWeekId || (weeks.length > 0 ? weeks[0].id : ''))
    setLessonComponentType(lesson?.component_type || defaultType || 'lecture')
    setLessonTitle(lesson?.title || '')
    setLessonDesc(lesson?.description || '')
    setLessonContent(lesson?.content || '')
    setLessonVideo(lesson?.video_url || '')
    setIsLessonModalOpen(true)
  }

  const saveLesson = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)

    if (lessonComponentType === 'tutorial' && !course?.has_tutorial) {
      showToast('error', 'Tutorial is disabled for this course.')
      setSubmitting(false)
      return
    }
    if (lessonComponentType === 'lab' && !course?.has_lab) {
      showToast('error', 'Lab is disabled for this course.')
      setSubmitting(false)
      return
    }

    const payload = {
      course_id: courseId,
      week_id: lessonWeekId || null,
      component_type: lessonComponentType,
      title: lessonTitle,
      description: lessonDesc,
      content: lessonContent,
      video_url: lessonVideo,
      order_index: editingLesson ? editingLesson.order_index : lessons.length,
    }

    try {
      if (editingLesson) {
        await updateLessonAction(editingLesson.id, payload)
      } else {
        await createLessonAction(payload)
      }
      showToast('success', editingLesson ? 'Lesson updated' : 'Lesson created')
      setIsLessonModalOpen(false)
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Operation failed')
    } finally {
      setSubmitting(false)
    }
  }

  const deleteLesson = async (id: string) => {
    if (!confirm('Delete this lesson?')) return
    try {
      await deleteLessonAction(id)
      showToast('success', 'Lesson deleted')
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete lesson')
    }
  }

  const openAssignmentModal = (
    assignment?: AssignmentItem | null,
    defaultWeekId?: string,
    defaultType: 'lecture' | 'tutorial' | 'lab' = 'lecture'
  ) => {
    setEditingAssignment(assignment || null)
    setAssignmentWeekId(
      assignment?.week_id || defaultWeekId || (weeks.length > 0 ? weeks[0].id : '')
    )
    setAssignmentComponentType(assignment?.component_type || defaultType || 'lecture')
    setAssignmentTitle(assignment?.title || '')
    setAssignmentDesc(assignment?.description || '')
    setAssignmentDue(
      assignment?.due_date ? new Date(assignment.due_date).toISOString().split('T')[0] : ''
    )
    setAssignmentScore(assignment?.max_score || 100)
    setIsAssignmentModalOpen(true)
  }

  const saveAssignment = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)

    if (assignmentComponentType === 'tutorial' && !course?.has_tutorial) {
      showToast('error', 'Tutorial is disabled for this course.')
      setSubmitting(false)
      return
    }
    if (assignmentComponentType === 'lab' && !course?.has_lab) {
      showToast('error', 'Lab is disabled for this course.')
      setSubmitting(false)
      return
    }

    const payload = {
      course_id: courseId,
      week_id: assignmentWeekId || null,
      component_type: assignmentComponentType,
      title: assignmentTitle,
      description: assignmentDesc,
      due_date: assignmentDue ? new Date(assignmentDue).toISOString() : null,
      max_score: assignmentScore,
    }

    try {
      if (editingAssignment) {
        await updateAssignmentAction(editingAssignment.id, payload)
      } else {
        await createAssignmentAction(payload)
      }
      showToast('success', editingAssignment ? 'Assignment updated' : 'Assignment created')
      setIsAssignmentModalOpen(false)
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Operation failed')
    } finally {
      setSubmitting(false)
    }
  }

  const deleteAssignment = async (id: string) => {
    if (!confirm('Delete this assignment?')) return
    try {
      await deleteAssignmentAction(id)
      showToast('success', 'Assignment deleted')
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete assignment')
    }
  }

  const inferComponentFromFolder = useCallback(
    (folderId: string): 'lecture' | 'tutorial' | 'lab' => {
      const folder = folders.find((f) => f.id === folderId)
      const label = `${folder?.slug ?? ''} ${folder?.name ?? ''}`.toLowerCase()
      if (label.includes('tutorial') || label.includes('section')) return 'tutorial'
      if (label.includes('lab')) return 'lab'
      return 'lecture'
    },
    [folders]
  )

  const openLinkMaterialsModal = (
    weekId: string,
    componentType: 'lecture' | 'tutorial' | 'lab'
  ) => {
    setLinkingWeekTarget({ weekId, componentType })
    setSelectedLinkFileIds([])
    setLinkSearchQuery('')
    const matchingFolder = folders.find((f) => {
      const label = `${f.slug} ${f.name}`.toLowerCase()
      if (componentType === 'tutorial') return label.includes('tutorial') || label.includes('section')
      if (componentType === 'lab') return label.includes('lab')
      return label.includes('lecture')
    })
    setLinkFolderFilter(matchingFolder ? matchingFolder.id : 'all')
  }

  const handleAssignMaterialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!linkingWeekTarget || selectedLinkFileIds.length === 0) return
    setSubmitting(true)
    try {
      const res = await assignMaterialsToWeekAction({
        course_id: courseId,
        week_id: linkingWeekTarget.weekId,
        component_type: linkingWeekTarget.componentType,
        file_ids: selectedLinkFileIds,
      })
      if (res.schemaPending) {
        showToast(
          'error',
          'Please run migration_week_files.sql in Supabase SQL Editor first.'
        )
      } else {
        showToast('success', `Linked ${res.assigned} material(s) to week.`)
        setLinkingWeekTarget(null)
        await loadData()
      }
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to link materials.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleUnlinkMaterial = async (linkId: string, fileName: string) => {
    if (!confirm(`Remove "${fileName}" from this week? (The file stays in Folders & Materials.)`)) {
      return
    }
    try {
      await removeWeekMaterialAction(courseId, linkId)
      showToast('success', `Removed "${fileName}" from week.`)
      await loadData()
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to unlink material.')
    }
  }

  if (loading) return <Skeleton className="h-96 w-full rounded-xl" />

  return (
    <div className="flex flex-col h-full space-y-4">
      {toastMsg && (
        <div
          className={`p-3 rounded-lg text-xs font-medium border flex items-center gap-2 ${
            toastMsg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
              : 'bg-red-500/10 border-red-500/40 text-red-400'
          }`}
        >
          {toastMsg.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <X className="w-4 h-4 shrink-0" />
          )}
          {toastMsg.text}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-700/80 pb-3 gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[var(--blue-glow)]" /> Content &amp; Materials Manager
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Editing <span className="font-semibold text-white">{course?.title}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 border border-slate-700/70 rounded-xl p-1 bg-[var(--bg-primary)]/60">
          <button
            type="button"
            onClick={() => setActiveTab('materials')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === 'materials'
                ? 'bg-[var(--blue-glow)] text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" /> Folders &amp; Files ({files.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('curriculum')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === 'curriculum'
                ? 'bg-[var(--blue-glow)] text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" /> Weeks &amp; Assignments ({weeks.length})
          </button>
        </div>
      </div>

      {/* TAB 1: MATERIALS (FOLDERS & EXTERNAL GOOGLE DRIVE FILES) */}
      {activeTab === 'materials' && (
        <div className="space-y-5">
          {materialsSchemaMissing ? (
            <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-200 space-y-2 text-xs">
              <p className="font-bold flex items-center gap-2 text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                Database Migration Required (`migration_course_materials.sql`)
              </p>
              <p className="text-amber-100/80 leading-relaxed">
                The <code>course_folders</code> and <code>course_files</code> tables have not been
                applied in Supabase yet. Run the SQL inside{' '}
                <code>migration_course_materials.sql</code> in your Supabase SQL Editor, then refresh
                this page.
              </p>
            </div>
          ) : (
            <>
              {/* Course Banner URL */}
              <form
                onSubmit={handleSaveBanner}
                className="flex flex-wrap items-center gap-2 p-3.5 rounded-xl bg-slate-900/50 border border-slate-800"
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 shrink-0">
                  <ImageIcon className="w-4 h-4 text-[var(--blue-glow)]" /> Banner Image:
                </span>
                <input
                  type="url"
                  dir="ltr"
                  value={bannerUrlInput}
                  onChange={(e) => setBannerUrlInput(e.target.value)}
                  placeholder="https://... (direct banner URL for this course)"
                  className="min-w-[200px] flex-1 bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[var(--blue-border)]"
                />
                <Button type="submit" variant="secondary" isLoading={submitting} className="text-xs">
                  Save Banner
                </Button>
              </form>

              {/* Folders Management */}
              <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                    <FolderOpen className="w-4 h-4 text-amber-400" /> Course Folders ({folders.length})
                  </h3>

                  {folders.length === 0 && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleSeedDefaultFolders}
                      isLoading={submitting}
                      className="text-xs"
                    >
                      Initialize Default Folders
                    </Button>
                  )}
                </div>

                {folders.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {folders.map((folder, idx) => {
                      const selected = activeFolder?.id === folder.id
                      const count = fileCountByFolder.get(folder.id) || 0
                      return (
                        <div
                          key={folder.id}
                          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                            selected
                              ? 'bg-[var(--blue-glow)]/20 border-[var(--blue-glow)] text-white'
                              : 'bg-[var(--bg-primary)]/60 border-slate-700/80 text-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedFolderId(folder.id)}
                            className="font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <span>📁 {folder.name}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-300">
                              {count}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={submitting || idx === 0}
                            onClick={() => handleMoveFolder(idx, 'up')}
                            title="Move folder left/up"
                            className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={submitting || idx === folders.length - 1}
                            onClick={() => handleMoveFolder(idx, 'down')}
                            title="Move folder right/down"
                            className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFolder(folder)
                              setRenameFolderName(folder.name)
                              setRenameFolderAr(folder.name_ar || '')
                            }}
                            title="Rename folder"
                            className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleDeleteFolder(folder)}
                            title="Delete folder"
                            className="p-0.5 text-red-400 hover:text-red-300 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}

                <form onSubmit={handleCreateFolder} className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="New folder name (e.g. Lecture, Lab, Sheet, Midterm)"
                    className="min-w-[200px] flex-1 bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[var(--blue-border)]"
                  />
                  <input
                    type="text"
                    value={newFolderNameAr}
                    onChange={(e) => setNewFolderNameAr(e.target.value)}
                    placeholder="الاسم بالعربي (اختياري)"
                    className="min-w-[160px] flex-1 bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[var(--blue-border)]"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={!newFolderName.trim()}
                    isLoading={submitting}
                    className="text-xs"
                  >
                    <PlusCircle className="w-3.5 h-3.5" /> Add Folder
                  </Button>
                </form>
              </div>

              {/* Add & Manage Files in Selected Folder */}
              {activeFolder ? (
                <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-[var(--blue-glow)]" /> Add Files to{' '}
                      <span className="text-[var(--blue-glow)]">{activeFolder.name}</span>
                    </h3>

                    <div className="flex gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setFileAddMode('single')}
                        className={`px-3 py-1 rounded-md font-semibold transition cursor-pointer ${
                          fileAddMode === 'single'
                            ? 'bg-[var(--blue-glow)] text-white'
                            : 'bg-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        Single Rows
                      </button>
                      <button
                        type="button"
                        onClick={() => setFileAddMode('bulk')}
                        className={`px-3 py-1 rounded-md font-semibold transition cursor-pointer ${
                          fileAddMode === 'bulk'
                            ? 'bg-[var(--blue-glow)] text-white'
                            : 'bg-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        Bulk (Name | Link)
                      </button>
                    </div>
                  </div>

                  {fileAddMode === 'single' ? (
                    <form onSubmit={handleAddSingleFiles} className="space-y-2.5">
                      {singleRows.map((row, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[var(--bg-primary)]/40 p-2 rounded-lg border border-slate-800"
                        >
                          <input
                            type="text"
                            required
                            value={row.name}
                            onChange={(e) =>
                              setSingleRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                              )
                            }
                            placeholder="File name (e.g. Lecture 1.pdf)"
                            className="sm:col-span-4 bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-2.5 py-2 text-xs text-white placeholder-slate-500"
                          />
                          <input
                            type="url"
                            required
                            dir="ltr"
                            value={row.link}
                            onChange={(e) =>
                              setSingleRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, link: e.target.value } : r))
                              )
                            }
                            placeholder="https://drive.google.com/... or direct link"
                            className="sm:col-span-4 bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-2.5 py-2 text-xs text-white placeholder-slate-500"
                          />
                          <input
                            type="text"
                            value={row.description}
                            onChange={(e) =>
                              setSingleRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, description: e.target.value } : r
                                )
                              )
                            }
                            placeholder="Note (optional)"
                            className="sm:col-span-3 bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-2.5 py-2 text-xs text-white placeholder-slate-500"
                          />
                          <div className="sm:col-span-1 flex justify-end">
                            {singleRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSingleRows((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1.5 text-red-400 hover:text-red-300 cursor-pointer"
                                title="Remove row"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setSingleRows((prev) => [
                              ...prev,
                              { name: '', link: '', description: '' },
                            ])
                          }
                          className="text-xs font-semibold text-[var(--blue-glow)] hover:underline cursor-pointer"
                        >
                          + Add Another File Row
                        </button>
                        <Button type="submit" isLoading={submitting} className="text-xs">
                          Save Files
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleAddBulkFiles} className="space-y-2.5">
                      <textarea
                        rows={5}
                        dir="ltr"
                        value={bulkLines}
                        onChange={(e) => setBulkLines(e.target.value)}
                        placeholder={
                          'Lecture 1 - Intro.pdf | https://drive.google.com/file/d/.../view\nSheet 1.pdf | https://drive.google.com/file/d/.../view'
                        }
                        className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-3 text-xs text-white font-mono placeholder-slate-500 focus:outline-none focus:border-[var(--blue-border)]"
                      />
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span>
                          One file per line: <code>File Name | Google Drive or HTTP(S) Link</code>
                        </span>
                        <Button
                          type="submit"
                          disabled={!bulkLines.trim()}
                          isLoading={submitting}
                          className="text-xs"
                        >
                          Add Bulk Files
                        </Button>
                      </div>
                    </form>
                  )}

                  {/* Existing Files in Selected Folder */}
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <p className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                      Files in {activeFolder.name} ({activeFolderFiles.length})
                    </p>
                    {activeFolderFiles.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">
                        No files in this folder yet.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {activeFolderFiles.map((file, idx) => (
                          <div
                            key={file.id}
                            className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-800 bg-[var(--bg-primary)]/40 hover:border-slate-700 transition"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className="text-base shrink-0">
                                {MATERIAL_FILE_ICONS[file.file_type] || MATERIAL_FILE_ICONS.other}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate" dir="ltr">
                                  {file.name}
                                </p>
                                {file.description && (
                                  <p className="text-[10px] text-slate-400 truncate">
                                    {file.description}
                                  </p>
                                )}
                                {(() => {
                                  const linkedWeekNames = weekFileLinks
                                    .filter((wf) => wf.file_id === file.id)
                                    .map((wf) => weeks.find((w) => w.id === wf.week_id)?.title)
                                    .filter(Boolean)
                                  if (linkedWeekNames.length === 0) return null
                                  return (
                                    <div className="flex flex-wrap gap-1 mt-1">
                                      {linkedWeekNames.map((wTitle, i) => (
                                        <span
                                          key={`${file.id}-wk-${i}`}
                                          className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-[var(--blue-glow)]/15 text-[var(--blue-glow)] border border-[var(--blue-border)]/40"
                                        >
                                          {wTitle}
                                        </span>
                                      ))}
                                    </div>
                                  )
                                })()}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={`/api/go/${file.id}?mode=view`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 transition"
                                title="View"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              {file.download_url && (
                                <a
                                  href={`/api/go/${file.id}?mode=download`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded text-[var(--blue-glow)] hover:text-white hover:bg-slate-800 transition"
                                  title="Direct Download"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                disabled={submitting || idx === 0}
                                onClick={() => handleMoveFile(idx, 'up')}
                                className="p-1 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                                title="Move up"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={submitting || idx === activeFolderFiles.length - 1}
                                onClick={() => handleMoveFile(idx, 'down')}
                                className="p-1 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                                title="Move down"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const existingFileLinks = weekFileLinks.filter(
                                    (wf) => wf.file_id === file.id
                                  )
                                  setRenamingFile(file)
                                  setRenameFileName(file.name)
                                  setRenameFileDesc(file.description || '')
                                  setEditFileWeekIds(existingFileLinks.map((wf) => wf.week_id))
                                  setEditFileComponentType(
                                    existingFileLinks[0]?.component_type ||
                                      inferComponentFromFolder(file.folder_id)
                                  )
                                }}
                                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                                title="Edit file & linked weeks"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleDeleteFile(file)}
                                className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                                title="Delete file"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center border border-dashed border-slate-700 rounded-xl text-xs text-slate-400">
                  Create or initialize a folder above to start adding Lecture/Lab/Sheet Google Drive files.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: WEEKLY CURRICULUM (WEEKS, LESSONS, ASSIGNMENTS) */}
      {activeTab === 'curriculum' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant="blue">Lectures Enabled</Badge>
              {course?.has_tutorial && <Badge variant="blue">Tutorial Enabled (🎓)</Badge>}
              {course?.has_lab && <Badge variant="blue">Lab Enabled (💻)</Badge>}
            </div>
            <Button onClick={() => openWeekModal()} className="text-xs shrink-0">
              <PlusCircle className="w-4 h-4" /> Add Week
            </Button>
          </div>

          {weeks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 border border-dashed border-slate-700 rounded-xl bg-[var(--bg-primary)]/40">
              <Calendar className="w-12 h-12 text-slate-500 mb-3" />
              <p className="text-slate-300 font-semibold">No Weeks Created</p>
              <p className="text-xs text-slate-500 mt-1 mb-4 max-w-md">
                Create your first week to organize structured lessons and graded assignments chronologically.
              </p>
              <Button variant="secondary" onClick={() => openWeekModal()}>
                Create First Week
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {weekLinksSchemaMissing && (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <div>
                    Week-to-material linking table (<code>course_week_files</code>) is not installed yet.
                    Run <code>migration_week_files.sql</code> in Supabase SQL Editor to enable linking materials from Folders &amp; Materials into weeks.
                  </div>
                </div>
              )}

              {weeks.map((week, idx) => {
                const weekLessons = lessons.filter((l) => l.week_id === week.id)
                const weekAssignments = assignments.filter((a) => a.week_id === week.id)
                const weekMaterials = weekFileLinks
                  .filter((wf) => wf.week_id === week.id)
                  .map((wf) => ({
                    link: wf,
                    file: files.find((f) => f.id === wf.file_id) || null,
                  }))
                  .filter((entry): entry is { link: WeekFileLinkItem; file: CourseFileItem } =>
                    Boolean(entry.file)
                  )

                const lectureMaterials = weekMaterials.filter(
                  (m) => m.link.component_type === 'lecture'
                )
                const tutorialMaterials = weekMaterials.filter(
                  (m) => m.link.component_type === 'tutorial'
                )
                const labMaterials = weekMaterials.filter(
                  (m) => m.link.component_type === 'lab'
                )

                const lectureLessons = weekLessons.filter(
                  (l) => !l.component_type || l.component_type === 'lecture'
                )
                const tutorialLessons = weekLessons.filter((l) => l.component_type === 'tutorial')
                const labLessons = weekLessons.filter((l) => l.component_type === 'lab')

                const lectureAssignments = weekAssignments.filter(
                  (a) => !a.component_type || a.component_type === 'lecture'
                )
                const tutorialAssignments = weekAssignments.filter(
                  (a) => a.component_type === 'tutorial'
                )
                const labAssignments = weekAssignments.filter((a) => a.component_type === 'lab')

                const isExpanded = expandedWeekId === week.id

                return (
                  <div
                    key={week.id}
                    className={`lms-card rounded-xl border transition-all ${
                      isExpanded
                        ? 'border-[var(--blue-border)] shadow-[0_0_15px_rgba(46,111,217,0.1)]'
                        : 'border-slate-800'
                    }`}
                  >
                    <div
                      className="p-4 cursor-pointer flex items-center justify-between bg-slate-800/20 hover:bg-slate-800/40 transition"
                      onClick={() => setExpandedWeekId(isExpanded ? null : week.id)}
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className="flex flex-col items-center gap-1 opacity-40 hover:opacity-100 transition"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => moveWeek(idx, 'up')}
                            disabled={idx === 0}
                            className="hover:text-white disabled:opacity-30"
                          >
                            <ArrowLeft className="w-3 h-3 rotate-90" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveWeek(idx, 'down')}
                            disabled={idx === weeks.length - 1}
                            className="hover:text-white disabled:opacity-30"
                          >
                            <ArrowLeft className="w-3 h-3 -rotate-90" />
                          </button>
                        </div>
                        <div>
                          <h3 className="font-bold text-white text-base flex items-center gap-2">
                            {week.title}
                            {!week.is_active && (
                              <span className="text-[9px] text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded border border-red-500/30">
                                HIDDEN
                              </span>
                            )}
                          </h3>
                          <p className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-1">
                            <Calendar className="w-3 h-3 text-[var(--blue-icon)]" />
                            {week.start_date
                              ? new Date(week.start_date).toLocaleDateString()
                              : 'N/A'}{' '}
                            -{' '}
                            {week.end_date ? new Date(week.end_date).toLocaleDateString() : 'N/A'}
                            <span className="mx-1.5 text-slate-600">•</span>
                            <span>{weekMaterials.length} Materials</span>
                            <span className="mx-1.5 text-slate-600">•</span>
                            <span>{weekLessons.length} Lessons</span>
                            <span className="mx-1.5 text-slate-600">•</span>
                            <span>{weekAssignments.length} Assignments</span>
                          </p>
                        </div>
                      </div>
                      <div
                        className="flex items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openWeekModal(week)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteWeek(week.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-700 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-4 border-t border-slate-800 bg-[var(--bg-primary)]/20 space-y-6">
                        <div className="space-y-4 bg-slate-900/40 p-4 rounded-xl border border-slate-800">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/50 pb-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                              <BookOpen className="w-4 h-4 text-[var(--blue-glow)]" /> Lectures / Main Content
                            </h4>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openLinkMaterialsModal(week.id, 'lecture')}
                                className="text-[10px] bg-[var(--blue-glow)]/15 border border-[var(--blue-border)]/50 hover:bg-[var(--blue-glow)]/25 text-white px-2.5 py-1 rounded flex items-center gap-1 transition cursor-pointer"
                              >
                                <Link2 className="w-3 h-3 text-[var(--blue-glow)]" /> Link Material
                              </button>
                              <button
                                type="button"
                                onClick={() => openLessonModal(null, week.id, 'lecture')}
                                className="text-[10px] bg-slate-800 hover:bg-slate-700 text-white px-2 py-1 rounded flex items-center gap-1 transition cursor-pointer"
                              >
                                <PlusCircle className="w-3 h-3 text-[var(--blue-glow)]" /> Add Lesson
                              </button>
                              <button
                                type="button"
                                onClick={() => openAssignmentModal(null, week.id, 'lecture')}
                                className="text-[10px] bg-slate-800 hover:bg-slate-700 text-white px-2 py-1 rounded flex items-center gap-1 transition cursor-pointer"
                              >
                                <PlusCircle className="w-3 h-3 text-[#9180ff]" /> Add Assignment
                              </button>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <p className="text-[10px] font-semibold text-[var(--blue-glow)] uppercase tracking-wider">
                              Linked Materials ({lectureMaterials.length})
                            </p>
                            {lectureMaterials.length === 0 ? (
                              <p className="text-[11px] text-slate-500 italic pl-1">
                                No lecture files linked from Folders &amp; Materials yet.
                              </p>
                            ) : (
                              lectureMaterials.map(({ link, file }) => {
                                const folderName = folders.find((f) => f.id === file.folder_id)?.name
                                return (
                                  <div
                                    key={link.id}
                                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-800 bg-slate-800/40 hover:border-[var(--blue-border)]/50 transition"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <span className="text-sm shrink-0">
                                        {MATERIAL_FILE_ICONS[file.file_type] || MATERIAL_FILE_ICONS.other}
                                      </span>
                                      <div className="min-w-0">
                                        <p className="text-xs font-semibold text-white truncate" dir="ltr">
                                          {file.name}
                                        </p>
                                        {folderName && (
                                          <p className="text-[10px] text-slate-400">
                                            Folder: {folderName}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <a
                                        href={`/api/go/${file.id}?mode=view`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-1 text-slate-300 hover:text-white transition"
                                        title="Open file"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() => handleUnlinkMaterial(link.id, file.name)}
                                        className="p-1 text-slate-400 hover:text-red-400 transition cursor-pointer"
                                        title="Unlink from week"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )
                              })
                            )}
                          </div>

                          <div className="space-y-2 pt-2 border-t border-slate-800/60">
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                              Lessons ({lectureLessons.length})
                            </p>
                            {lectureLessons.length === 0 ? (
                              <p className="text-[11px] text-slate-500 italic pl-1">
                                No lecture lessons.
                              </p>
                            ) : (
                              lectureLessons.map((lesson) => (
                                <div
                                  key={lesson.id}
                                  className="flex items-center justify-between p-2.5 rounded-lg border border-slate-800 bg-slate-800/40 hover:border-slate-600 transition"
                                >
                                  <div>
                                    <p className="text-sm font-semibold text-white">
                                      {lesson.title}
                                    </p>
                                    <p className="text-[10px] text-slate-400 line-clamp-1">
                                      {lesson.description}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => openLessonModal(lesson)}
                                      className="p-1 text-slate-400 hover:text-white transition"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteLesson(lesson.id)}
                                      className="p-1 text-slate-400 hover:text-red-400 transition"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>

                          <div className="space-y-2 pt-2 border-t border-slate-800/60">
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                              Assignments ({lectureAssignments.length})
                            </p>
                            {lectureAssignments.length === 0 ? (
                              <p className="text-[11px] text-slate-500 italic pl-1">
                                No lecture assignments.
                              </p>
                            ) : (
                              lectureAssignments.map((assignment) => (
                                <div
                                  key={assignment.id}
                                  className="flex items-center justify-between p-2.5 rounded-lg border border-slate-800 bg-slate-800/40 hover:border-slate-600 transition"
                                >
                                  <div>
                                    <p className="text-sm font-semibold text-white">
                                      {assignment.title}
                                    </p>
                                    <p className="text-[10px] text-[var(--cyan-glow)] flex items-center gap-1">
                                      <Clock className="w-3 h-3" />{' '}
                                      {assignment.due_date
                                        ? new Date(assignment.due_date).toLocaleDateString()
                                        : 'No due date'}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => openAssignmentModal(assignment)}
                                      className="p-1 text-slate-400 hover:text-white transition"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteAssignment(assignment.id)}
                                      className="p-1 text-slate-400 hover:text-red-400 transition"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        {course?.has_tutorial && (
                          <div className="space-y-4 bg-amber-500/5 p-4 rounded-xl border border-amber-500/30">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 pb-2">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                                <GraduationCap className="w-4 h-4 text-amber-400" /> Tutorial Component
                              </h4>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openLinkMaterialsModal(week.id, 'tutorial')}
                                  className="text-[10px] bg-amber-500/25 border border-amber-500/50 hover:bg-amber-500/35 text-amber-100 px-2.5 py-1 rounded flex items-center gap-1 transition cursor-pointer"
                                >
                                  <Link2 className="w-3 h-3" /> Link Material
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openLessonModal(null, week.id, 'tutorial')}
                                  className="text-[10px] bg-amber-500/20 border border-amber-500/40 hover:bg-amber-500/30 text-amber-200 px-2 py-1 rounded flex items-center gap-1 transition cursor-pointer"
                                >
                                  <PlusCircle className="w-3 h-3" /> Add Tutorial Lesson
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAssignmentModal(null, week.id, 'tutorial')}
                                  className="text-[10px] bg-amber-500/20 border border-amber-500/40 hover:bg-amber-500/30 text-amber-200 px-2 py-1 rounded flex items-center gap-1 transition cursor-pointer"
                                >
                                  <PlusCircle className="w-3 h-3" /> Add Tutorial Assignment
                                </button>
                              </div>
                            </div>

                            <div className="space-y-2">
                              <p className="text-[10px] font-semibold text-amber-300 uppercase tracking-wider">
                                Linked Tutorial Materials ({tutorialMaterials.length})
                              </p>
                              {tutorialMaterials.length === 0 ? (
                                <p className="text-[11px] text-slate-500 italic pl-1">
                                  No tutorial files linked from Folders &amp; Materials yet.
                                </p>
                              ) : (
                                tutorialMaterials.map(({ link, file }) => {
                                  const folderName = folders.find((f) => f.id === file.folder_id)?.name
                                  return (
                                    <div
                                      key={link.id}
                                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-amber-500/20 bg-slate-900/60 hover:border-amber-500/50 transition"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="text-sm shrink-0">
                                          {MATERIAL_FILE_ICONS[file.file_type] || MATERIAL_FILE_ICONS.other}
                                        </span>
                                        <div className="min-w-0">
                                          <p className="text-xs font-semibold text-white truncate" dir="ltr">
                                            {file.name}
                                          </p>
                                          {folderName && (
                                            <p className="text-[10px] text-slate-400">
                                              Folder: {folderName}
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <a
                                          href={`/api/go/${file.id}?mode=view`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="p-1 text-slate-300 hover:text-white transition"
                                          title="Open file"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5" />
                                        </a>
                                        <button
                                          type="button"
                                          onClick={() => handleUnlinkMaterial(link.id, file.name)}
                                          className="p-1 text-slate-400 hover:text-red-400 transition cursor-pointer"
                                          title="Unlink from week"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  )
                                })
                              )}
                            </div>

                            <div className="space-y-2 pt-2 border-t border-amber-500/20">
                              <p className="text-[10px] font-semibold text-amber-400/80 uppercase tracking-wider">
                                Tutorial Lessons ({tutorialLessons.length})
                              </p>
                              {tutorialLessons.length === 0 ? (
                                <p className="text-[11px] text-slate-500 italic pl-1">
                                  No tutorial lessons.
                                </p>
                              ) : (
                                tutorialLessons.map((lesson) => (
                                  <div
                                    key={lesson.id}
                                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-800 bg-slate-900/60 hover:border-amber-500/40 transition"
                                  >
                                    <div>
                                      <p className="text-sm font-semibold text-white">
                                        {lesson.title}
                                      </p>
                                      <p className="text-[10px] text-slate-400 line-clamp-1">
                                        {lesson.description}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openLessonModal(lesson)}
                                        className="p-1 text-slate-400 hover:text-white transition"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteLesson(lesson.id)}
                                        className="p-1 text-slate-400 hover:text-red-400 transition"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>

                            <div className="space-y-2 pt-2 border-t border-amber-500/20">
                              <p className="text-[10px] font-semibold text-amber-400/80 uppercase tracking-wider">
                                Tutorial Assignments ({tutorialAssignments.length})
                              </p>
                              {tutorialAssignments.length === 0 ? (
                                <p className="text-[11px] text-slate-500 italic pl-1">
                                  No tutorial assignments.
                                </p>
                              ) : (
                                tutorialAssignments.map((assignment) => (
                                  <div
                                    key={assignment.id}
                                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-800 bg-slate-900/60 hover:border-amber-500/40 transition"
                                  >
                                    <div>
                                      <p className="text-sm font-semibold text-white">
                                        {assignment.title}
                                      </p>
                                      <p className="text-[10px] text-amber-300 flex items-center gap-1">
                                        <Clock className="w-3 h-3" />{' '}
                                        {assignment.due_date
                                          ? new Date(assignment.due_date).toLocaleDateString()
                                          : 'No due date'}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openAssignmentModal(assignment)}
                                        className="p-1 text-slate-400 hover:text-white transition"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteAssignment(assignment.id)}
                                        className="p-1 text-slate-400 hover:text-red-400 transition"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        )}

                        {course?.has_lab && (
                          <div className="space-y-4 bg-cyan-500/5 p-4 rounded-xl border border-cyan-500/30">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-500/30 pb-2">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                                <Laptop className="w-4 h-4 text-cyan-400" /> Lab Component
                              </h4>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openLinkMaterialsModal(week.id, 'lab')}
                                  className="text-[10px] bg-cyan-500/25 border border-cyan-500/50 hover:bg-cyan-500/35 text-cyan-100 px-2.5 py-1 rounded flex items-center gap-1 transition cursor-pointer"
                                >
                                  <Link2 className="w-3 h-3" /> Link Material
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openLessonModal(null, week.id, 'lab')}
                                  className="text-[10px] bg-cyan-500/20 border border-cyan-500/40 hover:bg-cyan-500/30 text-cyan-200 px-2 py-1 rounded flex items-center gap-1 transition cursor-pointer"
                                >
                                  <PlusCircle className="w-3 h-3" /> Add Lab Lesson
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAssignmentModal(null, week.id, 'lab')}
                                  className="text-[10px] bg-cyan-500/20 border border-cyan-500/40 hover:bg-cyan-500/30 text-cyan-200 px-2 py-1 rounded flex items-center gap-1 transition cursor-pointer"
                                >
                                  <PlusCircle className="w-3 h-3" /> Add Lab Assignment
                                </button>
                              </div>
                            </div>

                            <div className="space-y-2">
                              <p className="text-[10px] font-semibold text-cyan-300 uppercase tracking-wider">
                                Linked Lab Materials ({labMaterials.length})
                              </p>
                              {labMaterials.length === 0 ? (
                                <p className="text-[11px] text-slate-500 italic pl-1">
                                  No lab files linked from Folders &amp; Materials yet.
                                </p>
                              ) : (
                                labMaterials.map(({ link, file }) => {
                                  const folderName = folders.find((f) => f.id === file.folder_id)?.name
                                  return (
                                    <div
                                      key={link.id}
                                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-cyan-500/20 bg-slate-900/60 hover:border-cyan-500/50 transition"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="text-sm shrink-0">
                                          {MATERIAL_FILE_ICONS[file.file_type] || MATERIAL_FILE_ICONS.other}
                                        </span>
                                        <div className="min-w-0">
                                          <p className="text-xs font-semibold text-white truncate" dir="ltr">
                                            {file.name}
                                          </p>
                                          {folderName && (
                                            <p className="text-[10px] text-slate-400">
                                              Folder: {folderName}
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <a
                                          href={`/api/go/${file.id}?mode=view`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="p-1 text-slate-300 hover:text-white transition"
                                          title="Open file"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5" />
                                        </a>
                                        <button
                                          type="button"
                                          onClick={() => handleUnlinkMaterial(link.id, file.name)}
                                          className="p-1 text-slate-400 hover:text-red-400 transition cursor-pointer"
                                          title="Unlink from week"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  )
                                })
                              )}
                            </div>

                            <div className="space-y-2 pt-2 border-t border-cyan-500/20">
                              <p className="text-[10px] font-semibold text-cyan-400/80 uppercase tracking-wider">
                                Lab Lessons ({labLessons.length})
                              </p>
                              {labLessons.length === 0 ? (
                                <p className="text-[11px] text-slate-500 italic pl-1">
                                  No lab lessons.
                                </p>
                              ) : (
                                labLessons.map((lesson) => (
                                  <div
                                    key={lesson.id}
                                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-800 bg-slate-900/60 hover:border-cyan-500/40 transition"
                                  >
                                    <div>
                                      <p className="text-sm font-semibold text-white">
                                        {lesson.title}
                                      </p>
                                      <p className="text-[10px] text-slate-400 line-clamp-1">
                                        {lesson.description}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openLessonModal(lesson)}
                                        className="p-1 text-slate-400 hover:text-white transition"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteLesson(lesson.id)}
                                        className="p-1 text-slate-400 hover:text-red-400 transition"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>

                            <div className="space-y-2 pt-2 border-t border-cyan-500/20">
                              <p className="text-[10px] font-semibold text-cyan-400/80 uppercase tracking-wider">
                                Lab Assignments ({labAssignments.length})
                              </p>
                              {labAssignments.length === 0 ? (
                                <p className="text-[11px] text-slate-500 italic pl-1">
                                  No lab assignments.
                                </p>
                              ) : (
                                labAssignments.map((assignment) => (
                                  <div
                                    key={assignment.id}
                                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-800 bg-slate-900/60 hover:border-cyan-500/40 transition"
                                  >
                                    <div>
                                      <p className="text-sm font-semibold text-white">
                                        {assignment.title}
                                      </p>
                                      <p className="text-[10px] text-cyan-300 flex items-center gap-1">
                                        <Clock className="w-3 h-3" />{' '}
                                        {assignment.due_date
                                          ? new Date(assignment.due_date).toLocaleDateString()
                                          : 'No due date'}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openAssignmentModal(assignment)}
                                        className="p-1 text-slate-400 hover:text-white transition"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteAssignment(assignment.id)}
                                        className="p-1 text-slate-400 hover:text-red-400 transition"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Rename Folder Modal */}
      <Modal
        isOpen={!!renamingFolder}
        onClose={() => setRenamingFolder(null)}
        title="Rename Folder"
        footer={
          <>
            <Button variant="secondary" type="button" onClick={() => setRenamingFolder(null)}>
              Cancel
            </Button>
            <Button type="submit" form="ccm-rename-folder-form" isLoading={submitting}>
              Save
            </Button>
          </>
        }
      >
        <form id="ccm-rename-folder-form" onSubmit={handleRenameFolderSubmit} className="space-y-4">
          <Input
            label="Folder Name"
            required
            value={renameFolderName}
            onChange={(e) => setRenameFolderName(e.target.value)}
          />
          <Input
            label="Arabic Name (Optional)"
            value={renameFolderAr}
            onChange={(e) => setRenameFolderAr(e.target.value)}
          />
        </form>
      </Modal>

      {/* Rename / Edit File Modal */}
      <Modal
        isOpen={!!renamingFile}
        onClose={() => setRenamingFile(null)}
        title="Edit Material File"
        footer={
          <>
            <Button variant="secondary" type="button" onClick={() => setRenamingFile(null)}>
              Cancel
            </Button>
            <Button type="submit" form="ccm-rename-file-form" isLoading={submitting}>
              Save
            </Button>
          </>
        }
      >
        <form id="ccm-rename-file-form" onSubmit={handleRenameFileSubmit} className="space-y-4">
          <Input
            label="File Name"
            required
            value={renameFileName}
            onChange={(e) => setRenameFileName(e.target.value)}
          />
          <Input
            label="Description / Note (Optional)"
            value={renameFileDesc}
            onChange={(e) => setRenameFileDesc(e.target.value)}
          />

          {weeks.length > 0 && !weekLinksSchemaMissing && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Component Type in Weeks
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['lecture', 'tutorial', 'lab'] as const).map((comp) => (
                    <label
                      key={comp}
                      className={`flex items-center justify-center gap-1.5 p-2 rounded-lg border text-xs font-medium cursor-pointer transition ${
                        editFileComponentType === comp
                          ? 'border-[var(--blue-glow)] bg-[var(--blue-glow)]/15 text-white'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="editFileComponent"
                        checked={editFileComponentType === comp}
                        onChange={() => setEditFileComponentType(comp)}
                        className="accent-[var(--blue-glow)]"
                      />
                      <span className="capitalize">{comp}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Linked Weeks ({editFileWeekIds.length} selected)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {weeks.map((wk) => {
                    const checked = editFileWeekIds.includes(wk.id)
                    return (
                      <label
                        key={wk.id}
                        className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition ${
                          checked
                            ? 'border-[var(--blue-border)] bg-[var(--blue-glow)]/15 text-white font-semibold'
                            : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setEditFileWeekIds((prev) =>
                              e.target.checked
                                ? [...prev, wk.id]
                                : prev.filter((id) => id !== wk.id)
                            )
                          }}
                          className="accent-[var(--blue-glow)]"
                        />
                        <span className="truncate">{wk.title}</span>
                      </label>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Link Materials from Folders & Materials to Week Modal */}
      <Modal
        isOpen={!!linkingWeekTarget}
        onClose={() => setLinkingWeekTarget(null)}
        title={`Link Materials to ${
          weeks.find((w) => w.id === linkingWeekTarget?.weekId)?.title || 'Week'
        } (${linkingWeekTarget?.componentType || 'lecture'})`}
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button
              variant="secondary"
              type="button"
              onClick={() => setLinkingWeekTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="ccm-link-materials-form"
              isLoading={submitting}
              disabled={selectedLinkFileIds.length === 0}
            >
              Link Selected ({selectedLinkFileIds.length})
            </Button>
          </>
        }
      >
        <form id="ccm-link-materials-form" onSubmit={handleAssignMaterialsSubmit} className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={linkSearchQuery}
              onChange={(e) => setLinkSearchQuery(e.target.value)}
              placeholder="Search files in Folders & Materials..."
              className="w-full bg-[var(--bg-primary)]/60 border border-[var(--blue-border)]/40 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[var(--blue-border)]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setLinkFolderFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                linkFolderFilter === 'all'
                  ? 'border-[var(--blue-border)] bg-[var(--blue-glow)]/20 text-white'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
              }`}
            >
              All Folders ({files.length})
            </button>
            {folders.map((folder) => {
              const count = files.filter((f) => f.folder_id === folder.id).length
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setLinkFolderFilter(folder.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                    linkFolderFilter === folder.id
                      ? 'border-[var(--blue-border)] bg-[var(--blue-glow)]/20 text-white'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
                  }`}
                >
                  {folder.name} ({count})
                </button>
              )
            })}
          </div>

          {(() => {
            const q = linkSearchQuery.trim().toLowerCase()
            const candidateFiles = files.filter((f) => {
              if (linkFolderFilter !== 'all' && f.folder_id !== linkFolderFilter) return false
              if (!q) return true
              return (
                f.name.toLowerCase().includes(q) ||
                (f.description || '').toLowerCase().includes(q)
              )
            })

            if (candidateFiles.length === 0) {
              return (
                <div className="p-6 text-center text-xs text-slate-400 border border-slate-800 rounded-xl bg-slate-900/40">
                  No material files match your filter. Add files in Folders &amp; Materials first.
                </div>
              )
            }

            return (
              <div className="space-y-2">
                {candidateFiles.map((file) => {
                  const alreadyInTargetWeek = weekFileLinks.some(
                    (wf) =>
                      wf.week_id === linkingWeekTarget?.weekId && wf.file_id === file.id
                  )
                  const otherWeekNames = weekFileLinks
                    .filter(
                      (wf) =>
                        wf.file_id === file.id && wf.week_id !== linkingWeekTarget?.weekId
                    )
                    .map((wf) => weeks.find((w) => w.id === wf.week_id)?.title)
                    .filter(Boolean)
                  const checked = selectedLinkFileIds.includes(file.id)
                  const folderName = folders.find((f) => f.id === file.folder_id)?.name

                  return (
                    <label
                      key={file.id}
                      className={`flex items-start gap-3 p-3 rounded-xl border text-xs transition ${
                        alreadyInTargetWeek
                          ? 'border-emerald-500/30 bg-emerald-500/5 opacity-75 cursor-not-allowed'
                          : checked
                          ? 'border-[var(--blue-border)] bg-[var(--blue-glow)]/15 cursor-pointer'
                          : 'border-slate-800 bg-slate-900/50 hover:border-slate-700 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={alreadyInTargetWeek}
                        checked={alreadyInTargetWeek || checked}
                        onChange={(e) => {
                          if (alreadyInTargetWeek) return
                          setSelectedLinkFileIds((prev) =>
                            e.target.checked
                              ? [...prev, file.id]
                              : prev.filter((id) => id !== file.id)
                          )
                        }}
                        className="mt-0.5 accent-[var(--blue-glow)]"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>
                            {MATERIAL_FILE_ICONS[file.file_type] || MATERIAL_FILE_ICONS.other}
                          </span>
                          <span className="font-semibold text-white truncate" dir="ltr">
                            {file.name}
                          </span>
                          {folderName && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                              {folderName}
                            </span>
                          )}
                          {alreadyInTargetWeek && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              Already linked
                            </span>
                          )}
                        </div>
                        {otherWeekNames.length > 0 && (
                          <p className="text-[10px] text-slate-400">
                            Also linked to: {otherWeekNames.join(', ')}
                          </p>
                        )}
                      </div>
                    </label>
                  )
                })}
              </div>
            )
          })()}
        </form>
      </Modal>

      {/* Week Modal */}
      <Modal
        isOpen={isWeekModalOpen}
        onClose={() => setIsWeekModalOpen(false)}
        title={editingWeek ? 'Edit Week' : 'Add Week'}
        footer={
          <>
            <Button variant="secondary" type="button" onClick={() => setIsWeekModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="ccm-week-form" isLoading={submitting}>
              Save
            </Button>
          </>
        }
      >
        <form id="ccm-week-form" onSubmit={saveWeek} className="space-y-4">
          <Input
            label="Week Title"
            required
            value={weekTitle}
            onChange={(e) => setWeekTitle(e.target.value)}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Start Date"
              type="date"
              value={weekStart}
              onChange={(e) => setWeekStart(e.target.value)}
            />
            <Input
              label="End Date"
              type="date"
              value={weekEnd}
              onChange={(e) => setWeekEnd(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-white">
            <input
              type="checkbox"
              checked={weekActive}
              onChange={(e) => setWeekActive(e.target.checked)}
              className="accent-[var(--red-action)]"
            />
            Visible to Students
          </label>
        </form>
      </Modal>

      {/* Lesson Modal */}
      <Modal
        isOpen={isLessonModalOpen}
        onClose={() => setIsLessonModalOpen(false)}
        title={editingLesson ? 'Edit Lesson' : 'Add Lesson'}
        footer={
          <>
            <Button variant="secondary" type="button" onClick={() => setIsLessonModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="ccm-lesson-form" isLoading={submitting}>
              Save
            </Button>
          </>
        }
      >
        <form id="ccm-lesson-form" onSubmit={saveLesson} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Target Week</label>
            <select
              value={lessonWeekId}
              onChange={(e) => setLessonWeekId(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-xs text-white"
            >
              <option value="">-- No Week --</option>
              {weeks.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Component Type</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex items-center justify-center gap-1.5 p-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-white cursor-pointer hover:border-[var(--blue-glow)]">
                <input
                  type="radio"
                  name="lessonType"
                  value="lecture"
                  checked={lessonComponentType === 'lecture'}
                  onChange={() => setLessonComponentType('lecture')}
                  className="accent-[var(--blue-glow)]"
                />
                Lecture 📖
              </label>
              <label
                className={`flex items-center justify-center gap-1.5 p-2 rounded-lg border text-xs font-medium ${
                  course?.has_tutorial
                    ? 'border-slate-700 bg-slate-900 text-white cursor-pointer hover:border-amber-500/50'
                    : 'border-slate-800 bg-slate-950 text-slate-600 cursor-not-allowed opacity-50'
                }`}
              >
                <input
                  type="radio"
                  name="lessonType"
                  value="tutorial"
                  disabled={!course?.has_tutorial}
                  checked={lessonComponentType === 'tutorial'}
                  onChange={() => setLessonComponentType('tutorial')}
                  className="accent-amber-400"
                />
                Tutorial 🎓
              </label>
              <label
                className={`flex items-center justify-center gap-1.5 p-2 rounded-lg border text-xs font-medium ${
                  course?.has_lab
                    ? 'border-slate-700 bg-slate-900 text-white cursor-pointer hover:border-cyan-500/50'
                    : 'border-slate-800 bg-slate-950 text-slate-600 cursor-not-allowed opacity-50'
                }`}
              >
                <input
                  type="radio"
                  name="lessonType"
                  value="lab"
                  disabled={!course?.has_lab}
                  checked={lessonComponentType === 'lab'}
                  onChange={() => setLessonComponentType('lab')}
                  className="accent-cyan-400"
                />
                Lab 💻
              </label>
            </div>
          </div>

          <Input
            label="Lesson Title"
            required
            value={lessonTitle}
            onChange={(e) => setLessonTitle(e.target.value)}
          />
          <Input
            label="Short Description"
            value={lessonDesc}
            onChange={(e) => setLessonDesc(e.target.value)}
          />
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">
              Content (Markdown)
            </label>
            <textarea
              rows={4}
              value={lessonContent}
              onChange={(e) => setLessonContent(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-xs text-white"
            />
          </div>
          <Input
            label="Video URL"
            value={lessonVideo}
            onChange={(e) => setLessonVideo(e.target.value)}
          />
        </form>
      </Modal>

      {/* Assignment Modal */}
      <Modal
        isOpen={isAssignmentModalOpen}
        onClose={() => setIsAssignmentModalOpen(false)}
        title={editingAssignment ? 'Edit Assignment' : 'Add Assignment'}
        footer={
          <>
            <Button
              variant="secondary"
              type="button"
              onClick={() => setIsAssignmentModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="ccm-assignment-form" isLoading={submitting}>
              Save
            </Button>
          </>
        }
      >
        <form id="ccm-assignment-form" onSubmit={saveAssignment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Target Week</label>
            <select
              value={assignmentWeekId}
              onChange={(e) => setAssignmentWeekId(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-xs text-white"
            >
              <option value="">-- No Week --</option>
              {weeks.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Component Type</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex items-center justify-center gap-1.5 p-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-white cursor-pointer hover:border-[var(--blue-glow)]">
                <input
                  type="radio"
                  name="assignmentType"
                  value="lecture"
                  checked={assignmentComponentType === 'lecture'}
                  onChange={() => setAssignmentComponentType('lecture')}
                  className="accent-[var(--blue-glow)]"
                />
                Lecture 📖
              </label>
              <label
                className={`flex items-center justify-center gap-1.5 p-2 rounded-lg border text-xs font-medium ${
                  course?.has_tutorial
                    ? 'border-slate-700 bg-slate-900 text-white cursor-pointer hover:border-amber-500/50'
                    : 'border-slate-800 bg-slate-950 text-slate-600 cursor-not-allowed opacity-50'
                }`}
              >
                <input
                  type="radio"
                  name="assignmentType"
                  value="tutorial"
                  disabled={!course?.has_tutorial}
                  checked={assignmentComponentType === 'tutorial'}
                  onChange={() => setAssignmentComponentType('tutorial')}
                  className="accent-amber-400"
                />
                Tutorial 🎓
              </label>
              <label
                className={`flex items-center justify-center gap-1.5 p-2 rounded-lg border text-xs font-medium ${
                  course?.has_lab
                    ? 'border-slate-700 bg-slate-900 text-white cursor-pointer hover:border-cyan-500/50'
                    : 'border-slate-800 bg-slate-950 text-slate-600 cursor-not-allowed opacity-50'
                }`}
              >
                <input
                  type="radio"
                  name="assignmentType"
                  value="lab"
                  disabled={!course?.has_lab}
                  checked={assignmentComponentType === 'lab'}
                  onChange={() => setAssignmentComponentType('lab')}
                  className="accent-cyan-400"
                />
                Lab 💻
              </label>
            </div>
          </div>

          <Input
            label="Assignment Title"
            required
            value={assignmentTitle}
            onChange={(e) => setAssignmentTitle(e.target.value)}
          />
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Instructions</label>
            <textarea
              rows={3}
              value={assignmentDesc}
              onChange={(e) => setAssignmentDesc(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Due Date"
              type="date"
              value={assignmentDue}
              onChange={(e) => setAssignmentDue(e.target.value)}
            />
            <Input
              label="Max Score"
              type="number"
              value={assignmentScore}
              onChange={(e) => setAssignmentScore(Number(e.target.value))}
            />
          </div>
        </form>
      </Modal>
    </div>
  )
}
