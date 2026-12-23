# CS Lords — Full UI/UX & Frontend Engineering Audit (`PHASE 1 — APPROVED`)

**Date:** 2026-12-23  
**Scope:** Complete codebase audit of every route, layout, modal, form, table, stylesheet, and shared component across **Admin**, **Teacher**, **Student**, and **Public/Auth** roles.  
**Approval Updates Incorporated:**
1. Do **not** add `Assignments` or `Grades` to Navbar; link them from **Dashboard**. Add **Audit Logs** to the **Admin menu** (`Navbar`) and **Admin console** (`/admin`).
2. Hide (do not delete) the obsolete password form and non-persistent notification toggles on `/settings`.
3. UI language is **English only**, including `/admin/audit-logs`.
4. Background image overlay starts at **`0.80`** (`rgba(3, 7, 18, 0.80)`) for visual review before tuning darker if needed.
5. `components/layout/Sidebar.tsx` confirmed **zero imports** across the entire codebase (`ChatSidebar` is separate) — safe to remove in Batch 1.
6. All functional/permissions bugs separated into [BUGS.md](file:///e:/cshub/BUGS.md); only two approved functional exceptions fixed alongside UI (`?action=create` on `/courses`, `<RoleGuard allowedRoles={['admin']}>` on `/admin/audit-logs`).

---

## 1. Visual Inspection Status (`1920`, `1366`, `1024`, `768`, `390`px)

- Local production server (`npx next start -p 3099`) ran cleanly at `http://localhost:3099`.
- Automated live browser inspection could **not** connect to Google Chrome (`Could not find DevToolsActivePort` at `C:\Users\abdul\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`), and protected routes require real Microsoft Entra login.
- **Result:** No screen has been marked visually verified yet; all screens require live review across `1920`, `1366`, `1024`, `768`, and `390`px once connected or via shared screenshots.

---

## 2. Complete Codebase Inventory

### 2.1 Routes (`app/`)

| Route | Role Access | Source File | Notes |
| :--- | :--- | :--- | :--- |
| `/` | Public | `app/page.tsx` | Server `redirect('/home')` |
| `/not-found` | Public | `app/not-found.tsx` | Custom 404 screen |
| `/login` | Public | `app/(auth)/login/page.tsx` | Microsoft Entra OAuth sign-in card + `FloatingNotice` |
| `/register` | Public | `app/(auth)/register/page.tsx` | Server redirect to `/login` |
| `/confirm` | Public | `app/(auth)/confirm/page.tsx` | Legacy OTP email verification view |
| `/pending-verification` | Pending Auth | `app/(auth)/pending-verification/page.tsx` | Pending verification notice |
| `/suspended` | Suspended Auth | `app/suspended/page.tsx` | Suspended account notice |
| `/home` | All Verified | `app/(app)/home/page.tsx` | Welcome banner, stats, announcements feed |
| `/courses` | All Verified | `app/(app)/courses/page.tsx` | Catalog filtered by Year/Semester/Scope + Teacher/Admin create |
| `/courses/[courseId]` | All Verified | `app/(app)/courses/[courseId]/page.tsx` | Breadcrumb, banner, Folders & Materials + Weeks & Assignments |
| `/courses/[courseId]/folders/[folderId]` | All Verified | `app/(app)/courses/[courseId]/folders/[folderId]/page.tsx` | Folder materials (`FileList`) |
| `/courses/[courseId]/lessons/[lessonId]` | All Verified | `app/(app)/courses/[courseId]/lessons/[lessonId]/page.tsx` | Lesson video/notes, Mark Complete, syllabus |
| `/my-semester` | All Verified | `app/(app)/my-semester/page.tsx` | Semester tabs + enrollment mode + course checklist |
| `/my-schedule` | All Verified | `app/(app)/my-schedule/page.tsx` | Weekly timetable grid |
| `/assignments` | All Verified | `app/(app)/assignments/page.tsx` | Orphan route — link from Dashboard |
| `/assignments/[assignmentId]` | All Verified | `app/(app)/assignments/[assignmentId]/page.tsx` | Submission form & instructor grading queue |
| `/grades` | All Verified | `app/(app)/grades/page.tsx` | Orphan route — link from Dashboard |
| `/discussions/[courseId]` | All Verified | `app/(app)/discussions/[courseId]/page.tsx` | Course discussions & nested replies |
| `/chat` | All Verified | `app/(app)/chat/page.tsx` | Fixed viewport real-time room chat |
| `/dashboard` | All Verified | `app/(app)/dashboard/page.tsx` | Overview cards, Favorites, Recents, Enrolled, Grading, Grades |
| `/profile` | All Verified | `app/(app)/profile/page.tsx` | Microsoft-locked name/avatar/email + editable Bio |
| `/settings` | All Verified | `app/(app)/settings/page.tsx` | Hide legacy password & mock notifications cleanly |
| `/admin` | Admin | `app/(app)/admin/page.tsx` | Admin dashboard stats & Console cards |
| `/admin/academic-structure` | Admin | `app/(app)/admin/academic-structure/page.tsx` | Tabs: `Academic Levels` & `ID Mapping Rules` |
| `/admin/levels` | Admin | `app/(app)/admin/levels/page.tsx` | Redirects to `/admin/academic-structure` |
| `/admin/academic-rules` | Admin | `app/(app)/admin/academic-rules/page.tsx` | Redirects to `/admin/academic-structure` |
| `/admin/courses` | Admin | `app/(app)/admin/courses/page.tsx` | Tabs: `Courses` & `Semesters & Enrollment` |
| `/admin/semesters` | Admin | `app/(app)/admin/semesters/page.tsx` | Redirects to `/admin/courses?tab=semesters` |
| `/admin/courses/[courseId]/weeks` | Admin | `app/(app)/admin/courses/[courseId]/weeks/page.tsx` | Standalone weeks manager |
| `/admin/enrollments` | Admin | `app/(app)/admin/enrollments/page.tsx` | Student enrollments table + batch auto-enroll |
| `/admin/users` | Admin | `app/(app)/admin/users/page.tsx` | Role & account status management table |
| `/admin/announcements` | Admin | `app/(app)/admin/announcements/page.tsx` | Site announcements CRUD table |
| `/admin/audit-logs` | Admin | `app/(app)/admin/audit-logs/page.tsx` | Orphan Arabic-only route missing `<RoleGuard>` |

---

### 2.2 Complete Modal Inventory (`26` Modal Dialog Instances Across Codebase)

23 `<Modal>` usages + 3 ad-hoc `fixed inset-0` modal overlays:

| # | Route / Component | Line | Modal Purpose | Current Issue |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `app/(app)/home/page.tsx` | 259 | View All Announcements | Inside `.animate-fadeIn`, inner `overflow-y-auto` |
| 2 | `app/(app)/home/page.tsx` | 301 | Single Announcement Detail | Inside `.animate-fadeIn` |
| 3 | `app/(app)/courses/page.tsx` | 512 | Create New Course | Inner `max-h-[75vh] overflow-y-auto` double scrollbar |
| 4 | `app/(app)/courses/[courseId]/page.tsx` | 1037 | Manage Folders & Files (`CourseContentManager`) | Contains 5 nested sub-modals inside outer Modal |
| 5 | `app/(app)/courses/[courseId]/page.tsx` | 1050 | Add New Lesson | Inner `max-h-[80vh] overflow-y-auto` double scrollbar |
| 6 | `app/(app)/courses/[courseId]/page.tsx` | 1172 | Create Course Assignment | Inner `max-h-[80vh] overflow-y-auto` double scrollbar |
| 7 | `app/(app)/courses/[courseId]/folders/[folderId]/page.tsx` | 235 | Manage Materials (`CourseContentManager`) | Contains 5 nested sub-modals inside outer Modal |
| 8 | `app/(app)/assignments/[assignmentId]/page.tsx` | 320 | Grade Submission | Inside `.animate-fadeIn` |
| 9 | `app/(app)/discussions/[courseId]/page.tsx` | 278 | Start Discussion Thread | Inside `.animate-fadeIn` |
| 10 | `app/(app)/my-schedule/page.tsx` | 281 | Select Course (Schedule Slot) | Ad-hoc `fixed inset-0`, no Portal/Esc/focus trap |
| 11 | `app/(app)/admin/courses/page.tsx` | 640 | Create / Edit Course | Inner `max-h-[75vh] overflow-y-auto` double scrollbar |
| 12 | `app/(app)/admin/courses/page.tsx` | 811 | Manage Course Content (`CourseContentManager`) | Contains 5 nested sub-modals inside outer Modal |
| 13 | `app/(app)/admin/courses/[courseId]/weeks/page.tsx` | 284 | Create / Edit Week | Inside `.animate-fadeIn` |
| 14 | `app/(app)/admin/announcements/page.tsx` | 268 | Create / Edit Announcement | Inside `.animate-fadeIn` |
| 15 | `app/(app)/admin/announcements/page.tsx` | 383 | Announcement Preview | Inside `.animate-fadeIn` |
| 16 | `app/(app)/admin/audit-logs/page.tsx` | 277 | Audit Log Detail Inspection | Ad-hoc `fixed inset-0`, no Esc/focus trap/scroll lock, Arabic-only |
| 17 | `components/admin/AcademicLevelsTab.tsx` | 217 | Create / Edit Academic Level | Inside `.animate-fadeIn` |
| 18 | `components/admin/AcademicRulesTab.tsx` | 457 | Create / Edit Academic Rule | Inside `.animate-fadeIn` |
| 19 | `components/admin/AcademicRulesTab.tsx` | 516 | View Matching Students | Inner `max-h-[60vh] overflow-y-auto` double scrollbar |
| 20 | `components/admin/SemestersManagerTab.tsx` | 329 | Create / Edit Semester | Inside `.animate-fadeIn` |
| 21 | `components/admin/CourseContentManager.tsx` | 1732 | Rename Folder | Nested Modal inside parent Content Modal |
| 22 | `components/admin/CourseContentManager.tsx` | 1761 | Edit Material File | Nested Modal inside parent Content Modal |
| 23 | `components/admin/CourseContentManager.tsx` | 1790 | Add / Edit Week | Nested Modal inside parent Content Modal |
| 24 | `components/admin/CourseContentManager.tsx` | 1837 | Add / Edit Lesson | Inner `max-h-[80vh]` + Nested Modal |
| 25 | `components/admin/CourseContentManager.tsx` | 1951 | Add / Edit Assignment | Inner `max-h-[80vh]` + Nested Modal |
| 26 | `components/layout/GlobalSearch.tsx` | 90 | Global Search (`Ctrl+K`) | Ad-hoc `fixed inset-0` inside `<header backdrop-blur-md>` |

*(Shared definition: `components/ui/Modal.tsx:32`; dead unused overlay: `components/layout/Sidebar.tsx:35` — zero references anywhere in `app/`, `components/`, `lib/`, `tests/`.)*

---

### 2.3 Shared Components & Styling Infrastructure

- **Styles & Config:** `app/globals.css`, `design_system_colors.md`, `tailwind.config.ts`
- **UI Primitives (`components/ui/`):** `Button.tsx`, `Input.tsx`, `Badge.tsx`, `Modal.tsx`, `ProgressBar.tsx`, `Skeleton.tsx`  
  *(Added in Phase 2 Batch 1: `Select.tsx`, `Textarea.tsx`, `Table.tsx`, `Tabs.tsx`, `Toast.tsx`, `EmptyState.tsx`, `ConfirmDialog.tsx`)*
- **Navigation & Shell (`components/layout/`):** `Navbar.tsx`, `GlobalSearch.tsx`, `Footer.tsx` *(remove dead `Sidebar.tsx` after confirming 0 imports)*
- **Auth (`components/auth/`):** `MicrosoftAuthButton.tsx`, `RoleGuard.tsx`, `FloatingNotice.tsx`
- **Courses, Materials & Grades:** `CourseCard.tsx`, `CourseGrid.tsx`, `CourseFilters.tsx`, `CourseYearSemesterControls.tsx`, `FileList.tsx`, `ResourceTracker.tsx`, `LessonListItem.tsx`, `GradeTable.tsx`
- **Notifications (`components/notifications/`):** `NotificationBell.tsx`
- **Admin (`components/admin/`):** `CourseContentManager.tsx`, `SemestersManagerTab.tsx`, `AcademicLevelsTab.tsx`, `AcademicRulesTab.tsx`
- **Chat (`components/chat/`):** `ChatSidebar.tsx`, `ChatWindow.tsx`, `ChatMessageBubble.tsx`, `ChatInput.tsx`, `TypingIndicator.tsx`

---

## 3. UI/UX & Engineering Audit Issues

### Category A — Modals, Portals, Stacking Contexts & Scrolling (`Critical`)

1. **`Modal.tsx` does not use a React Portal (`createPortal`)**
   - **Location:** `components/ui/Modal.tsx:31-46`
   - **Severity:** **Critical**
   - **Root Cause:** Ancestors use `.animate-fadeIn` (`app/globals.css:142-154`, applying `transform`) and `.lms-card` (`backdrop-filter: blur(16px)` + `z-index: 1`), creating containing blocks & stacking contexts that trap `fixed inset-0` below `<header class="sticky top-0 z-40">` (`Navbar`) and `Footer`.
   - **Fix:** Rewrite `Modal.tsx` using `createPortal(..., document.body)` at `z-[100]`, full-viewport backdrop, `max-h-[90vh]`, sticky/fixed header & `footer` action bar, single scrollable body (`overflow-y-auto flex-1`), reference-counted body scroll lock (supports nested modals cleanly), topmost-only `Esc` key dismissal, `role="dialog"` / `aria-modal="true"` / `aria-labelledby`, focus trap (`Tab` / `Shift+Tab`), focus restoration, and `aria-label` on close button.

2. **Double scrollbars & unpinned footer buttons in Form Modals**
   - **Location:** `courses/page.tsx:524`, `admin/courses/page.tsx:504`, `courses/[courseId]/page.tsx:744,869`, `CourseContentManager.tsx:663,891,923,1007`, `AcademicRulesTab.tsx:519`, `home/page.tsx:266`.
   - **Severity:** **Critical**
   - **Fix:** Move form actions into `Modal`'s fixed `footer` slot and remove all inner `max-h-* overflow-y-auto` containers inside modal children.

3. **`GlobalSearch` rendered inline inside `<header backdrop-blur-md>`**
   - **Location:** `components/layout/GlobalSearch.tsx:90` inside `Navbar.tsx:144`.
   - **Severity:** **Critical**
   - **Fix:** Migrate `GlobalSearch` overlay into the shared Portal `<Modal />`.

4. **Ad-hoc inline overlays in `my-schedule` and `admin/audit-logs`**
   - **Location:** `app/(app)/my-schedule/page.tsx:281-340`, `app/(app)/admin/audit-logs/page.tsx:277-327`.
   - **Severity:** **High**
   - **Fix:** Replace both with the shared Portal `<Modal />` (also fixing missing Esc/scroll-lock).

---

### Category B — Navbar Responsiveness & Information Architecture (`Critical`)

5. **Search box & right actions overlap `"Dashboard"` link in Navbar**
   - **Location:** `components/layout/Navbar.tsx:144-225` & `GlobalSearch.tsx:66-76`.
   - **Severity:** **Critical**
   - **Root Cause:** Desktop nav links render at `md:` (`768px`) alongside `Logo`, `GlobalSearch`, `Admin` dropdown, `NotificationBell`, and user profile pill (`shrink-0`), overflowing at `768px`, `1024px`, and `~1280-1366px` with two-word admin names and overlapping `Dashboard`. Also crowded at `390px`.
   - **Fix:** Show horizontal links only starting at `xl:` (`1280px`) (using clean mobile/tablet drawer up to `< xl`), shorten nav spacing & user name truncation safely, make `GlobalSearch` compact icon-only below `xl:`, and test/tune widths cleanly.

6. **Navbar dropdowns lack click-outside / `Esc` dismissal & ARIA states**
   - **Location:** `components/layout/Navbar.tsx:222-391`.
   - **Severity:** **Medium**
   - **Fix:** Unify dropdown ref click-outside + `Esc` dismissal and `aria-expanded` / `aria-haspopup="menu"`.

7. **Orphan routes (`Audit Logs`, `Assignments`, `Grades`) & dead `Sidebar.tsx`**
   - **Location:** `Navbar.tsx:231-282`, `app/(app)/admin/page.tsx:130-191`, `app/(app)/dashboard/page.tsx`, `components/layout/Sidebar.tsx`.
   - **Severity:** **High**
   - **Approved Fix:**
     - Add **Audit Logs** to the **Admin menu** (`Navbar`) and **Admin Console** (`/admin`).
     - Link **Assignments** and **Grades** from **Dashboard** (keeping them **out** of `Navbar`).
     - Delete unused `components/layout/Sidebar.tsx` (confirmed 0 imports).

---

### Category C — Background, Visual Hierarchy & Surface Contrast (`High`)

8. **Bright Crown & Neon Waves Bleed Through Cards, Forms & Tables**
   - **Location:** `app/globals.css:16-39, 48-77`, inline hero cards (`home`, `my-semester`, `my-schedule`, `profile`), `app/(auth)/layout.tsx`.
   - **Severity:** **High**
   - **Approved Fix:** Start body background overlay at **`rgba(3, 7, 18, 0.80)`** across mobile/tablet/desktop (`0.80` dimming for user review before darkening further), give `.lms-card`, tables, forms, dropdowns, and modals solid high-opacity surfaces (`#0b1222` / `#0f172a`), and remove radial dot clutter behind data cards/tables.

9. **WCAG AA Text Contrast Issues on Muted Labels, `.glow-heading`, and Disabled Inputs**
   - **Location:** `app/globals.css:41-46`, `profile/page.tsx:167,183`, `courses/[courseId]/page.tsx:538`, `admin/users/page.tsx:223`.
   - **Severity:** **Medium**
   - **Fix:** Upgrade muted text tokens (`#94a3b8` / `#cbd5e1` >= 4.5:1 against `#0b1222`), make read-only inputs legible (`text-slate-200`), and brighten `.glow-heading` gradient contrast.

---

### Category D — Color Semantics: Blue Primary/Selected vs Red Destructive Only (`High`)

10. **Red Used for Primary Buttons, Active Tabs, Chat Bubbles & Badges**
    - **Location:** `globals.css`, `design_system_colors.md`, `Button.tsx`, `Navbar.tsx`, `CourseYearSemesterControls.tsx`, `CourseCard.tsx`, `courses/[courseId]/page.tsx`, `lessons/[lessonId]/page.tsx`, `my-semester/page.tsx`, `my-schedule/page.tsx`, `chat/*`, `settings/page.tsx`, `weeks/page.tsx`, `AcademicRulesTab.tsx`.
    - **Severity:** **High**
    - **Fix:** Standardize **Blue** (`#2563eb` / `#1e6eff`) for all primary CTAs, active nav tabs, selected states, checkboxes, and informational semester selection; reserve **Red** strictly for destructive actions (`Delete`, `Remove`, `Unenroll`, `Suspend`) and critical errors.

---

### Category E — Copy, Plurals, Redundant Labels, Jargon & Mode Clarity (`High`)

11. **Redundant Semester Label `"Semester 1 (Semester 1)"`**
    - **Location:** `components/admin/SemestersManagerTab.tsx:255`
    - **Severity:** **High**
    - **Fix:** Render `{sem.name}` cleanly (only add number suffix when absent from `sem.name`).

12. **Wrong Plurals (`"1 Courses"`, `"1 Semesters"`, `"1 Students"`, `"1 Weeks"`)**
    - **Location:** `SemestersManagerTab.tsx:279`, `AcademicLevelsTab.tsx:183`, `AcademicRulesTab.tsx:408`, `courses/[courseId]/page.tsx:487,690`, `CourseContentManager.tsx:443-445,591-599,682-685,764-767`, `admin/page.tsx:100`.
    - **Severity:** **High**
    - **Fix:** Introduce shared `pluralize()` utility (`lib/utils/format.ts`) across every count string.

13. **Unclear Jargon, Inconsistent Terminology & Arabic-Only Audit Logs Screen**
    - **Location:**
      - `"Semester & Enrollment Engine"` (`SemestersManagerTab.tsx:198`) -> `"Semesters & Course Enrollment"`.
      - `"All Levels"` meaning difficulty (`CourseFilters.tsx:55`) colliding with `"Academic Levels"` meaning university years -> `"All Difficulties"`.
      - Mixed `"Assigned Doctor"` / `"Doctor / Teacher"` / `"Course Lead"` / `"Instructor"` -> `"Instructor"` consistently.
      - Mixed `"Academic Level"` vs `"Academic Year"` -> `"Academic Year"` consistently across user-facing labels.
      - `/admin/audit-logs` (`app/(app)/admin/audit-logs/page.tsx`) -> Translate 100% to English, align LTR table, wrap in `<RoleGuard allowedRoles={['admin']}>`, use shared surface/Modal/Table styles.
      - Missing `Back to Admin Dashboard` link on `/admin/announcements` and `/admin/audit-logs`.

14. **`"Automatic"` vs `"Manual Selection"` Unclear & Toggle vs Badge Ambiguity**
    - **Location:** `components/admin/SemestersManagerTab.tsx:258-274`, `app/(app)/my-semester/page.tsx:207-264`.
    - **Severity:** **High**
    - **Fix:**
      - Explain real behavior clearly in plain helper copy:
        - **Automatic:** *"All active courses in this semester are assigned automatically; students cannot manually select or drop courses."*
        - **Manual Selection:** *"Students choose and save their own courses for this semester from My Semester."*
      - Give Admin `Automatic` / `Manual Selection` control a clear switch/action affordance (`role="switch"`, hover affordance) while keeping `My Semester`'s read-only indicator distinctly non-clickable (`Badge`, no hover glow/button cursor).

---

### Category F — Design System Primitives, States, Accessibility & Confirmations (`High`)

15. **Missing Design System Primitives & Standardized Table / Form Controls**
    - **Location:** All pages (`components/ui/*`).
    - **Severity:** **High**
    - **Fix:** Add `Select`, `Textarea`, `Table`, `Tabs`, `Toast`, `EmptyState`, `ConfirmDialog`; normalize spacing/radii/borders across every route.

16. **Browser `window.confirm()` & Unconfirmed / Unnamed Deletes**
    - **Location:** `SemestersManagerTab.tsx:176`, `AcademicLevelsTab.tsx:125`, `AcademicRulesTab.tsx:195,209`, `admin/courses/page.tsx:425`, `weeks/page.tsx:144`, `admin/announcements/page.tsx:97`, `admin/enrollments/page.tsx:98,111`, `CourseContentManager.tsx:382,505,535,594`, `discussions/[courseId]/page.tsx:138`, plus zero confirmation in `my-schedule/page.tsx:240` and `ChatWindow.tsx:261`.
    - **Severity:** **High**
    - **Fix:** Replace all native `confirm()` prompts and zero-confirm deletes with `<ConfirmDialog />` naming the exact item being deleted.

17. **Forms Missing Required `*`, `htmlFor`/`id`, Loading Skeletons & Error Feedback**
    - **Location:** `Input.tsx`, `home/page.tsx`, `admin/announcements/page.tsx`, `courses/[courseId]/page.tsx`, `assignments/[assignmentId]/page.tsx`, `discussions/[courseId]/page.tsx`, `my-schedule/page.tsx`, `settings/page.tsx`.
    - **Severity:** **High**
    - **Fix:** Proper `useId()` `htmlFor`/`aria-invalid` + visual `*` required markers, loading skeletons on `/home`, explicit error/success toasts on every mutation, hide obsolete password/mock toggles on `/settings`, support `/courses?action=create`.

18. **Keyboard & Screen-Reader Issues (`<div>` buttons, missing `aria-label` & `title`)**
    - **Location:** Clickable `<div>`s (`home`, `my-semester`, `CourseContentManager`, `NotificationBell`, `my-schedule`, `ChatMessageBubble`) and icon buttons (`Modal`, `announcements`, `CourseContentManager`, `weeks`, `AcademicRulesTab`, `SemestersManagerTab`, `ChatInput`, `ChatMessageBubble`).
    - **Severity:** **High**
    - **Fix:** Use native `<button>` / keyboard handlers (`Enter`/`Space`) and add `aria-label` + tooltip on every icon-only button.

---

## 4. Functional Bugs & RLS Verification

See [BUGS.md](file:///e:/cshub/BUGS.md) for all documented logic/permissions bugs and Supabase RLS/middleware verification details.

---

## 5. Phase 2 Master Checklist (Batches, Screens & All 26 Modals)

*Note: Mark **[x] Code** only after implementation & lint/build pass, and mark **[x] Visually Verified** ONLY after live visual inspection or screenshot check.*

### Batch 1 — Tokens & Shared Primitives
- [ ] Code | [ ] Verified (1920/1366/1024/768/390) — `app/globals.css` (`0.80` background overlay, solid surfaces, contrast, tokens) & `design_system_colors.md`
- [ ] Code | [ ] Verified — `lib/utils/format.ts` (`pluralize`, consistent labels)
- [ ] Code | [ ] Verified — `components/ui/Button.tsx` (blue primary, red danger)
- [ ] Code | [ ] Verified — `components/ui/Input.tsx`, `Select.tsx`, `Textarea.tsx`
- [ ] Code | [ ] Verified — `components/ui/Badge.tsx`, `ProgressBar.tsx`, `Skeleton.tsx`
- [ ] Code | [ ] Verified — `components/ui/Modal.tsx` (Portal, `90vh`, fixed header/footer, single scroll, focus trap, Esc, nested scroll lock)
- [ ] Code | [ ] Verified — `components/ui/ConfirmDialog.tsx`, `Toast.tsx`, `Table.tsx`, `Tabs.tsx`, `EmptyState.tsx`
- [ ] Code — Delete unused `components/layout/Sidebar.tsx` (confirmed 0 imports)

### Batch 2 — Navigation & Layout Shell *(STOP & WAIT FOR VISUAL REVIEW AFTER THIS BATCH)*
- [ ] Code | [ ] Verified — `components/layout/Navbar.tsx` (zero search/`Dashboard` overlap across `390–1920px`, `Audit Logs` in Admin menu, no Assignments/Grades in Navbar, outside-click & Esc dropdowns, blue active tabs)
- [ ] Code | [ ] Verified — `components/layout/GlobalSearch.tsx` (Modal #26 moved into Portal `<Modal>`)
- [ ] Code | [ ] Verified — `components/notifications/NotificationBell.tsx` (keyboard accessible items, aria-expanded, blue accent)
- [ ] Code | [ ] Verified — `components/layout/Footer.tsx`, `app/(app)/layout.tsx`, `app/(auth)/layout.tsx`

### Batch 3 — Auth & Core Student Screens
- [ ] Code | [ ] Verified — `app/(auth)/login/page.tsx`, `MicrosoftAuthButton.tsx`, `FloatingNotice.tsx`
- [ ] Code | [ ] Verified — `app/(auth)/confirm/page.tsx`, `app/(auth)/pending-verification/page.tsx`, `app/suspended/page.tsx`, `app/not-found.tsx`
- [ ] Code | [ ] Verified — `app/(app)/home/page.tsx` (Skeleton loading, keyboard cards, Modals #1 & #2)
- [ ] Code | [ ] Verified — `app/(app)/dashboard/page.tsx` (Links to `/assignments` and `/grades`)
- [ ] Code | [ ] Verified — `app/(app)/profile/page.tsx`
- [ ] Code | [ ] Verified — `app/(app)/settings/page.tsx` (hide legacy password & mock notifications cleanly)

### Batch 4 — Courses, Semesters, Schedule, Assignments, Grades, Discussions & Chat
- [ ] Code | [ ] Verified — `app/(app)/courses/page.tsx`, `CourseCard.tsx`, `CourseGrid.tsx`, `CourseFilters.tsx`, `CourseYearSemesterControls.tsx` (`?action=create` fix, Modal #3 single-scroll)
- [ ] Code | [ ] Verified — `app/(app)/courses/[courseId]/page.tsx` (Modals #4, #5, #6, plurals, blue selection, error states)
- [ ] Code | [ ] Verified — `app/(app)/courses/[courseId]/folders/[folderId]/page.tsx`, `FileList.tsx`, `ResourceTracker.tsx` (Modal #7)
- [ ] Code | [ ] Verified — `app/(app)/courses/[courseId]/lessons/[lessonId]/page.tsx`, `LessonListItem.tsx`
- [ ] Code | [ ] Verified — `app/(app)/my-semester/page.tsx` (mode helper text, read-only badge clarity, blue selection)
- [ ] Code | [ ] Verified — `app/(app)/my-schedule/page.tsx` (Modal #10 via Portal `<Modal>`, ConfirmDialog naming slot course)
- [ ] Code | [ ] Verified — `app/(app)/assignments/page.tsx`
- [ ] Code | [ ] Verified — `app/(app)/assignments/[assignmentId]/page.tsx` (Modal #8, error/success toasts)
- [ ] Code | [ ] Verified — `app/(app)/grades/page.tsx`, `GradeTable.tsx`
- [ ] Code | [ ] Verified — `app/(app)/discussions/[courseId]/page.tsx` (Modal #9, ConfirmDialog naming thread, error feedback)
- [ ] Code | [ ] Verified — `app/(app)/chat/page.tsx`, `ChatSidebar.tsx`, `ChatWindow.tsx`, `ChatMessageBubble.tsx`, `ChatInput.tsx`, `TypingIndicator.tsx` (blue active room/bubbles/send, ConfirmDialog for delete, aria-labels)

### Batch 5 — Admin Console Screens
- [ ] Code | [ ] Verified — `app/(app)/admin/page.tsx` (add Audit Logs & full Admin directory)
- [ ] Code | [ ] Verified — `app/(app)/admin/academic-structure/page.tsx`, `AcademicLevelsTab.tsx`, `AcademicRulesTab.tsx` (Modals #17, #18, #19, plurals, ConfirmDialog)
- [ ] Code | [ ] Verified — `app/(app)/admin/courses/page.tsx`, `SemestersManagerTab.tsx`, `CourseContentManager.tsx` (Modals #11, #12, #20–#25, fix `"Semester 1 (Semester 1)"`, `"1 Courses"`, `"Semester & Enrollment Engine"`, auto/manual switch + helper copy, ConfirmDialog naming items)
- [ ] Code | [ ] Verified — `app/(app)/admin/courses/[courseId]/weeks/page.tsx` (Modal #13, ConfirmDialog, aria-labels)
- [ ] Code | [ ] Verified — `app/(app)/admin/enrollments/page.tsx` (ConfirmDialog for unenroll & batch auto-enroll)
- [ ] Code | [ ] Verified — `app/(app)/admin/users/page.tsx`
- [ ] Code | [ ] Verified — `app/(app)/admin/announcements/page.tsx` (Modals #14, #15, validation, toasts, ConfirmDialog, Back link, Pin aria-label)
- [ ] Code | [ ] Verified — `app/(app)/admin/audit-logs/page.tsx` (`RoleGuard` Exception #2, 100% English UI, Modal #16 via Portal `<Modal>`, unified dark surface)
