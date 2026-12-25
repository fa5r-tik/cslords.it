'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import type { EnrollmentMode } from '@/types/database.types'
import {
  createSemesterAction,
  updateSemesterAction,
  toggleSemesterModeAction,
  toggleSemesterActiveAction,
  deleteSemesterAction,
} from '@/app/(app)/admin/semesterActions'
import {
  Clock,
  PlusCircle,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ToggleLeft,
  ToggleRight,
  BookOpen,
  Eye,
  EyeOff,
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
  created_at: string
  level?: Level | null
  courseCount?: number
}

interface SemestersManagerTabProps {
  onSemestersChange?: () => void | Promise<void>
}

function formatSemesterLabel(sem: Pick<Semester, 'name' | 'semester_number'>): string {
  const cleanName = sem.name.trim()
  if (cleanName.toLowerCase() === `semester ${sem.semester_number}`) {
    return cleanName
  }
  return `${cleanName} (Semester ${sem.semester_number})`
}

function formatCourseCount(count: number): string {
  return `${count} ${count === 1 ? 'Course' : 'Courses'}`
}

export function SemestersManagerTab({ onSemestersChange }: SemestersManagerTabProps) {
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [levels, setLevels] = useState<Level[]>([])
  const [loading, setLoading] = useState(true)

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingSemester, setEditingSemester] = useState<Semester | null>(null)
  const [levelIdInput, setLevelIdInput] = useState('')
  const [nameInput, setNameInput] = useState('Semester 1')
  const [numberInput, setNumberInput] = useState<number>(1)
  const [modeInput, setModeInput] = useState<EnrollmentMode>('Automatic')
  const [isActiveInput, setIsActiveInput] = useState<boolean>(true)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const supabase = useMemo(() => createClient(), [])

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text })
    setTimeout(() => setToastMsg(null), 4000)
  }, [])

  const fetchSemestersData = useCallback(async () => {
    const [levelsRes, semRes, coursesRes] = await Promise.all([
      supabase.from('levels').select('*').order('level_number', { ascending: true }),
      supabase.from('semesters').select('*, level:levels(*)').order('created_at', { ascending: true }),
      supabase.from('courses').select('semester_id'),
    ])

    const fetchedLevels: Level[] = (levelsRes.data as Level[]) || []
    const fetchedSemesters: Semester[] = (semRes.data as unknown as Semester[]) || []
    const fetchedCourses = coursesRes.data || []

    const courseCounts = new Map<string, number>()
    for (const c of fetchedCourses) {
      if (c.semester_id) {
        courseCounts.set(c.semester_id, (courseCounts.get(c.semester_id) || 0) + 1)
      }
    }

    const formatted = fetchedSemesters
      .map((s) => ({
        ...s,
        courseCount: courseCounts.get(s.id) || 0,
      }))
      .sort((a, b) => {
        const lvlDiff = (a.level?.level_number ?? 99) - (b.level?.level_number ?? 99)
        if (lvlDiff !== 0) return lvlDiff
        return a.semester_number - b.semester_number
      })

    return { fetchedLevels, formatted }
  }, [supabase])

  const loadData = useCallback(async () => {
    setLoading(true)
    const { fetchedLevels, formatted } = await fetchSemestersData()
    setLevels(fetchedLevels)
    setSemesters(formatted)
    setLoading(false)
  }, [fetchSemestersData])

  useEffect(() => {
    let active = true
    fetchSemestersData().then(({ fetchedLevels, formatted }) => {
      if (!active) return
      setLevels(fetchedLevels)
      setSemesters(formatted)
      if (fetchedLevels.length > 0) {
        setLevelIdInput((prev) => prev || fetchedLevels[0].id)
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [fetchSemestersData])

  const openCreateModal = () => {
    setEditingSemester(null)
    setNameInput('Semester 1')
    setNumberInput(1)
    setModeInput('Automatic')
    setIsActiveInput(true)
    if (levels.length > 0) setLevelIdInput(levels[0].id)
    setFormError(null)
    setIsModalOpen(true)
  }

  const openEditModal = (sem: Semester) => {
    setEditingSemester(sem)
    setNameInput(sem.name)
    setNumberInput(sem.semester_number)
    setModeInput(sem.enrollment_mode)
    setIsActiveInput(sem.is_active !== false)
    setLevelIdInput(sem.level_id)
    setFormError(null)
    setIsModalOpen(true)
  }

  const handleSaveSemester = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!levelIdInput) {
      setFormError('Please select a target Academic Level')
      return
    }

    setSubmitting(true)
    setFormError(null)

    const payload = {
      level_id: levelIdInput,
      name: nameInput.trim(),
      semester_number: Number(numberInput),
      enrollment_mode: modeInput,
      is_active: isActiveInput,
    }

    try {
      if (editingSemester) {
        await updateSemesterAction(editingSemester.id, payload)
      } else {
        await createSemesterAction(payload)
      }
      setIsModalOpen(false)
      showToast('success', editingSemester ? 'Semester updated!' : 'Semester created!')
      await loadData()
      await onSemestersChange?.()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Operation failed.'
      setFormError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleMode = async (sem: Semester) => {
    const nextMode: EnrollmentMode = sem.enrollment_mode === 'Automatic' ? 'Manual' : 'Automatic'
    try {
      await toggleSemesterModeAction(sem.id, nextMode)
      showToast('success', `${sem.level?.name || ''} — ${sem.name} mode switched to ${nextMode}`)
      await loadData()
      await onSemestersChange?.()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to toggle mode.'
      showToast('error', msg)
    }
  }

  const handleToggleActive = async (sem: Semester) => {
    const nextActive = sem.is_active === false
    try {
      await toggleSemesterActiveAction(sem.id, nextActive)
      showToast(
        'success',
        `${sem.level?.name || ''} — ${sem.name} is now ${nextActive ? 'Active (Visible)' : 'Inactive (Hidden)'}`
      )
      await loadData()
      await onSemestersChange?.()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update semester status.'
      showToast('error', msg)
    }
  }

  const handleDeleteSemester = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete ${name}?`)) return
    try {
      await deleteSemesterAction(id)
      showToast('success', `${name} deleted.`)
      await loadData()
      await onSemestersChange?.()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete semester.'
      showToast('error', msg)
    }
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-400 shrink-0" /> Semester &amp; Enrollment Engine
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Configure semesters per academic year and toggle enrollment modes (
            <strong>Automatic</strong> vs <strong>Manual Selection</strong>).
          </p>
        </div>

        <Button onClick={openCreateModal} size="sm" className="shrink-0">
          <PlusCircle className="w-4 h-4" /> Create Semester
        </Button>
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
          <span>{toastMsg.text}</span>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : semesters.length === 0 ? (
        <div className="lms-card p-8 text-center text-xs text-slate-400">
          No semesters configured yet. Click &ldquo;Create Semester&rdquo; to add one.
        </div>
      ) : (
        <>
          {/* Mobile Cards View */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {semesters.map((sem) => (
              <div key={sem.id} className="lms-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <Badge variant="blue">{sem.level?.name || 'Level'}</Badge>
                    <h3 className="text-sm font-bold text-white truncate">
                      {formatSemesterLabel(sem)}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(sem)}
                      className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                      title="Edit Semester"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSemester(sem.id, sem.name)}
                      className="p-2 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-500/20 transition cursor-pointer"
                      title="Delete Semester"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/70 text-xs">
                  <button
                    type="button"
                    onClick={() => handleToggleMode(sem)}
                    className="inline-flex items-center gap-1.5 focus:outline-none cursor-pointer"
                    title="Click to toggle enrollment mode"
                  >
                    {sem.enrollment_mode === 'Automatic' ? (
                      <span className="text-emerald-400 font-semibold flex items-center gap-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 text-xs transition">
                        <ToggleRight className="w-4 h-4 text-emerald-400" /> Automatic
                      </span>
                    ) : (
                      <span className="text-amber-300 font-semibold flex items-center gap-1.5 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-1 rounded-full border border-amber-500/30 text-xs transition">
                        <ToggleLeft className="w-4 h-4 text-amber-400" /> Manual Selection
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleActive(sem)}
                    className="inline-flex items-center gap-1.5 focus:outline-none cursor-pointer"
                    title="Click to show or hide semester"
                  >
                    {sem.is_active !== false ? (
                      <span className="text-sky-300 font-semibold flex items-center gap-1 bg-sky-500/10 hover:bg-sky-500/20 px-2.5 py-1 rounded-full border border-sky-500/30 text-xs transition">
                        <Eye className="w-3.5 h-3.5 text-sky-400" /> Active
                      </span>
                    ) : (
                      <span className="text-slate-400 font-semibold flex items-center gap-1 bg-slate-800/70 hover:bg-slate-800 px-2.5 py-1 rounded-full border border-slate-700 text-xs transition">
                        <EyeOff className="w-3.5 h-3.5 text-slate-400" /> Inactive
                      </span>
                    )}
                  </button>

                  <span className="inline-flex items-center gap-1 text-slate-300 font-medium">
                    <BookOpen className="w-3.5 h-3.5 text-[var(--blue-glow)]" />{' '}
                    {formatCourseCount(sem.courseCount || 0)}
                  </span>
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
                    <th className="p-4">Academic Level</th>
                    <th className="p-4">Semester</th>
                    <th className="p-4 text-center">Status</th>
                    <th className="p-4 text-center">Enrollment Mode</th>
                    <th className="p-4 text-center">Assigned Courses</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {semesters.map((sem) => (
                    <tr key={sem.id} className="hover:bg-slate-800/40 transition">
                      <td className="p-4 font-bold text-white whitespace-nowrap">
                        <Badge variant="blue">{sem.level?.name || 'Level'}</Badge>
                      </td>
                      <td className="p-4 font-medium text-slate-200 whitespace-nowrap">
                        {formatSemesterLabel(sem)}
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(sem)}
                          className="inline-flex items-center gap-1.5 focus:outline-none cursor-pointer"
                          title="Click to show or hide semester for students"
                        >
                          {sem.is_active !== false ? (
                            <span className="text-sky-300 font-semibold inline-flex items-center gap-1.5 bg-sky-500/10 hover:bg-sky-500/20 px-3 py-1 rounded-full border border-sky-500/30 text-xs transition">
                              <Eye className="w-3.5 h-3.5 text-sky-400" /> Active
                            </span>
                          ) : (
                            <span className="text-slate-400 font-semibold inline-flex items-center gap-1.5 bg-slate-800/70 hover:bg-slate-800 px-3 py-1 rounded-full border border-slate-700 text-xs transition">
                              <EyeOff className="w-3.5 h-3.5 text-slate-400" /> Inactive
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleMode(sem)}
                          className="inline-flex items-center gap-1.5 focus:outline-none cursor-pointer"
                          title="Click to toggle enrollment mode"
                        >
                          {sem.enrollment_mode === 'Automatic' ? (
                            <span className="text-emerald-400 font-semibold flex items-center gap-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 text-xs transition">
                              <ToggleRight className="w-4 h-4 text-emerald-400" /> Automatic
                            </span>
                          ) : (
                            <span className="text-amber-300 font-semibold flex items-center gap-1.5 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-1 rounded-full border border-amber-500/30 text-xs transition">
                              <ToggleLeft className="w-4 h-4 text-amber-400" /> Manual Selection
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-slate-300 font-medium">
                          <BookOpen className="w-3.5 h-3.5 text-[var(--blue-glow)]" />{' '}
                          {formatCourseCount(sem.courseCount || 0)}
                        </span>
                      </td>
                      <td className="p-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(sem)}
                            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                            title="Edit Semester"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSemester(sem.id, sem.name)}
                            className="p-1.5 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-500/20 transition cursor-pointer"
                            title="Delete Semester"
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
        title={editingSemester ? `Edit Semester (${editingSemester.name})` : 'Create Semester'}
        footer={
          <>
            <Button variant="secondary" type="button" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="semester-modal-form" isLoading={submitting}>
              {editingSemester ? 'Update Semester' : 'Create Semester'}
            </Button>
          </>
        }
      >
        <form id="semester-modal-form" onSubmit={handleSaveSemester} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-400 text-xs font-medium">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
              Target Academic Level
            </label>
            <select
              value={levelIdInput}
              onChange={(e) => setLevelIdInput(e.target.value)}
              className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-[var(--blue-border)]"
            >
              {levels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} (Level {l.level_number})
                </option>
              ))}
            </select>
          </div>

          <Input
            label="Semester Name"
            required
            placeholder="e.g. Semester 1"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                Semester Number
              </label>
              <select
                value={numberInput}
                onChange={(e) => setNumberInput(Number(e.target.value))}
                className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-[var(--blue-border)]"
              >
                <option value={1}>1 - Semester 1</option>
                <option value={2}>2 - Semester 2</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                Enrollment Mode
              </label>
              <select
                value={modeInput}
                onChange={(e) => setModeInput(e.target.value as EnrollmentMode)}
                className="w-full bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-[var(--blue-border)]"
              >
                <option value="Automatic">Automatic (Auto-enroll all students)</option>
                <option value="Manual">Manual (Students choose courses)</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg-primary)]/50 border border-slate-700/80 cursor-pointer">
            <div>
              <span className="text-xs font-bold text-white block">Active Semester</span>
              <span className="text-[11px] text-slate-400">
                When disabled, this semester and its courses are hidden from students.
              </span>
            </div>
            <input
              type="checkbox"
              checked={isActiveInput}
              onChange={(e) => setIsActiveInput(e.target.checked)}
              className="w-4 h-4 accent-[var(--blue-glow)] cursor-pointer"
            />
          </label>
        </form>
      </Modal>
    </div>
  )
}
