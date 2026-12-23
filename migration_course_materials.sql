-- SQL Migration: Add Course Material Folders & External Resource Files
-- Mirrors the study-hub Year -> Semester -> Course -> Folder -> File hierarchy
-- cleanly inside CS Lords while preserving existing RLS security and weeks/assignments.
--
-- Rollback:
--   DROP TABLE IF EXISTS public.course_files CASCADE;
--   DROP TABLE IF EXISTS public.course_folders CASCADE;
--   ALTER TABLE public.courses DROP COLUMN IF EXISTS name_ar;

-- 1. Optional bilingual Arabic course title
ALTER TABLE public.courses
ADD COLUMN IF NOT EXISTS name_ar text;

-- 2. Course Material Folders (e.g., Lecture, Tutorial, Lab, Sheet, Summary)
CREATE TABLE IF NOT EXISTS public.course_folders (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE NOT NULL,
  slug text NOT NULL,
  name text NOT NULL,
  name_ar text,
  order_index integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT course_folders_course_slug_unique UNIQUE (course_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_course_folders_course_order
  ON public.course_folders (course_id, order_index);

-- 3. Course Material Files (External links such as Google Drive view/download URLs)
CREATE TABLE IF NOT EXISTS public.course_files (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  folder_id uuid REFERENCES public.course_folders(id) ON DELETE CASCADE NOT NULL,
  course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  url text NOT NULL,
  download_url text,
  file_type text NOT NULL DEFAULT 'other',
  description text,
  order_index integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT course_files_type_check
    CHECK (file_type IN ('pdf', 'docx', 'pptx', 'zip', 'video', 'other'))
);

CREATE INDEX IF NOT EXISTS idx_course_files_folder_order
  ON public.course_files (folder_id, order_index);

CREATE INDEX IF NOT EXISTS idx_course_files_course_id
  ON public.course_files (course_id);

-- 4. Enable Row Level Security (Strict verified-user & admin/teacher boundaries)
ALTER TABLE public.course_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_files ENABLE ROW LEVEL SECURITY;

-- Verified users can read folders belonging to active courses; admins & teachers can read all.
DROP POLICY IF EXISTS "Verified users can view active course folders" ON public.course_folders;
CREATE POLICY "Verified users can view active course folders"
  ON public.course_folders
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.account_status = 'verified'
        AND (
          p.role IN ('admin', 'teacher')
          OR EXISTS (
            SELECT 1
            FROM public.courses c
            WHERE c.id = course_folders.course_id
              AND c.is_active = true
          )
        )
    )
  );

-- Verified admins and course teachers/doctors can manage folders.
DROP POLICY IF EXISTS "Admins and course teachers can manage course folders" ON public.course_folders;
CREATE POLICY "Admins and course teachers can manage course folders"
  ON public.course_folders
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.account_status = 'verified'
        AND (
          p.role = 'admin'
          OR (
            p.role = 'teacher'
            AND EXISTS (
              SELECT 1
              FROM public.courses c
              WHERE c.id = course_folders.course_id
                AND (c.teacher_id = p.id OR c.doctor_id = p.id)
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.account_status = 'verified'
        AND (
          p.role = 'admin'
          OR (
            p.role = 'teacher'
            AND EXISTS (
              SELECT 1
              FROM public.courses c
              WHERE c.id = course_folders.course_id
                AND (c.teacher_id = p.id OR c.doctor_id = p.id)
            )
          )
        )
    )
  );

-- Verified users can read files belonging to active courses; admins & teachers can read all.
DROP POLICY IF EXISTS "Verified users can view active course files" ON public.course_files;
CREATE POLICY "Verified users can view active course files"
  ON public.course_files
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.account_status = 'verified'
        AND (
          p.role IN ('admin', 'teacher')
          OR EXISTS (
            SELECT 1
            FROM public.courses c
            WHERE c.id = course_files.course_id
              AND c.is_active = true
          )
        )
    )
  );

-- Verified admins and course teachers/doctors can manage files.
DROP POLICY IF EXISTS "Admins and course teachers can manage course files" ON public.course_files;
CREATE POLICY "Admins and course teachers can manage course files"
  ON public.course_files
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.account_status = 'verified'
        AND (
          p.role = 'admin'
          OR (
            p.role = 'teacher'
            AND EXISTS (
              SELECT 1
              FROM public.courses c
              WHERE c.id = course_files.course_id
                AND (c.teacher_id = p.id OR c.doctor_id = p.id)
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.account_status = 'verified'
        AND (
          p.role = 'admin'
          OR (
            p.role = 'teacher'
            AND EXISTS (
              SELECT 1
              FROM public.courses c
              WHERE c.id = course_files.course_id
                AND (c.teacher_id = p.id OR c.doctor_id = p.id)
            )
          )
        )
    )
  );

-- 5. Backfill default folders for existing courses that have none yet (idempotent)
INSERT INTO public.course_folders (course_id, slug, name, order_index)
SELECT c.id, 'lecture', 'Lecture', 0
FROM public.courses c
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_folders f WHERE f.course_id = c.id
)
ON CONFLICT (course_id, slug) DO NOTHING;

INSERT INTO public.course_folders (course_id, slug, name, order_index)
SELECT c.id, 'tutorial', 'Tutorial', 1
FROM public.courses c
WHERE c.has_tutorial = true
ON CONFLICT (course_id, slug) DO NOTHING;

INSERT INTO public.course_folders (course_id, slug, name, order_index)
SELECT c.id, 'lab', 'Lab', 2
FROM public.courses c
WHERE c.has_lab = true
ON CONFLICT (course_id, slug) DO NOTHING;
