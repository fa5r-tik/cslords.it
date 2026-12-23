'use client'

import React from 'react'
import type { EnrollmentMode } from '@/types/database.types'
import { GraduationCap, Clock, Check, AlertTriangle } from 'lucide-react'

export interface AcademicLevelOption {
  id: string
  name: string
  level_number: number
}

export interface AcademicSemesterOption {
  id: string
  level_id: string
  name: string
  semester_number: number
  enrollment_mode?: EnrollmentMode
  level?: AcademicLevelOption | null
}

interface CourseYearSemesterSelectorProps {
  levels: AcademicLevelOption[]
  semesters: AcademicSemesterOption[]
  selectedLevelId: string
  selectedSemesterId: string
  onSelectLevel: (levelId: string, defaultSemesterId: string) => void
  onSelectSemester: (semesterId: string) => void
}

/**
 * Interactive Year (Level) & Semester button controls for creating/editing courses.
 */
export function CourseYearSemesterSelector({
  levels,
  semesters,
  selectedLevelId,
  selectedSemesterId,
  onSelectLevel,
  onSelectSemester,
}: CourseYearSemesterSelectorProps) {
  const orderedLevels = [...levels].sort((a, b) => a.level_number - b.level_number)
  const semestersForLevel = semesters
    .filter((s) => s.level_id === selectedLevelId)
    .sort((a, b) => a.semester_number - b.semester_number)

  const handleLevelClick = (levelId: string) => {
    const firstSem = semesters
      .filter((s) => s.level_id === levelId)
      .sort((a, b) => a.semester_number - b.semester_number)[0]
    onSelectLevel(levelId, firstSem?.id ?? '')
  }

  return (
    <div className="space-y-3 p-3.5 rounded-xl bg-[var(--bg-primary)]/50 border border-[var(--blue-border)]/40">
      <div>
        <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-2">
          <GraduationCap className="w-3.5 h-3.5 text-[var(--blue-glow)]" /> Academic Year / Level
        </span>
        {orderedLevels.length === 0 ? (
          <p className="text-xs text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            No academic levels configured yet.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {orderedLevels.map((lvl) => {
              const isSelected = lvl.id === selectedLevelId
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => handleLevelClick(lvl.id)}
                  aria-pressed={isSelected}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--blue-glow)]/20 text-white border-[var(--blue-glow)] shadow-[0_0_12px_rgba(30,144,255,0.3)]'
                      : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80 hover:border-[var(--blue-border)]/60 hover:text-white'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3 text-[var(--blue-glow)] shrink-0" />}
                  <span>{lvl.name}</span>
                  <span className="text-[10px] opacity-70">(Y{lvl.level_number})</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="pt-2.5 border-t border-slate-800/80">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-2">
          <Clock className="w-3.5 h-3.5 text-[var(--blue-icon)]" /> Target Semester
        </span>
        {!selectedLevelId ? (
          <p className="text-[11px] text-slate-400">Select an academic year first.</p>
        ) : semestersForLevel.length === 0 ? (
          <p className="text-[11px] text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            No semesters found under this year yet. Add one in Semesters management.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {semestersForLevel.map((sem) => {
              const isSelected = sem.id === selectedSemesterId
              return (
                <button
                  key={sem.id}
                  type="button"
                  onClick={() => onSelectSemester(sem.id)}
                  aria-pressed={isSelected}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--red-action)]/20 text-white border-[var(--red-action)] shadow-[0_0_12px_rgba(255,40,40,0.28)]'
                      : 'bg-[var(--bg-secondary)]/70 text-slate-300 border-slate-700/80 hover:border-[var(--blue-border)]/60 hover:text-white'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3 text-[var(--red-glow)] shrink-0" />}
                  <span>{sem.name}</span>
                  {sem.enrollment_mode && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded border ${
                        sem.enrollment_mode === 'Automatic'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {sem.enrollment_mode}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
