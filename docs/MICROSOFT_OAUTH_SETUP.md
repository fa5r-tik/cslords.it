# CS Lords — Microsoft OAuth Authentication Setup & Architecture

This guide documents the Microsoft Entra ID (Azure AD) + Supabase Auth integration implemented on **CS Lords** (`https://cslords.it`, Supabase project ref `uvcnazxgqxlfpsgscary`).

---

## 1. Architecture Overview

CS Lords uses **Supabase Auth (PKCE flow)** as the unified authentication backbone with `@supabase/ssr` cookie sessions:

- **UI Entry Points**:
  - `components/auth/MicrosoftAuthButton.tsx` — Shared `"Continue with Microsoft"` button integrated into `app/(auth)/login/page.tsx`.
  - `app/(auth)/login/page.tsx` — Microsoft-only sign-in & registration entry point (email/password login and signup forms removed).
  - `app/(auth)/register/page.tsx` — Server redirect to `/login` (preserving sanitized `?error=` and `?next=` query params for legacy bookmarks).
- **Redirect & Error Safety**:
  - `lib/auth/redirects.ts` — `sanitizeRedirectPath()` and `resolveSafeOrigin()` prevent open redirects, protocol-relative (`//evil.com`) bypasses, redirect loops, and spoofed `X-Forwarded-Host` headers.
  - `lib/auth/errors.ts` — Maps provider/callback failures to safe, non-sensitive error codes with bilingual (English + Arabic RTL) user messages.
- **Server-Side Identity Verification, Profile Sync & Reconciliation**:
  - `lib/auth/microsoft.ts` — `validateMicrosoftIdentity()` verifies the Microsoft Entra Tenant ID (`tid`), OIDC issuer (`iss`), email verification state (`email_verified` / `xms_edov`), rejects B2B guests (`acct = 1`), and rejects consumer domains. `reconcileMicrosoftProfile()` recognizes existing accounts immediately and restricts unclassified ACU accounts. `syncMicrosoftProfileMedia()` fetches the user's Microsoft display name (`/v1.0/me`) and compact profile photo thumbnail (`/v1.0/me/photos/96x96/$value` with fallback to `/v1.0/me/photo/$value`) as a compact `data:` URL into `profiles.full_name` / `profiles.avatar_url` without uploading files to Supabase Storage, clearing `avatar_url` back to `null` when deleted on Microsoft (`404`).
  - `lib/auth/graphTokenCookie.ts` & `app/api/profile/microsoft-sync/route.ts` — Seals the short-lived Microsoft Graph `provider_token` into an AES-256-GCM encrypted `HttpOnly` cookie (`cslords_ms_graph_token`, 1-hour expiry) bound to the authenticated user ID, allowing `Navbar.tsx` to periodically refresh changed or removed Microsoft photos in the background.
  - `app/auth/callback/route.ts` — Handles OAuth error callbacks, OTP `token_hash` verification, and PKCE `code` exchange, then validates Microsoft identity and reconciles `public.profiles`.
- **Route & Action Authorization**:
  - `middleware.ts` — Enforces authentication, `account_status` (`verified`, `unverified`, `suspended`), and `role === 'admin'` on `/admin/**`.
  - `lib/auth/requireVerifiedUser.ts` & `lib/auth/requireAdmin.ts` — Authoritative server-side guards for Server Actions and Route Handlers.
  - `app/(auth)/pending-verification/page.tsx` — Restricted holding view for `unverified` / pending-classification ACU accounts.
  - `app/suspended/page.tsx` — Support notice for `suspended` accounts.

---

## 2. Authentication Flow

1. User clicks **Continue with Microsoft** on `/login`.
2. `MicrosoftAuthButton` sanitizes any optional `next` destination into short-lived same-site cookies (`cslords_oauth_next`, `cslords_oauth_source`) and invokes:
   ```ts
   await supabase.auth.signInWithOAuth({
     provider: 'azure',
     options: {
       scopes: 'email openid profile User.Read',
       redirectTo: `${window.location.origin}/auth/callback`,
       queryParams: {
         prompt: 'select_account',
       },
     },
   })
   ```
   Using the clean `/auth/callback` path without query parameters avoids breaking exact-match Supabase Redirect URL allowlists.
3. Supabase Auth redirects to the ACU single-tenant Microsoft Entra authorization endpoint:
   `https://login.microsoftonline.com/f2b34026-ae5e-4b9c-be0c-4c268dce6de9/oauth2/v2.0/authorize`
4. Microsoft authenticates the user and redirects to Supabase Auth's callback:
   `https://uvcnazxgqxlfpsgscary.supabase.co/auth/v1/callback`
