  -- SQL Migration: Many-to-Many Week <-> Course Material Files Linking
  -- Allows each material file in `course_files` (Lecture, Tutorial, Lab, etc.)
  -- to be linked to one or multiple `course_weeks` without duplicating files.
  --
  -- Rollback:
  --   DROP TABLE IF EXISTS public.course_week_files CASCADE;

  CREATE TABLE IF NOT EXISTS public.course_week_files (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE NOT NULL,
    week_id uuid REFERENCES public.course_weeks(id) ON DELETE CASCADE NOT NULL,
    file_id uuid REFERENCES public.course_files(id) ON DELETE CASCADE NOT NULL,
    component_type text NOT NULL DEFAULT 'lecture',
    order_index integer NOT NULL DEFAULT 0,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT course_week_files_unique_pair UNIQUE (week_id, file_id),
    CONSTRAINT course_week_files_component_check
      CHECK (component_type IN ('lecture', 'tutorial', 'lab'))
  );

  CREATE INDEX IF NOT EXISTS idx_course_week_files_course_week_order
    ON public.course_week_files (course_id, week_id, order_index);

  CREATE INDEX IF NOT EXISTS idx_course_week_files_file_id
    ON public.course_week_files (file_id);

  -- Enable Row Level Security
  ALTER TABLE public.course_week_files ENABLE ROW LEVEL SECURITY;

  -- Verified users can view week material links belonging to active courses; admins & teachers can view all.
  DROP POLICY IF EXISTS "Verified users can view active course week files" ON public.course_week_files;
  CREATE POLICY "Verified users can view active course week files"
    ON public.course_week_files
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
              WHERE c.id = course_week_files.course_id
                AND c.is_active = true
            )
          )
      )
    );

  -- Verified admins and assigned course teachers/doctors can manage week material links.
  DROP POLICY IF EXISTS "Admins and course teachers can manage course week files" ON public.course_week_files;
  CREATE POLICY "Admins and course teachers can manage course week files"
    ON public.course_week_files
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
                WHERE c.id = course_week_files.course_id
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
                WHERE c.id = course_week_files.course_id
                  AND (c.teacher_id = p.id OR c.doctor_id = p.id)
              )
            )
          )
      )
    );
