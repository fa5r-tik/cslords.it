# CS Lords — Functional Bugs & Security Verification (`BUGS.md`)

**Date:** 2026-12-23  
**Purpose:** Tracks functional logic bugs, dead/disconnected controls, and server-side/RLS security verification findings observed during the UI/UX audit.  
**Rule:** Do not modify business logic, APIs, database schema, or permissions during the UI overhaul, except the two approved exceptions (`?action=create` link handling on `/courses`, and wrapping `/admin/audit-logs` in `<RoleGuard allowedRoles={['admin']}>`).

---

## 1. Server-Side & Supabase RLS Verification Report

### What WAS Verified in the Repository

1. **Edge Route Middleware (`middleware.ts`):**
   - Unauthenticated requests outside `/login`, `/register`, `/confirm`, `/suspended`, and `/` are redirected to `/login`.
   - `account_status === 'suspended'` triggers local sign-out and redirects to `/suspended`.
   - Missing profile or `account_status !== 'verified'` redirects to `/pending-verification`.
   - All `/admin` paths (`pathname.startsWith('/admin')`) strictly verify `profile.role === 'admin'` via Supabase on the server and redirect non-admins to `/home`.
   - Edge middleware matcher skips only static/image assets (`_next/static`, `_next/image`, `favicon.ico`, image extensions).

2. **Server Actions (`app/(app)/admin/*.ts` & `app/(app)/profile/actions.ts`):**
   - All mutating Admin Server Actions in `actions.ts`, `announcementActions.ts`, `contentActions.ts`, `courseActions.ts`, `enrollmentActions.ts`, `levelActions.ts`, and `semesterActions.ts` call `await requireAdmin()`, which calls `requireVerifiedUser()` (checking `supabase.auth.getUser()`, `account_status === 'verified'`, and `role === 'admin'`).
   - `materialActions.ts` calls `requireCourseContentManager()`, enforcing `verified` session + either `role === 'admin'` or `role === 'teacher'` matching `teacher_id` / `doctor_id` on that course.
   - `actions.ts` blocks self-demotion/self-status change (`callerUserId === targetUserId`) and uses `createAdminClient()` intentionally after authorization.
   - `profile/actions.ts` enforces `requireVerifiedUser()`, rate-limits (`20` req / `60s`), and restricts edits strictly to `bio`.

3. **SQL Migrations Present in Repository (`migration_*.sql`):**
   - `migration_lock_profile_name.sql`: Enforces trigger preventing `authenticated`/`anon` from changing `profiles.full_name` or `profiles.avatar_url`.
   - `migration_course_materials.sql`: Enables RLS on `course_folders` and `course_files` using `TO authenticated` and `(SELECT auth.uid())`, requiring `account_status = 'verified'` + active course visibility for reads, and `admin` or owning `teacher`/`doctor` (`USING` + `WITH CHECK`) for writes.
   - `migration_weeks.sql` (**RLS weakness found — see Bug S-1 below**).

### What Could NOT Be Verified From Repo / MCP

- Live RLS policies on core pre-existing production tables (`profiles`, `levels`, `semesters`, `academic_rules`, `courses`, `lessons`, `assignments`, `submissions`, `announcements`, `audit_logs`, `student_courses`, `enrollments`, `student_schedule`, `notifications`, `discussions`, `discussion_replies`, `chat_rooms`, `chat_messages`) are **not** stored as baseline `.sql` migrations inside `e:\cshub`, and Supabase MCP in this environment is connected to separate projects (`ygylptpetlvvzrmpyoia` / `sqwdpspcwjuosjhxclqx`), not the `cshub` production project (`uvcnazxgqxlfpsgscary`).
- **Critical implication:** All admin pages (`admin/page.tsx`, `admin/users/page.tsx`, `admin/courses/page.tsx`, `admin/enrollments/page.tsx`, `admin/announcements/page.tsx`, `admin/audit-logs/page.tsx`, `AcademicLevelsTab.tsx`, `AcademicRulesTab.tsx`, `SemestersManagerTab.tsx`) execute **direct client-side `SELECT` queries** against those tables via `@/lib/supabase/client`. Admin data protection therefore depends **entirely** on live Supabase RLS policies for `audit_logs`, `academic_rules`, `profiles`, `student_courses`, and draft `announcements` being restrictive for students/unverified users!