5. Supabase Auth verifies the Microsoft ID token signature, issuer, and `xms_edov` / email claims, issues a PKCE code, and redirects to `/auth/callback?code=...`.
6. `app/auth/callback/route.ts`:
   - Handles any `?error=` / `?error_code=` cancellation or failure safely.
   - Exchanges `code` for a Supabase session via `supabase.auth.exchangeCodeForSession(code)`.
   - Fetches the authoritative Auth user (`adminClient.auth.admin.getUserById`) and JWT `amr` (`supabase.auth.getClaims()`).
   - For OAuth sessions, validates tenant (`tid` and `iss` against `process.env.AZURE_TENANT_ID`), `xms_edov` / `email_verified`, `acct` guest status, and consumer-domain rules.
   - Reconciles `public.profiles` (recognizing pre-existing users automatically) and syncs Microsoft display name (without uploading photos to Supabase Storage) via `syncMicrosoftProfileMedia()`, then routes the user to `/home` (or validated `next`), `/pending-verification`, or `/suspended` (after signing out and clearing cookies).

---

## 3. Microsoft Entra ID Configuration

In **Microsoft Entra ID → App registrations** (Application ID `90f0dd7c-377c-4602-8d41-b5ab6551fd60`, Tenant ID `f2b34026-ae5e-4b9c-be0c-4c268dce6de9`):

1. **Supported account types**: Single tenant (*Accounts in this organizational directory only — Ahram Canadian University*).
2. **Web Redirect URI**:
   - `https://uvcnazxgqxlfpsgscary.supabase.co/auth/v1/callback`
3. **API Permissions**:
   - Microsoft Graph delegated permissions: `openid`, `email`, `profile`, `User.Read` (needed to read display name and `/v1.0/me/photo/$value`).
4. **Optional Claims in App Manifest (`optionalClaims`)** — Strongly recommended for email verification and B2B guest detection:
   ```json
   "optionalClaims": {
     "idToken": [
       { "name": "xms_edov", "source": null, "essential": false, "additionalProperties": [] },
       { "name": "email", "source": null, "essential": false, "additionalProperties": [] },
       { "name": "acct", "source": null, "essential": false, "additionalProperties": [] }
     ],
     "accessToken": [
       { "name": "xms_edov", "source": null, "essential": false, "additionalProperties": [] }
     ],
     "saml2Token": []
   }
   ```
   - `xms_edov` lets Supabase Auth and CS Lords verify that the email domain is verified by the tenant.
   - `acct` lets CS Lords reject B2B external guest users (`acct = 1`) if guests exist in the directory.

---

## 4. Supabase Azure Provider & Redirect URL Configuration

In **Supabase Dashboard (`uvcnazxgqxlfpsgscary`) → Authentication → Providers → Azure**:

1. **Azure Enabled**: `ON`
2. **Client ID**: Entra Application (client) ID (`90f0dd7c-377c-4602-8d41-b5ab6551fd60`)
3. **Secret Value**: Entra Client Secret **Value** (never the Secret ID; stored only in Supabase Auth settings, never in frontend/Git)
4. **Azure Tenant URL**:
   ```
   https://login.microsoftonline.com/f2b34026-ae5e-4b9c-be0c-4c268dce6de9
   ```
   Setting this single-tenant URL causes Supabase Auth (`azure.go`) to enforce `iss === https://login.microsoftonline.com/f2b34026-ae5e-4b9c-be0c-4c268dce6de9/v2.0` on every ID token.

In **Supabase Dashboard → Authentication → URL Configuration**:

- **Site URL**: `https://cslords.it`
- **Additional Redirect URLs**:
  - `https://cslords.it/auth/callback`
  - `https://www.cslords.it/auth/callback` (if `www` is served)
  - `http://localhost:3000/auth/callback` (local development)
  - Preview URLs if testing Vercel previews, e.g., `https://*-cslords.vercel.app/auth/callback`

---

## 5. Environment Variables

Configure these variables in `.env.local` (local) and **Vercel Project Settings → Environment Variables** (Production & Preview):

| Variable | Visibility | Required | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Yes | `https://uvcnazxgqxlfpsgscary.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Yes | Supabase project anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | Yes | Used only in `lib/supabase/admin.ts` on server routes/actions |
| `AZURE_TENANT_ID` | **Server-only** | Yes | Verified ACU Entra Tenant ID (`f2b34026-ae5e-4b9c-be0c-4c268dce6de9`) |
| `NEXT_PUBLIC_SITE_URL` | Public | Optional | Canonical origin fallback (`https://cslords.it`) |
| `SMTP_HOST` | **Server-only** | Optional | Hostinger SMTP host (defaults to `smtp.hostinger.com`) |
| `SMTP_PORT` | **Server-only** | Optional | Hostinger SMTP port (`465` for SSL or `587` for STARTTLS; defaults to `465`) |
| `SMTP_USER` | **Server-only** | Recommended | Full Hostinger mailbox username used to send registration confirmation emails (`lib/email/welcome.ts`) |
| `SMTP_PASS` | **Server-only** | Recommended | Hostinger mailbox password (server-only, never `NEXT_PUBLIC_`) |
| `SMTP_FROM` | **Server-only** | Optional | Sender header for registration emails (defaults to `"Cs Lords" <noreply@cslords.it>`, automatically falls back to `SMTP_USER` if Hostinger returns `553` alias ownership rejection) |

