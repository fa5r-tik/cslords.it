import React from 'react'
import { Badge } from '@/components/ui/Badge'
import { Award, FileText } from 'lucide-react'

interface GradeRecord {
  id: string
  courseTitle: string
  assignmentTitle: string
  grade: number | null
  maxScore: number
  submittedAt: string | null
  feedback: string | null
}

interface GradeTableProps {
  grades: GradeRecord[]
}

export function GradeTable({ grades }: GradeTableProps) {
  if (grades.length === 0) {
    return (
      <div className="lms-card p-12 text-center">
        <Award className="w-12 h-12 text-[var(--blue-icon)] opacity-50 mx-auto mb-3" />
        <p className="text-sm text-[var(--text-secondary)]">No grades recorded yet.</p>
      </div>
    )
  }

  return (
    <>
      {/* Mobile Cards View */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {grades.map((g) => {
          const percentage =
            g.grade !== null ? Math.round((g.grade / g.maxScore) * 100) : null
          const isPassing = percentage !== null && percentage >= 60

          return (
            <div key={g.id} className="lms-card p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--blue-glow)] truncate">
                    {g.courseTitle}
                  </p>
                  <p className="text-sm font-bold text-white flex items-center gap-1.5 mt-0.5">
                    <FileText className="w-3.5 h-3.5 text-[var(--blue-icon)] shrink-0" />
                    <span className="truncate">{g.assignmentTitle}</span>
                  </p>
                </div>

                {g.grade !== null ? (
                  <span
                    className={`font-extrabold text-xs px-2.5 py-1 rounded-md border shrink-0 ${
                      isPassing
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : 'bg-red-500/10 text-red-400 border-red-500/30'
                    }`}
                  >
                    {g.grade} / {g.maxScore} ({percentage}%)
                  </span>
                ) : (
                  <Badge variant="amber">Pending</Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/70 text-[11px] text-slate-400">
                <span>
                  Submitted: {g.submittedAt ? new Date(g.submittedAt).toLocaleDateString() : 'N/A'}
                </span>
                {g.feedback && <span className="italic text-slate-300">{g.feedback}</span>}
              </div>
            </div>
          )
        })}
      </div>

      {/* Desktop / Tablet Table View */}
      <div className="hidden md:block lms-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-[var(--bg-primary)]/60 backdrop-blur-md text-[var(--blue-glow)] uppercase font-semibold border-b border-slate-700/60">
              <tr>
                <th className="p-4">Course</th>
                <th className="p-4">Assignment</th>
                <th className="p-4">Submitted Date</th>
                <th className="p-4 text-center">Score</th>
                <th className="p-4">Feedback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {grades.map((g) => {
                const percentage =
                  g.grade !== null ? Math.round((g.grade / g.maxScore) * 100) : null
                const isPassing = percentage !== null && percentage >= 60

                return (
                  <tr key={g.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="p-4 font-semibold text-white">{g.courseTitle}</td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-[var(--blue-icon)] shrink-0" />
                        <span>{g.assignmentTitle}</span>
                      </div>
                    </td>
                    <td className="p-4 text-slate-400 whitespace-nowrap">
                      {g.submittedAt ? new Date(g.submittedAt).toLocaleDateString() : 'N/A'}
                    </td>
                    <td className="p-4 text-center whitespace-nowrap">
                      {g.grade !== null ? (
                        <span
                          className={`font-extrabold text-sm px-2.5 py-1 rounded-md border ${
                            isPassing
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-red-500/10 text-red-400 border-red-500/30'
                          }`}
                        >
                          {g.grade} / {g.maxScore} ({percentage}%)
                        </span>
                      ) : (
                        <Badge variant="amber">Pending</Badge>
                      )}
                    </td>
                    <td className="p-4 text-slate-400 italic max-w-xs truncate">
                      {g.feedback || '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