---

## 2. Security & Permissions Bugs

### Bug S-1 — `course_weeks` RLS Policy Ignores `account_status` and Course Ownership
- **Severity:** **High**
- **Location:** `migration_weeks.sql:18-26`
- **Issue:** Policy `"Admins and teachers can manage course_weeks"` allows `FOR ALL` whenever `profiles.role IN ('admin', 'teacher')` without verifying `profiles.account_status = 'verified'`, without `TO authenticated`, without `WITH CHECK`, and without verifying that a `teacher` actually owns/teaches `course_weeks.course_id`.
- **Proposed Fix:** Replace the policy with `TO authenticated`, require `profiles.account_status = 'verified'`, restrict teachers to courses where `c.teacher_id = p.id OR c.doctor_id = p.id`, and include an explicit `WITH CHECK` clause.

### Bug S-2 — Client-Side Direct Read of Sensitive Admin Tables (`audit_logs`, `profiles`, `academic_rules`, `student_courses`)
- **Severity:** **High (Unverified Live RLS Dependency)**
- **Location:** `app/(app)/admin/audit-logs/page.tsx:52`, `app/(app)/admin/users/page.tsx:39`, `app/(app)/admin/enrollments/page.tsx:61`, `components/admin/AcademicRulesTab.tsx:89-93`.
- **Issue:** These client components query sensitive admin tables directly using the browser Supabase anon key (`supabase.from(...)`) instead of going through `requireAdmin()` server actions/endpoints. Additionally, `/admin/audit-logs` had no `<RoleGuard>` wrapper (fixed in UI pass per Exception #2).
- **Proposed Fix:**
  1. Audit and verify live RLS policies on `uvcnazxgqxlfpsgscary` (ensure `audit_logs`, `academic_rules`, and admin bulk views allow `SELECT` ONLY for verified `admin` users, and `profiles` restricts PII like `email`/`student_id` as intended).
  2. Move admin table reads (`audit_logs`, `users`, `enrollments`, `academic_rules`) into server-side Route Handlers / Server Components protected by `requireAdmin()`.

### Bug S-3 — Inconsistent `teacher_id` vs `doctor_id` Ownership Checks in UI & Client Mutations
- **Severity:** **Medium**
- **Location:** `app/(app)/assignments/page.tsx:35`, `app/(app)/assignments/[assignmentId]/page.tsx:91,173`, `app/(app)/discussions/[courseId]/page.tsx:66,144`, `app/(app)/dashboard/page.tsx`.
- **Issue:** Course creation sets `doctor_id` and `teacher_id`, and `courses/[courseId]` checks `teacher_id === userId || doctor_id === userId`. However, `assignments` (overview & detail) and `discussions` only check `teacher_id === userId`. When an admin updates only the assigned instructor (`doctor_id`) on `/admin/courses`, that instructor loses UI access to grading queues and discussion moderation for that course.
- **Proposed Fix:** Standardize instructor ownership predicates (both UI and RLS) to check `teacher_id === userId || doctor_id === userId` (or keep both columns synchronized in `updateCourseAction`).

---

## 3. Functional Logic & State Bugs

### Bug F-1 — `My Semester` Visually Shows All Courses Selected in `Automatic` Mode Even Before Enrollment Exists
- **Severity:** **High**
- **Location:** `app/(app)/my-semester/page.tsx:184-189`.
- **Issue:** When `activeSemester.enrollment_mode === 'Automatic'`, `effectiveSelectedIds` evaluates to `new Set(availableCourses.map((c) => c.id))` purely on the client UI, even if `student_courses` has **0** rows for that student (for instance, before an admin clicks `Run Batch Auto-Enrollment`, or if a student registered after batch run, or if a new course was added afterward). Consequently, `My Semester` displays every course as assigned while `/courses` (`My Enrolled Courses Only`), `/dashboard`, and `/assignments` show the student as not enrolled.
- **Proposed Fix:** Either trigger server-side auto-enrollment reconciliation on course creation / student semester load (or inside Postgres trigger on `courses` insert & `profiles` update), or clearly show `"Pending sync with enrollment table"` / read real `student_courses` rows alongside automatic assignment status.

### Bug F-2 — Client-Side Lesson/Assignment Creation & Course Creation Bypass Server Actions (`requireAdmin` / Validation)
- **Severity:** **Medium**
- **Location:** `app/(app)/courses/page.tsx:313-351`, `app/(app)/courses/[courseId]/page.tsx:274-330`.
- **Issue:**
  - Creating courses from `/courses` and creating lessons/assignments from `/courses/[courseId]` calls `supabase.from(...).insert(...)` directly from the browser rather than dedicated server actions.
  - On `/courses/[courseId]`, failed lesson/assignment inserts fail silently (`if (!error)` without displaying `error.message`).
  - Similarly, `app/(app)/assignments/[assignmentId]/page.tsx:113-155` and `app/(app)/discussions/[courseId]/page.tsx:104-141` ignore Supabase error responses silently.
- **Proposed Fix:** Route instructor course/lesson/assignment creation through verified Server Actions (`requireVerifiedUser` + course ownership check) and surface server validation errors in UI banners.

### Bug F-3 — Obsolete Password Form & Non-Persistent Notification Settings in `/settings`
- **Severity:** **Medium**
- **Location:** `app/(app)/settings/page.tsx:11-52, 92-125`.
- **Issue:**
  1. `SettingsPage` renders a `"Password & Security"` form (`supabase.auth.updateUser({ password })`), even though email/password login was removed in favor of Microsoft-only Entra OAuth.
  2. `"Notification Preferences"` checkboxes (`notifyEmail`, `notifyDiscussions`) exist only in local React `useState(true)` and are never saved to or loaded from the database (`localStorage` or `profiles`).
- **Proposed Fix:** Keep them hidden in UI (done per approved exception in UI pass), and either remove password management entirely for SSO-only accounts or persist real notification preference columns in `public.profiles` before re-enabling notifications UI.

### Bug F-4 — Notification Bell Realtime Subscription Cleanup Race Condition
- **Severity:** **Low**
- **Location:** `components/notifications/NotificationBell.tsx:21-65`.
- **Issue:** `loadNotifications()` is async inside `useEffect`; if the Navbar unmounts before `supabase.auth.getUser()` resolves, `channel` is assigned after cleanup runs, leaving an orphaned Realtime subscription. Also channel names append `Date.now()` unnecessarily cleanly if mounted repeatedly.
- **Proposed Fix:** Track a `let cancelled = false` guard inside `useEffect` and immediately `supabase.removeChannel(newChannel)` if `cancelled` became `true` before subscription completed.

### Bug F-5 — Unbounded Table Queries in Admin Management Views
- **Severity:** **Low**
- **Location:** `app/(app)/admin/users/page.tsx:39`, `app/(app)/admin/enrollments/page.tsx:61`, `app/(app)/admin/courses/page.tsx:125`.
- **Issue:** Fetches all `profiles` and `student_courses` rows in a single client request without pagination or limits (`audit-logs` limits to `100`, others have no `.limit()` or server pagination). Will degrade performance as enrollment rows grow (`users * courses`).
- **Proposed Fix:** Add server-side pagination, search, and count queries via dedicated Admin endpoints/actions.

### Bug F-6 — `/` Performs Two Redirect Hops When Unauthenticated
- **Severity:** **Low**
- **Location:** `app/page.tsx:1-5` vs `middleware.ts:68-73`.
- **Issue:** `middleware.ts` explicitly lets `pathname === '/'` pass through unauthenticated (`return supabaseResponse`), then `app/page.tsx` unconditionally executes `redirect('/home')`, which hits `middleware.ts` a second time to redirect unauthenticated users to `/login`.
- **Proposed Fix:** Check user session cleanly in `middleware.ts` for `/` (redirect `/home` vs `/login` in one hop) or in `app/page.tsx`.
