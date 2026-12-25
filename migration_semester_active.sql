-- Add is_active flag to semesters so inactive semesters are completely hidden from students
-- Safe & idempotent migration

ALTER TABLE public.semesters
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_semesters_level_active
  ON public.semesters (level_id, is_active, semester_number);