**Security Notes**:
- Never prefix `AZURE_TENANT_ID`, `SUPABASE_SERVICE_ROLE_KEY`, or Azure Client Secret values with `NEXT_PUBLIC_`.
- Remove any unused scratch/duplicate variables from `.env.local` when rotating secrets; never commit `.env.local` to Git.
- If `AZURE_TENANT_ID` is missing or malformed in production, `getConfiguredAzureTenantId()` fails closed and rejects Microsoft OAuth logins with `provider_disabled`.

---

## 6. Account Linking, Roles & Account Status Policy

### Account Linking Behavior
- **Verified Email Auto-Linking**: Supabase Auth links an `azure` OAuth identity to an existing `auth.users` account only when the email matches and is verified (`email_verified` / `xms_edov`).
- **Pre-Existing Profiles**: When `reconcileMicrosoftProfile()` matches an existing CS Lords profile (`student`, `teacher`, or `admin`) via Supabase verified-email identity linking, it preserves **all** existing academic & authorization fields (`role`, `account_status`, `student_id`, `level_id`, `academic_year`, `department`, `semester`, `bio`) untouched, while `syncMicrosoftProfileMedia()` syncs the user's Microsoft display name (`full_name`) and compact Graph thumbnail (`avatar_url` as a `data:` URL, or `null` when deleted on Microsoft) without uploading files to Supabase Storage. Users cannot manually modify or clear `full_name` or `avatar_url` in `/profile`.
- **Conflict Rejection**: If an incoming Microsoft account uses a different `auth.users.id` whose `email` or `student_id` already belongs to another `profiles` record, access is rejected with `account_linking_required` — preventing duplicate profiles or silent account overwrites.

### Role Assignment Rules
- Authentication **never** grants `admin` or `teacher` privileges.
- All newly provisioned accounts default strictly to `role = 'student'`.
- Faculty, doctors, TAs, and staff must have their `role` promoted explicitly by an existing verified administrator via `/admin/users` (`updateUserRoleAction`).

### Pending & Suspended Account Enforcement
- **Auto-Classified CS Students**: New ACU accounts matching `^\d{8}\.[a-zA-Z]+@acu\.edu\.eg$` with an active prefix rule in `public.academic_rules` are provisioned with `role = 'student'`, hydrated academic classification fields, `account_status = 'verified'`, and `auto_enroll_student`.
- **Unclassified ACU Accounts** (faculty, doctors, TAs, staff, or unlisted batches): Provisioned with `role = 'student'` and `account_status = 'unverified'`, logged to `audit_logs`, and routed to `/pending-verification`. `middleware.ts`, `app/(app)/layout.tsx`, `requireVerifiedUser()`, and `requireAdmin()` block all academic and admin routes until an admin verifies and classifies the account in `/admin/users`.
- **Suspended Accounts (`account_status = 'suspended'`)**: Blocked across `app/auth/callback/route.ts`, `middleware.ts`, `app/(auth)/login/page.tsx`, `app/(app)/layout.tsx`, `requireVerifiedUser()`, and `requireAdmin()`. Sessions are signed out and cookies cleared, redirecting to `/suspended`.

---

## 7. Database Inspection & Pending Verification Notes

Because Supabase MCP access to `uvcnazxgqxlfpsgscary` was not available from this workspace, **no DDL migrations were executed against the production database**.

Before final production rollout, an administrator with SQL Editor access on `uvcnazxgqxlfpsgscary` should run the following **read-only inspection queries** to inspect `handle_user_verification`, auth triggers, and `profiles` RLS policies:

```sql
-- 1. Inspect triggers on auth.users and public.profiles
SELECT
  t.tgname AS trigger_name,
  t.tgrelid::regclass AS table_name,
  p.proname AS function_name,
  pg_get_functiondef(p.oid) AS function_definition
FROM pg_trigger t
JOIN pg_proc p ON t.tgfoid = p.oid
WHERE NOT t.tgisinternal
  AND (
    p.proname ILIKE '%verif%'
    OR p.proname ILIKE '%user%'
    OR p.proname ILIKE '%profile%'
    OR t.tgrelid::regclass::text IN ('auth.users', 'public.profiles')
  );

-- 2. Inspect RLS policies on public.profiles and public.academic_rules
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'academic_rules', 'audit_logs')
ORDER BY tablename, policyname;
```

