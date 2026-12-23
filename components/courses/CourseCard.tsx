'use client'

import Link from 'next/link'
import { User, FolderOpen, FileText } from 'lucide-react'
import { CourseLevel } from '@/types/database.types'
import { Badge } from '@/components/ui/Badge'

interface CourseCardProps {
  id: string
  title: string
  code?: string | null
  description: string | null
  thumbnail_url: string | null
  category: string | null
  level: CourseLevel
  teacher_name?: string | null
  year_label?: string | null
  semester_label?: string | null
  folder_count?: number
  file_count?: number
  enrolled?: boolean
  progress?: number
}

export function CourseCard({
  id,
  title,
  code,
  description,
  thumbnail_url,
  category,
  teacher_name,
  year_label,
  semester_label,
  folder_count,
  file_count,
  enrolled,
  progress,
}: CourseCardProps) {
  const initials = title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()

  return (
    <div className="lms-card overflow-hidden flex flex-col justify-between group h-full hover:border-[var(--blue-border)] transition-all">
      <div>
        {/* Thumbnail Image or Clean Initials Placeholder */}
        <div className="relative h-40 w-full bg-[var(--bg-secondary)] overflow-hidden border-b border-[var(--blue-border)]/20">
          {thumbnail_url ? (
            <img
              src={thumbnail_url}
              alt={title}
              loading="lazy"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#090D14] via-[#0E1624] to-[var(--red-action)]/20 flex items-center justify-center p-6">
              <div className="w-14 h-14 rounded-2xl border border-[var(--blue-border)]/50 bg-[var(--blue-glow)]/10 flex items-center justify-center text-lg font-extrabold text-[var(--blue-glow)] tracking-wider group-hover:scale-110 transition-transform">
                {initials || 'CS'}
              </div>
            </div>
          )}

          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
            {code && <Badge variant="blue">{code}</Badge>}
            {semester_label && <Badge variant="red">{semester_label}</Badge>}
            {!semester_label && category && <Badge variant="blue">{category}</Badge>}
          </div>

          {enrolled && (
            <div className="absolute top-3 right-3">
              <Badge variant="green">Enrolled</Badge>
            </div>
          )}
        </div>

        {/* Card Body */}
        <div className="p-5 space-y-3">
          <div>
            {year_label && (
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--blue-glow)] mb-1">
                {year_label}
              </p>
            )}
            <h3 className="text-base sm:text-lg font-bold text-white line-clamp-1 group-hover:text-[var(--blue-glow)] transition-colors">
              {title}
            </h3>
          </div>

          <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
            {description || 'Course materials, lectures, and academic resources.'}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] pt-1">
            <span className="flex items-center gap-1.5 truncate">
              <User className="w-3.5 h-3.5 text-[var(--blue-icon)] shrink-0" />
              <span className="truncate">{teacher_name || 'Instructor'}</span>
            </span>

            {(typeof folder_count === 'number' || typeof file_count === 'number') && (
              <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-300 shrink-0">
                {typeof folder_count === 'number' && folder_count > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <FolderOpen className="w-3.5 h-3.5 text-amber-400" /> {folder_count}
                  </span>
                )}
                {typeof file_count === 'number' && file_count > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5 text-[var(--blue-glow)]" /> {file_count}
                  </span>
                )}
              </div>
            )}
          </div>

          {typeof progress === 'number' && progress > 0 && (
            <div className="pt-2.5 border-t border-[var(--blue-border)]/30">
              <div className="flex justify-between items-center text-[10px] text-[var(--text-secondary)] font-semibold mb-1">
                <span>Course Progress</span>
                <span className="text-[var(--blue-glow)]">{progress}%</span>
              </div>
              <div className="w-full h-1.5 bg-[var(--bg-primary)] rounded-full overflow-hidden border border-[var(--blue-border)]/30">
                <div
                  className="h-full bg-gradient-to-r from-[var(--blue-glow)] to-[var(--red-action)]"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="p-5 pt-0">
        <Link
          href={`/courses/${id}`}
          className="btn-secondary w-full text-xs text-center justify-center"
        >
          Open Course
        </Link>
      </div>
    </div>
  )
}