### What to Verify in `handle_user_verification`
1. **No forced `'verified'` status for unclassified OAuth users**: Confirm that if `handle_user_verification` triggers when `auth.users.email_confirmed_at` becomes non-null, it does **not** override `account_status = 'unverified'` for non-student/unclassified ACU accounts (the callback route already enforces `'unverified'` server-side for new unclassified accounts, and preserves `'unverified'` on pre-existing unverified accounts when possible, but an `AFTER UPDATE` trigger on `auth.users` during initial OAuth identity linking should also respect `profiles.account_status = 'unverified'` and `'suspended'`).
2. **No privilege escalation from `raw_user_meta_data`**: Confirm the trigger never reads `raw_user_meta_data->>'role'` to assign `'admin'` or `'teacher'`.
3. **No failure on non-8-digit emails**: Confirm the trigger handles ACU faculty/staff emails (e.g., `dr.name@acu.edu.eg`) gracefully without throwing a regex/substring exception when extracting `student_id`.
4. **Update RLS on `profiles` & Identity Immutability**: Confirm students cannot `UPDATE` their own `role` or `account_status` columns via PostgREST/Supabase client (`WITH CHECK` / column privilege or trigger guard), and run `migration_lock_profile_name.sql` in Supabase SQL Editor so `authenticated`/`anon` sessions cannot alter `profiles.full_name` or `profiles.avatar_url` directly via PostgREST (complementing the read-only fields in `app/(app)/profile/page.tsx` and the bio-only Server Action in `app/(app)/profile/actions.ts`).

---

## 8. Troubleshooting

| Symptom / Error Code | Cause | Resolution |
| --- | --- | --- |
| `provider_disabled` | Supabase Azure provider is disabled or `AZURE_TENANT_ID` is missing/invalid on Vercel | Enable Azure in Supabase Auth Providers, set `AZURE_TENANT_ID` in Vercel env vars (Production & Preview), and redeploy Vercel |
| `invalid_tenant` / `unauthorized_org` | User signed in from an external tenant, B2B guest account, or consumer domain | Ensure user uses their native `@acu.edu.eg` / ACU Entra organizational account |
| `unverified_email` | `email_verified` / `xms_edov` was false or `email_confirmed_at` was missing | Add `xms_edov` optional claim in Entra App Manifest and verify domain ownership |
| `oauth_cancelled` | User closed or cancelled Microsoft consent prompt | Normal cancellation; user can click **Continue with Microsoft** to retry |
| `session_expired` | PKCE verifier cookie missing/expired across tabs or delayed login | Retry login from `/login` or `/register` in the same browser context |
| `account_linking_required` | Existing CS Lords profile has same email/student ID under another Auth UUID | Sign in with original credentials or contact support |
| Redirected to Site URL `/` instead of `/auth/callback` | Callback URL missing from Supabase Redirect URL allowlist | Add `https://cslords.it/auth/callback` and `http://localhost:3000/auth/callback` |
| Next.js build warning about `middleware` deprecation | Next.js 16 prefers `proxy.ts` over `middleware.ts` | Currently retained as `middleware.ts` for compatibility; can be migrated with `npx @next/codemod@canary middleware-to-proxy .` |

---

## 9. Testing Instructions

### Automated Code & Security Suite
Run unit and integration checks (uses isolated mocks; no production DB writes or real credentials):
```bash
npx tsc --noEmit
npm test
npm run build
```

### Live Provider Verification Checklist (Manual / Staging)
End-to-end Microsoft Entra authentication requires an interactive browser login with real ACU organizational and negative test accounts:

1. Verify `AZURE_TENANT_ID` is configured in Vercel and `.env.local`.
2. Test `/login` and `/register` on desktop and mobile (including Arabic error RTL rendering).
3. Test **valid ACU CS student** (`<8-digits>.<name>@acu.edu.eg`) -> verifies profile creation/reuse, `role = 'student'`, `account_status = 'verified'`, and redirect to `/home`.
4. Test **existing admin & existing teacher** -> verifies role preservation (`admin` / `teacher` intact, no overwrite).
5. Test **new ACU doctor/staff** (non-8-digit email) -> verifies `role = 'student'`, `account_status = 'unverified'`, redirect to `/pending-verification`, blocked from `/home`/`/courses`/`/admin`.
6. Test **admin approval flow** -> admin approves status to `verified` and role to `teacher` in `/admin/users`.
7. Test **suspended account** -> verifies sign-out and `/suspended` redirect.
8. Test **personal Microsoft account** (`@outlook.com`) and **external organization account** -> verifies rejection at Entra/Supabase/callback.
9. Test **OAuth cancellation** -> verifies redirect to `/login?error=oauth_cancelled` or `/register?error=oauth_cancelled`.
10. Test **open redirect protection** -> `/auth/callback?next=//evil.com` redirects safely to `/home` (or `/login` on invalid code).
