import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import Module, { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT = path.resolve(__dirname, '..')

// ---------------------------------------------------------------------------
// Test harness state (in-memory mocks, zero real credentials or DB writes)
// ---------------------------------------------------------------------------
const state = {
  cookies: new Map(),
  auditLogs: [],
  profilesById: new Map(),
  academicRules: new Map(),
  authUsersById: new Map(),
  deletedAuthUserIds: [],
  autoEnrollCalls: [],
  signOutCalls: [],
  storageUploads: [],
  storageUploadError: null,
  graphMeResponse: null,
  graphPhotoResponse: null,
  smtpCalls: [],
  smtpError: null,
  exchangeResult: null,
  verifyOtpResult: null,
  claimsResult: { data: { claims: { amr: [{ method: 'oauth', timestamp: 1700000000 }] } }, error: null },
  currentAuthUser: null,
}

function resetState() {
  state.cookies.clear()
  state.auditLogs = []
  state.profilesById.clear()
  state.academicRules.clear()
  state.authUsersById.clear()
  state.deletedAuthUserIds = []
  state.autoEnrollCalls = []
  state.signOutCalls = []
  state.storageUploads = []
  state.storageUploadError = null
  state.graphMeResponse = null
  state.graphPhotoResponse = null
  state.smtpCalls = []
  state.smtpError = null
  state.exchangeResult = null
  state.verifyOtpResult = null
  state.claimsResult = { data: { claims: { amr: [{ method: 'oauth', timestamp: 1700000000 }] } }, error: null }
  state.currentAuthUser = null

  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  process.env.AZURE_TENANT_ID = 'f2b34026-ae5e-4b9c-be0c-4c268dce6de9'
  delete process.env.SMTP_HOST
  delete process.env.SMTP_PORT
  delete process.env.SMTP_USER
  delete process.env.SMTP_PASS
  delete process.env.SMTP_FROM
  delete process.env.SMTP_SECURE
  process.env.NODE_ENV = 'test'
}

// ---------------------------------------------------------------------------
// Lightweight Next.js + Supabase mock modules for testing actual TS source files
// ---------------------------------------------------------------------------
class MockCookieJar {
  constructor() {
    this._map = new Map()
  }
  get(name) {
    return this._map.get(name)
  }
  getAll() {
    return Array.from(this._map.values())
  }
  set(nameOrObj, value, options = {}) {
    if (typeof nameOrObj === 'object') {
      this._map.set(nameOrObj.name, { ...nameOrObj })
    } else {
      this._map.set(nameOrObj, { name: nameOrObj, value, ...options })
    }
  }
  delete(name) {
    this._map.set(name, { name, value: '', maxAge: 0 })
  }
}

class MockNextResponse extends Response {
  constructor(body, init = {}) {
    super(body, init)
    this.cookies = new MockCookieJar()
  }
  static next() {
    return new MockNextResponse(null, { status: 200 })
  }
  static json(body, init = {}) {
    const headers = new Headers(init.headers)
    if (!headers.has('content-type')) {
      headers.set('content-type', 'application/json')
    }
    return new MockNextResponse(JSON.stringify(body), {
      ...init,
      headers,
    })
  }
  static redirect(url, status = 307) {
    const target = typeof url === 'string' ? url : url.toString()
    const res = new MockNextResponse(null, {
      status,
      headers: { location: target },
    })
    return res
  }
}

class MockNextRequest extends Request {
  constructor(url, init = {}) {
    super(url, init)
    const parsed = new URL(url)
    parsed.clone = () => new URL(parsed.toString())
    this.nextUrl = parsed
    this.cookies = new MockCookieJar()
    const cookieHeader = init.headers?.cookie || init.headers?.Cookie
    if (cookieHeader) {
      for (const pair of cookieHeader.split(';')) {
        const idx = pair.indexOf('=')
        if (idx > 0) {
          this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim())
        }
      }
    }
  }
}

function createQueryBuilder(table) {
  const filters = []
  let neqFilters = []
  let ilikeFilters = []
  let updateData = null
  let insertData = null

  const applyFilters = (rows) =>
    rows.filter((row) => {
      for (const [col, val] of filters) {
        if (row[col] !== val) return false
      }
      for (const [col, val] of neqFilters) {
        if (row[col] === val) return false
      }
      for (const [col, val] of ilikeFilters) {
        if (String(row[col] ?? '').toLowerCase() !== String(val ?? '').toLowerCase()) return false
      }
      return true
    })

  const execute = async () => {
    if (table === 'profiles') {
      if (insertData) {
        const row = { created_at: new Date().toISOString(), ...insertData }
        state.profilesById.set(row.id, row)
        return { data: row, error: null }
      }
      const matched = applyFilters(Array.from(state.profilesById.values()))
      if (updateData) {
        for (const row of matched) {
          Object.assign(row, updateData)
          state.profilesById.set(row.id, row)
        }
        return { data: matched[0] ?? null, error: null }
      }
      return { data: matched[0] ?? null, error: null }
    }

    if (table === 'academic_rules') {
      const matched = applyFilters(Array.from(state.academicRules.values()))
      return { data: matched[0] ?? null, error: null }
    }

    return { data: null, error: null }
  }

  const builder = {
    select() {
      return builder
    },
    eq(col, val) {
      filters.push([col, val])
      return builder
    },
    neq(col, val) {
      neqFilters.push([col, val])
      return builder
    },
    ilike(col, val) {
      ilikeFilters.push([col, val])
      return builder
    },
    limit() {
      return builder
    },
    insert(payload) {
      insertData = payload
      return builder
    },
    update(payload) {
      updateData = payload
      return builder
    },
    single: execute,
    maybeSingle: execute,
    then(resolve, reject) {
      return execute().then(resolve, reject)
    },
  }
  return builder
}

function createMockSupabaseClient() {
  return {
    auth: {
      async getUser() {
        return { data: { user: state.currentAuthUser }, error: null }
      },
      async getClaims() {
        return state.claimsResult
      },
      async verifyOtp() {
        return state.verifyOtpResult ?? { data: { user: null, session: null }, error: { message: 'Invalid token' } }
      },
      async exchangeCodeForSession() {
        return state.exchangeResult ?? { data: { user: null, session: null }, error: { code: 'bad_code_verifier', message: 'Invalid code' } }
      },
      async signOut() {
        state.signOutCalls.push(true)
        state.currentAuthUser = null
        return { error: null }
      },
      admin: {
        async getUserById(id) {
          const u = state.authUsersById.get(id) ?? state.currentAuthUser
          return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'Not found' } }
        },
        async deleteUser(id) {
          state.deletedAuthUserIds.push(id)
          state.authUsersById.delete(id)
          state.profilesById.delete(id)
          return { data: {}, error: null }
        },
      },
    },
    from(table) {
      return createQueryBuilder(table)
    },
    storage: {
      from(bucket) {
        return {
          async upload(objectPath, bytes, options) {
            if (state.storageUploadError) {
              return { data: null, error: state.storageUploadError }
            }
            state.storageUploads.push({ bucket, objectPath, bytes, options })
            return { data: { path: objectPath }, error: null }
          },
          getPublicUrl(objectPath) {
            return {
              data: {
                publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${objectPath}`,
              },
            }
          },
        }
      },
    },
    async rpc(fnName, args) {
      if (fnName === 'auto_enroll_student') {
        state.autoEnrollCalls.push(args.p_student_id)
      }
      return { data: 1, error: null }
    },
  }
}

const mockModules = {
  'next/server': {
    NextResponse: MockNextResponse,
    NextRequest: MockNextRequest,
  },
  'next/cache': {
    revalidatePath() {},
  },
  'next/headers': {
    async cookies() {
      return {
        get(name) {
          const v = state.cookies.get(name)
          return v ? { name, value: v } : undefined
        },
        getAll() {
          return Array.from(state.cookies.entries()).map(([name, value]) => ({ name, value }))
        },
        set(name, value) {
          state.cookies.set(name, value)
        },
        delete(name) {
          state.cookies.delete(name)
        },
      }
    },
    async headers() {
      return new Headers()
    },
  },
  '@supabase/ssr': {
    createServerClient() {
      return createMockSupabaseClient()
    },
  },
  '@/lib/supabase/admin': {
    createAdminClient() {
      return createMockSupabaseClient()
    },
  },
  '@/lib/supabase/server': {
    async createClient() {
      return createMockSupabaseClient()
    },
  },
  '@/lib/audit/auditLogger': {
    async logAuditEvent(payload) {
      state.auditLogs.push(payload)
      return 'mock-audit-id'
    },
  },
  nodemailer: {
    createTransport(transportOptions) {
      return {
        async sendMail(mailOptions) {
          const errMsg =
            typeof state.smtpError === 'function'
              ? state.smtpError(mailOptions)
              : state.smtpError
          if (errMsg) {
            throw new Error(errMsg)
          }
          state.smtpCalls.push({ transportOptions, mailOptions })
          return { messageId: `mock-msg-${state.smtpCalls.length}` }
        },
      }
    },
  },
}

const tsResolveMap = new Map()
const originalLoad = Module._load
Module._load = function patchedLoad(request, parent, isMain) {
  if (Object.prototype.hasOwnProperty.call(mockModules, request)) {
    return mockModules[request]
  }
  return originalLoad.call(this, request, parent, isMain)
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (Object.prototype.hasOwnProperty.call(mockModules, specifier)) {
      return { shortCircuit: true, url: `mock://${encodeURIComponent(specifier)}` }
    }

    let candidatePath = null
    if (specifier.startsWith('@/')) {
      candidatePath = path.join(ROOT, specifier.slice(2))
    } else if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file://')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL))
      candidatePath = path.resolve(parentDir, specifier)
    }

    if (candidatePath) {
      for (const ext of ['', '.ts', '.tsx']) {
        const full = candidatePath + ext
        if (fs.existsSync(full) && fs.statSync(full).isFile() && (full.endsWith('.ts') || full.endsWith('.tsx'))) {
          const url = new URL(`file:///${full.replace(/\\/g, '/')}`).href
          tsResolveMap.set(url, full)
          return { shortCircuit: true, url }
        }
      }
    }
    return nextResolve(specifier, context)
  },
  load(url, context, nextLoad) {
    if (url.startsWith('mock://')) {
      const modName = decodeURIComponent(url.slice('mock://'.length))
      const exportsObj = mockModules[modName]
      const keys = Object.keys(exportsObj)
      const code = `
        import { createRequire } from 'node:module';
        const mod = globalThis.__CSLORDS_TEST_MOCKS__[${JSON.stringify(modName)}];
        ${keys.map((k) => `export const ${k} = mod[${JSON.stringify(k)}];`).join('\n')}
        export default mod;
      `
      return { shortCircuit: true, format: 'module', source: code }
    }

    if (tsResolveMap.has(url)) {
      const filePath = tsResolveMap.get(url)
      const sourceText = fs.readFileSync(filePath, 'utf8')
      const { outputText } = ts.transpileModule(sourceText, {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
        fileName: filePath,
      })
      return { shortCircuit: true, format: 'module', source: outputText }
    }

    return nextLoad(url, context)
  },
})

globalThis.__CSLORDS_TEST_MOCKS__ = mockModules

const originalFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  const target = typeof url === 'string' ? url : url.toString()
  if (
    target.startsWith('https://graph.microsoft.com/v1.0/me/photo') ||
    target.startsWith('https://graph.microsoft.com/beta/me/photo')
  ) {
    if (state.graphPhotoResponse) return state.graphPhotoResponse(target)
    return new Response(null, { status: 404 })
  }
  if (target.startsWith('https://graph.microsoft.com/v1.0/me')) {
    if (state.graphMeResponse) return state.graphMeResponse()
    return new Response(null, { status: 404 })
  }
  return originalFetch(url, init)
}

const { sanitizeRedirectPath, resolveSafeOrigin, OAUTH_NEXT_COOKIE_NAME } =
  await import('@/lib/auth/redirects')
const { getAuthErrorMessage, mapOAuthCallbackError, mapOAuthInitiationError } =
  await import('@/lib/auth/errors')
const {
  validateMicrosoftIdentity,
  reconcileMicrosoftProfile,
  syncMicrosoftProfileMedia,
  getConfiguredAzureTenantId,
} = await import('@/lib/auth/microsoft')
const {
  sealGraphToken,
  unsealGraphToken,
  MS_GRAPH_TOKEN_COOKIE_NAME,
} = await import('@/lib/auth/graphTokenCookie')
const { requireAdmin } = await import('@/lib/auth/requireAdmin')
const { requireVerifiedUser } = await import('@/lib/auth/requireVerifiedUser')
const { updateUserRoleAction, updateUserAccountStatusAction } = await import('@/app/(app)/admin/actions')
const { updateOwnProfileAction } = await import('@/app/(app)/profile/actions')
const {
  POST: microsoftSyncPOST,
  DELETE: microsoftSyncDELETE,
} = await import('@/app/api/profile/microsoft-sync/route')
const { GET: callbackGET } = await import('@/app/auth/callback/route')
const { middleware } = await import('@/middleware')

const ACU_TID = 'f2b34026-ae5e-4b9c-be0c-4c268dce6de9'
const OTHER_TID = '11111111-2222-3333-4444-555555555555'

function makeAzureUser({
  id = 'user-1',
  email = '42510428.student@acu.edu.eg',
  tid = ACU_TID,
  iss = `https://login.microsoftonline.com/${tid}/v2.0`,
  emailVerified = true,
  xmsEdov = true,
  acct = undefined,
  emailConfirmedAt = '2026-12-23T10:00:00Z',
  createdAt = new Date().toISOString(),
  extraIdentities = [],
} = {}) {
  const customClaims = { tid }
  if (xmsEdov !== undefined) customClaims.xms_edov = xmsEdov
  if (acct !== undefined) customClaims.acct = acct

  return {
    id,
    email,
    email_confirmed_at: emailConfirmedAt,
    created_at: createdAt,
    app_metadata: { provider: extraIdentities.length ? extraIdentities[0].provider : 'azure', providers: ['azure', ...extraIdentities.map((i) => i.provider)] },
    user_metadata: { role: 'admin', full_name: 'OAuth Display Name' },
    identities: [
      ...extraIdentities,
      {
        id: 'azure-sub-1',
        user_id: id,
        identity_id: 'ident-azure-1',
        provider: 'azure',
        identity_data: {
          sub: 'azure-sub-1',
          email,
          email_verified: emailVerified,
          full_name: 'OAuth Display Name',
          iss,
          custom_claims: customClaims,
        },
      },
    ],
  }
}

// ---------------------------------------------------------------------------
// 1. Redirect & Origin Validation Tests
// ---------------------------------------------------------------------------
test('sanitizeRedirectPath allows safe internal relative paths and blocks open redirects', () => {
  assert.equal(sanitizeRedirectPath('/courses/cs101?tab=weeks#top'), '/courses/cs101?tab=weeks#top')
  assert.equal(sanitizeRedirectPath('/home'), '/home')

  // Reject external, protocol-relative, encoded, backslash, and loop URLs
  for (const dangerous of [
    'https://evil.com',
    'http://evil.com/home',
    '//evil.com',
    '///evil.com',
    '/%2f/evil.com',
    '%2f%2fevil.com',
    '/\\evil.com',
    '/@evil.com',
    'javascript:alert(1)',
    '/home\r\nLocation: https://evil.com',
    '/auth/callback?code=123',
    '/login',
    '/register',
    '',
    null,
  ]) {
    assert.equal(sanitizeRedirectPath(dangerous), '/home', `Failed to sanitize: ${String(dangerous)}`)
  }
})

test('resolveSafeOrigin ignores spoofed X-Forwarded-Host in production', () => {
  process.env.NODE_ENV = 'production'
  const req = new MockNextRequest('https://cslords.it/auth/callback?code=abc', {
    headers: { 'x-forwarded-host': 'evil.attacker.com', 'x-forwarded-proto': 'https' },
  })
  assert.equal(resolveSafeOrigin(req), 'https://cslords.it')

  const trustedReq = new MockNextRequest('https://cslords.it/auth/callback?code=abc', {
    headers: { 'x-forwarded-host': 'www.cslords.it', 'x-forwarded-proto': 'https' },
  })
  assert.equal(resolveSafeOrigin(trustedReq), 'https://www.cslords.it')
})

// ---------------------------------------------------------------------------
// 2. Error Mapping Tests
// ---------------------------------------------------------------------------
test('OAuth error mapping returns safe bilingual messages without leaking raw provider payloads', () => {
  assert.equal(mapOAuthCallbackError('access_denied', null, 'User cancelled login'), 'oauth_cancelled')
  assert.equal(mapOAuthCallbackError('server_error', 'provider_disabled', null), 'provider_disabled')
  assert.equal(mapOAuthCallbackError(null, 'bad_code_verifier', null), 'session_expired')
  assert.equal(mapOAuthCallbackError('invalid_request', null, 'AADSTS50020: tenant issue'), 'unauthorized_org')
  assert.equal(mapOAuthInitiationError({ message: 'Unsupported provider: provider is not enabled' }), 'provider_disabled')
  assert.equal(mapOAuthInitiationError({ message: 'Failed to fetch' }), 'network_error')

  const cancelledMsg = getAuthErrorMessage('oauth_cancelled')
  assert.ok(cancelledMsg?.en && cancelledMsg?.ar)
  const rawLeak = getAuthErrorMessage('internal_sql_error_stack_trace_secret')
  assert.equal(rawLeak?.en, getAuthErrorMessage('oauth_failed')?.en)
})

// ---------------------------------------------------------------------------
// 3. Microsoft Entra Tenant & Claim Validation Tests
// ---------------------------------------------------------------------------
test('validateMicrosoftIdentity accepts valid ACU organizational accounts and rejects unauthorized ones', () => {
  resetState()
  const tid = getConfiguredAzureTenantId()
  assert.equal(tid, ACU_TID)

  // Valid CS student
  assert.equal(validateMicrosoftIdentity(makeAzureUser(), tid).ok, true)

  // Valid ACU doctor/faculty without 8-digit prefix
  const facultyRes = validateMicrosoftIdentity(
    makeAzureUser({ email: 'dr.ahmed@acu.edu.eg' }),
    tid
  )
  assert.equal(facultyRes.ok, true)

  // Valid ACU subdomain
  const subdomainRes = validateMicrosoftIdentity(
    makeAzureUser({ email: 'ta.sara@fci.acu.edu.eg' }),
    tid
  )
  assert.equal(subdomainRes.ok, true)

  // Wrong tenant (Scenario 9)
  const wrongTenant = validateMicrosoftIdentity(makeAzureUser({ tid: OTHER_TID }), tid)
  assert.equal(wrongTenant.ok, false)
  assert.equal(wrongTenant.errorCode, 'invalid_tenant')

  // Personal Microsoft / consumer email (Scenario 8)
  const consumer = validateMicrosoftIdentity(makeAzureUser({ email: 'someone@outlook.com' }), tid)
  assert.equal(consumer.ok, false)
  assert.equal(consumer.errorCode, 'unauthorized_org')

  // Entra B2B guest (acct = 1)
  const guest = validateMicrosoftIdentity(makeAzureUser({ acct: 1 }), tid)
  assert.equal(guest.ok, false)
  assert.equal(guest.errorCode, 'unauthorized_org')

  // Unverified email / xms_edov=false
  const unverifiedEdov = validateMicrosoftIdentity(makeAzureUser({ xmsEdov: false }), tid)
  assert.equal(unverifiedEdov.ok, false)
  assert.equal(unverifiedEdov.errorCode, 'unverified_email')

  // Missing email
  const missingEmail = validateMicrosoftIdentity(makeAzureUser({ email: '' }), tid)
  assert.equal(missingEmail.ok, false)
  assert.equal(missingEmail.errorCode, 'missing_email')

  // Fail closed when AZURE_TENANT_ID missing
  assert.equal(validateMicrosoftIdentity(makeAzureUser(), null).ok, false)
})

// ---------------------------------------------------------------------------
// 4. Account Linking, Role Preservation & Provisioning Scenarios (1-7)
// ---------------------------------------------------------------------------
test('Scenarios 1-3: Existing student, admin, and teacher preserve roles, status, and academic info', async () => {
  resetState()
  for (const existing of [
    {
      id: 'stu-1',
      email: '42510111.omar@acu.edu.eg',
      full_name: 'Omar Original',
      role: 'student',
      account_status: 'verified',
      student_id: '42510111',
      level_id: 'lvl-2',
      academic_year: 2,
      department: 'Computer Science',
      semester: 1,
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'adm-1',
      email: '42410001.admin@acu.edu.eg',
      full_name: 'Admin Original',
      role: 'admin',
      account_status: 'verified',
      student_id: '42410001',
      level_id: 'lvl-3',
      academic_year: 3,
      department: 'Computer Science',
      semester: 1,
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'tch-1',
      email: 'dr.mona@acu.edu.eg',
      full_name: 'Dr. Mona',
      role: 'teacher',
      account_status: 'verified',
      student_id: null,
      level_id: null,
      academic_year: null,
      department: 'Computer Science',
      semester: null,
      created_at: '2026-01-01T00:00:00Z',
    },
  ]) {
    state.profilesById.set(existing.id, { ...existing })
    const user = makeAzureUser({
      id: existing.id,
      email: existing.email,
      createdAt: existing.created_at,
      extraIdentities: [{ provider: 'email', id: existing.id, user_id: existing.id, identity_id: 'e1' }],
    })
    const validated = validateMicrosoftIdentity(user, ACU_TID)
    assert.equal(validated.ok, true)
    const rec = await reconcileMicrosoftProfile(user, validated.identity)
    assert.equal(rec.outcome, 'verified')
    assert.equal(rec.isNewAccount, false)
    assert.deepEqual(state.profilesById.get(existing.id), existing)
  }
})

test('Scenario 4 & 5: New CS student auto-classifies as student; unclassified ACU staff stays unverified', async () => {
  resetState()
  state.academicRules.set('42510', {
    id: 'rule-2',
    prefix: '42510',
    level_id: 'lvl-2',
    academic_year: 2,
    semester: 1,
    department: 'Computer Science',
    is_enabled: true,
  })

  // Scenario 4: New CS student matching academic_rules
  const newStudent = makeAzureUser({ id: 'new-stu', email: '42510999.ali@acu.edu.eg' })
  const vStu = validateMicrosoftIdentity(newStudent, ACU_TID)
  assert.equal(vStu.ok, true)
  const rStu = await reconcileMicrosoftProfile(newStudent, vStu.identity)
  assert.equal(rStu.outcome, 'verified')
  assert.equal(rStu.profile.role, 'student')
  assert.equal(rStu.profile.student_id, '42510999')
  assert.equal(rStu.profile.academic_year, 2)

  // Scenario 5: Unclassified ACU staff/faculty (must NEVER become teacher/admin or verified)
  const newStaff = makeAzureUser({ id: 'new-staff', email: 'dr.khaled@acu.edu.eg' })
  const vStaff = validateMicrosoftIdentity(newStaff, ACU_TID)
  assert.equal(vStaff.ok, true)
  const rStaff = await reconcileMicrosoftProfile(newStaff, vStaff.identity)
  assert.equal(rStaff.outcome, 'pending_verification')
  assert.equal(rStaff.profile.role, 'student')
  assert.equal(rStaff.profile.account_status, 'unverified')

  // Even if a DB trigger prematurely marked a new unclassified profile 'verified', reconcile restricts it
  state.profilesById.set('premature-1', {
    id: 'premature-1',
    email: 'ta.nour@acu.edu.eg',
    full_name: 'TA Nour',
    role: 'teacher',
    account_status: 'verified',
    student_id: null,
    level_id: null,
    academic_year: null,
    department: null,
    semester: null,
    created_at: new Date().toISOString(),
  })
  const triggerUser = makeAzureUser({ id: 'premature-1', email: 'ta.nour@acu.edu.eg' })
  const vTrigger = validateMicrosoftIdentity(triggerUser, ACU_TID)
  const rTrigger = await reconcileMicrosoftProfile(triggerUser, vTrigger.identity)
  assert.equal(rTrigger.outcome, 'pending_verification')
  assert.equal(state.profilesById.get('premature-1').role, 'student')
  assert.equal(state.profilesById.get('premature-1').account_status, 'unverified')
})

test('Duplicate email / student_id conflict prevents creating duplicate profiles', async () => {
  resetState()
  state.profilesById.set('orig-1', {
    id: 'orig-1',
    email: '42510777.hoda@acu.edu.eg',
    full_name: 'Hoda',
    role: 'student',
    account_status: 'verified',
    student_id: '42510777',
    level_id: 'lvl-2',
    academic_year: 2,
    department: 'Computer Science',
    semester: 1,
    created_at: '2026-01-01T00:00:00Z',
  })

  const dupUser = makeAzureUser({ id: 'dup-2', email: '42510777.hoda@acu.edu.eg' })
  const vDup = validateMicrosoftIdentity(dupUser, ACU_TID)
  const rDup = await reconcileMicrosoftProfile(dupUser, vDup.identity)
  assert.equal(rDup.outcome, 'error')
  assert.equal(rDup.errorCode, 'account_linking_required')
  assert.equal(state.profilesById.has('dup-2'), false)
})

// ---------------------------------------------------------------------------
// 5. Full Callback Route Handler Tests (Scenarios 6-15)
// ---------------------------------------------------------------------------
test('Callback route handles cancellation, invalid code, malicious next, wrong tenant, and suspended users', async () => {
  // Scenario 10: OAuth cancelled (always redirects to /login)
  resetState()
  let res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?error=access_denied'))
  assert.equal(res.status, 307)
  assert.equal(res.headers.get('location'), 'https://cslords.it/login?error=oauth_cancelled')

  // Scenario 11: Invalid code
  resetState()
  state.exchangeResult = { data: { user: null, session: null }, error: { code: 'bad_code_verifier', message: 'bad' } }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=bad-secret-code'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/login?error=session_expired')
  // Confirm authorization code is never stored in audit logs
  assert.equal(JSON.stringify(state.auditLogs).includes('bad-secret-code'), false)

  // Scenario 12: Malicious external next URL (query & cookie) coerced safely to /home
  resetState()
  state.academicRules.set('42510', { id: 'r1', prefix: '42510', level_id: 'l1', academic_year: 2, semester: 1, department: 'CS', is_enabled: true })
  const validStu = makeAzureUser({ id: 'stu-ok', email: '42510123.sara@acu.edu.eg' })
  state.authUsersById.set('stu-ok', validStu)
  state.exchangeResult = { data: { user: validStu, session: { user: validStu } }, error: null }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok&next=//evil.com'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/home')

  state.cookies.set(OAUTH_NEXT_COOKIE_NAME, '/courses/cs101')
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/courses/cs101')

  // Scenario 9 via Callback: Wrong tenant signs out, deletes cookies, and cleans up brand-new auth user
  resetState()
  const badTenantUser = makeAzureUser({ id: 'bad-tid-user', tid: OTHER_TID })
  state.authUsersById.set('bad-tid-user', badTenantUser)
  state.exchangeResult = { data: { user: badTenantUser, session: { user: badTenantUser } }, error: null }
  const badReq = new MockNextRequest('https://cslords.it/auth/callback?code=ok', {
    headers: { cookie: 'sb-test-auth-token=stale' },
  })
  res = await callbackGET(badReq)
  assert.equal(res.headers.get('location'), 'https://cslords.it/login?error=invalid_tenant')
  assert.equal(state.signOutCalls.length, 1)
  assert.deepEqual(state.deletedAuthUserIds, ['bad-tid-user'])
  assert.equal(res.cookies.get('sb-test-auth-token')?.maxAge, 0)

  // Scenario 6 via Callback: Suspended user rejected & sent to /suspended
  resetState()
  state.profilesById.set('susp-1', {
    id: 'susp-1',
    email: '42510333.bad@acu.edu.eg',
    full_name: 'Suspended',
    role: 'student',
    account_status: 'suspended',
    student_id: '42510333',
    level_id: null,
    academic_year: 2,
    department: 'Computer Science',
    semester: 1,
    created_at: '2026-01-01T00:00:00Z',
  })
  const suspUser = makeAzureUser({ id: 'susp-1', email: '42510333.bad@acu.edu.eg', createdAt: '2026-01-01T00:00:00Z' })
  state.authUsersById.set('susp-1', suspUser)
  state.exchangeResult = { data: { user: suspUser, session: { user: suspUser } }, error: null }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/suspended')
  assert.equal(state.signOutCalls.length, 1)
  assert.equal(state.deletedAuthUserIds.length, 0) // Never delete existing user

  // Scenario 5 via Callback: Unclassified ACU staff/faculty -> restricted & sent to /pending-verification
  resetState()
  const staffUser = makeAzureUser({ id: 'staff-cb', email: 'dr.hassan@acu.edu.eg' })
  state.authUsersById.set('staff-cb', staffUser)
  state.exchangeResult = { data: { user: staffUser, session: { user: staffUser } }, error: null }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/pending-verification')
  assert.equal(state.profilesById.get('staff-cb').role, 'student')
  assert.equal(state.profilesById.get('staff-cb').account_status, 'unverified')

  // Scenario 7 via Callback: Existing unverified user stays unverified and is routed to /pending-verification
  resetState()
  state.profilesById.set('unv-cb', {
    id: 'unv-cb',
    email: '42510444.pending@acu.edu.eg',
    full_name: 'Pending Student',
    role: 'student',
    account_status: 'unverified',
    student_id: '42510444',
    level_id: null,
    academic_year: 2,
    department: 'Computer Science',
    semester: 1,
    created_at: '2026-01-01T00:00:00Z',
  })
  const unvUser = makeAzureUser({ id: 'unv-cb', email: '42510444.pending@acu.edu.eg', createdAt: '2026-01-01T00:00:00Z' })
  state.authUsersById.set('unv-cb', unvUser)
  state.exchangeResult = { data: { user: unvUser, session: { user: unvUser } }, error: null }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/pending-verification')
  assert.equal(state.profilesById.get('unv-cb').account_status, 'unverified')

  // Scenario 10 & 13 (provider disabled -> always redirects to /login)
  resetState()
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?error=server_error&error_code=provider_disabled'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/login?error=provider_disabled')

  resetState()
  delete process.env.AZURE_TENANT_ID
  const noTidUser = makeAzureUser({ id: 'no-tid-user' })
  state.authUsersById.set('no-tid-user', noTidUser)
  state.exchangeResult = { data: { user: noTidUser, session: { user: noTidUser } }, error: null }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/login?error=provider_disabled')

  // Microsoft Graph display name & external OIDC avatar sync without uploading to Supabase Storage
  resetState()
  const existingProfile = {
    id: 'stu-sync-1',
    email: '42510888.youssef@acu.edu.eg',
    full_name: 'Old Nickname',
    avatar_url: null,
    role: 'student',
    account_status: 'verified',
    student_id: '42510888',
    level_id: 'lvl-2',
    academic_year: 2,
    department: 'Computer Science',
    semester: 1,
    created_at: '2026-01-01T00:00:00Z',
  }
  state.profilesById.set('stu-sync-1', existingProfile)
  const syncUser = makeAzureUser({
    id: 'stu-sync-1',
    email: '42510888.youssef@acu.edu.eg',
    createdAt: '2026-01-01T00:00:00Z',
    extraIdentities: [{ provider: 'email', id: 'stu-sync-1', user_id: 'stu-sync-1', identity_id: 'e-sync' }],
  })
  syncUser.identities[1].identity_data.picture = 'https://cdn.example.microsoft.com/photo/youssef.jpg'
  state.authUsersById.set('stu-sync-1', syncUser)
  state.graphMeResponse = () =>
    new Response(JSON.stringify({ displayName: 'Youssef Mohamed' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  state.exchangeResult = {
    data: { user: syncUser, session: { user: syncUser, provider_token: 'ms-graph-token' } },
    error: null,
  }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/home')
  assert.equal(state.storageUploads.length, 0)
  assert.equal(state.profilesById.get('stu-sync-1').full_name, 'Youssef Mohamed')
  assert.equal(state.profilesById.get('stu-sync-1').avatar_url, 'https://cdn.example.microsoft.com/photo/youssef.jpg')
  assert.equal(state.profilesById.get('stu-sync-1').role, 'student')
  assert.equal(state.profilesById.get('stu-sync-1').student_id, '42510888')
  assert.equal(state.profilesById.get('stu-sync-1').academic_year, 2)

  // Authenticated Graph API endpoint URLs are never saved into avatar_url (would 401 in browser)
  const graphUrlUser = makeAzureUser({ id: 'stu-graph-url', email: '42510890.tariq@acu.edu.eg' })
  graphUrlUser.identities[0].identity_data.picture = 'https://graph.microsoft.com/v1.0/me/photo/$value'
  const vGraphUrl = validateMicrosoftIdentity(graphUrlUser, ACU_TID)
  assert.equal(vGraphUrl.ok, true)
  assert.equal(vGraphUrl.identity.avatarUrl, null)

  // Clearing photo on Microsoft (404 on both 96x96 & /me/photo/$value) resets avatar_url to null
  resetState()
  const existingWithAvatar = {
    id: 'stu-sync-2',
    email: '42510889.salma@acu.edu.eg',
    full_name: 'Salma',
    avatar_url: 'data:image/jpeg;base64,oldphoto',
    role: 'admin',
    account_status: 'verified',
    student_id: '42510889',
    level_id: 'lvl-2',
    academic_year: 2,
    department: 'Computer Science',
    semester: 1,
    created_at: '2026-01-01T00:00:00Z',
  }
  state.profilesById.set('stu-sync-2', existingWithAvatar)
  state.graphMeResponse = () =>
    new Response(JSON.stringify({ displayName: 'Salma Admin' }), { status: 200 })
  let mediaRes = await syncMicrosoftProfileMedia({
    userId: 'stu-sync-2',
    providerToken: 'ms-graph-token',
    fallbackName: 'Salma',
    oidcAvatarUrl: null,
    currentProfile: existingWithAvatar,
  })
  assert.equal(state.storageUploads.length, 0)
  assert.equal(mediaRes.fullName, 'Salma Admin')
  assert.equal(mediaRes.avatarUrl, null)
  assert.equal(mediaRes.updated, true)
  assert.equal(state.profilesById.get('stu-sync-2').avatar_url, null)
  assert.equal(state.profilesById.get('stu-sync-2').role, 'admin')

  // Microsoft Graph 96x96 JPEG thumbnail syncs as compact Data URL without Storage uploads
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xaa, 0xbb])
  state.graphPhotoResponse = (target) => {
    if (target.includes('/96x96/')) {
      return new Response(fakeJpeg, { status: 200, headers: { 'content-type': 'image/jpeg' } })
    }
    return new Response(null, { status: 404 })
  }
  mediaRes = await syncMicrosoftProfileMedia({
    userId: 'stu-sync-2',
    providerToken: 'ms-graph-token',
    fallbackName: 'Salma',
    oidcAvatarUrl: null,
    currentProfile: state.profilesById.get('stu-sync-2'),
  })
  assert.equal(state.storageUploads.length, 0)
  assert.equal(mediaRes.updated, true)
  assert.equal(
    mediaRes.avatarUrl,
    `data:image/jpeg;base64,${Buffer.from(fakeJpeg).toString('base64')}`
  )

  // Expired Graph token (401) preserves existing avatar_url rather than wiping it
  state.graphMeResponse = () => new Response(null, { status: 401 })
  state.graphPhotoResponse = () => new Response(null, { status: 401 })
  mediaRes = await syncMicrosoftProfileMedia({
    userId: 'stu-sync-2',
    providerToken: 'expired-token',
    fallbackName: 'Salma',
    oidcAvatarUrl: null,
    currentProfile: state.profilesById.get('stu-sync-2'),
  })
  assert.equal(mediaRes.tokenExpired, true)
  assert.equal(
    state.profilesById.get('stu-sync-2').avatar_url,
    `data:image/jpeg;base64,${Buffer.from(fakeJpeg).toString('base64')}`
  )

  // Scenario 14 & 15: Preserves OTP & PKCE recovery callbacks
  resetState()
  state.profilesById.set('rec-1', {
    id: 'rec-1',
    email: '42510111.omar@acu.edu.eg',
    full_name: 'Omar',
    avatar_url: null,
    role: 'student',
    account_status: 'verified',
    student_id: '42510111',
    level_id: 'l1',
    academic_year: 2,
    department: 'Computer Science',
    semester: 1,
    created_at: '2026-01-01T00:00:00Z',
  })
  state.verifyOtpResult = { data: { user: { id: 'rec-1' }, session: {} }, error: null }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?token_hash=tok&type=recovery&next=/settings'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/settings')

  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?token_hash=tok&type=signup'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/home')

  // PKCE recovery flow (`amr: recovery`) works even if user has an existing azure identity
  const pkceRecoveryUser = makeAzureUser({ id: 'rec-1', email: '42510111.omar@acu.edu.eg', createdAt: '2026-01-01T00:00:00Z' })
  state.authUsersById.set('rec-1', pkceRecoveryUser)
  state.claimsResult = { data: { claims: { amr: [{ method: 'recovery', timestamp: 1700000000 }] } }, error: null }
  state.exchangeResult = { data: { user: pkceRecoveryUser, session: { user: pkceRecoveryUser } }, error: null }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=rec-code&next=/settings'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/settings')
})

test('Microsoft-only UI wiring removes email/password forms and preserves Microsoft button', () => {
  const loginSrc = fs.readFileSync(path.join(ROOT, 'app/(auth)/login/page.tsx'), 'utf8')
  const registerSrc = fs.readFileSync(path.join(ROOT, 'app/(auth)/register/page.tsx'), 'utf8')
  const msBtnSrc = fs.readFileSync(path.join(ROOT, 'components/auth/MicrosoftAuthButton.tsx'), 'utf8')

  assert.doesNotMatch(loginSrc, /signInWithPassword/)
  assert.doesNotMatch(loginSrc, /resetPasswordForEmail/)
  assert.match(loginSrc, /MicrosoftAuthButton/)
  assert.doesNotMatch(registerSrc, /signUp/)
  assert.match(registerSrc, /redirect\(/)
  assert.match(msBtnSrc, /provider:\s*'azure'/)
  assert.match(msBtnSrc, /scopes:\s*'email openid profile User\.Read'/)
  assert.match(msBtnSrc, /prompt:\s*'select_account'/)
  assert.match(msBtnSrc, /Continue with Microsoft/)
})

// ---------------------------------------------------------------------------
// 6. Middleware & Server Authorization Tests
// ---------------------------------------------------------------------------
test('Middleware enforces authentication, account_status, admin role, and prevents redirect loops', async () => {
  // Unauthenticated protected route -> /login
  resetState()
  let res = await middleware(new MockNextRequest('https://cslords.it/courses'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/login')

  // Unauthenticated /pending-verification -> /login
  res = await middleware(new MockNextRequest('https://cslords.it/pending-verification'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/login')

  // Unverified user -> redirected to /pending-verification, no loop on /pending-verification
  resetState()
  state.currentAuthUser = { id: 'unv-1' }
  state.profilesById.set('unv-1', { id: 'unv-1', role: 'student', account_status: 'unverified' })
  res = await middleware(new MockNextRequest('https://cslords.it/home'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/pending-verification')
  res = await middleware(new MockNextRequest('https://cslords.it/admin/users'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/pending-verification')
  res = await middleware(new MockNextRequest('https://cslords.it/pending-verification'))
  assert.equal(res.status, 200)

  // Suspended user -> signed out & redirected to /suspended, no loop on /suspended
  resetState()
  state.currentAuthUser = { id: 'susp-2' }
  state.profilesById.set('susp-2', { id: 'susp-2', role: 'admin', account_status: 'suspended' })
  res = await middleware(new MockNextRequest('https://cslords.it/admin/users'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/suspended')
  assert.equal(state.signOutCalls.length, 1)
  res = await middleware(new MockNextRequest('https://cslords.it/suspended'))
  assert.equal(res.status, 200)

  // Verified student blocked from /admin, allowed on /home
  resetState()
  state.currentAuthUser = { id: 'stu-2' }
  state.profilesById.set('stu-2', { id: 'stu-2', role: 'student', account_status: 'verified' })
  res = await middleware(new MockNextRequest('https://cslords.it/admin'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/home')
  res = await middleware(new MockNextRequest('https://cslords.it/login'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/home')
  res = await middleware(new MockNextRequest('https://cslords.it/home'))
  assert.equal(res.status, 200)

  // Verified admin allowed on /admin
  resetState()
  state.currentAuthUser = { id: 'adm-2' }
  state.profilesById.set('adm-2', { id: 'adm-2', role: 'admin', account_status: 'verified' })
  res = await middleware(new MockNextRequest('https://cslords.it/admin/users'))
  assert.equal(res.status, 200)
})

test('requireAdmin, requireVerifiedUser, and admin actions enforce verified status and prevent self-elevation', async () => {
  // Suspended admin rejected by requireAdmin & requireVerifiedUser
  resetState()
  state.currentAuthUser = { id: 'adm-susp' }
  state.profilesById.set('adm-susp', { id: 'adm-susp', email: 'a@acu.edu.eg', role: 'admin', account_status: 'suspended' })
  await assert.rejects(() => requireVerifiedUser(), /suspended/i)
  await assert.rejects(() => requireAdmin(), /suspended/i)

  // Verified admin can verify pending staff, cannot change own role/status
  resetState()
  state.currentAuthUser = { id: 'adm-real' }
  state.profilesById.set('adm-real', { id: 'adm-real', email: 'admin@acu.edu.eg', role: 'admin', account_status: 'verified' })
  state.profilesById.set('pending-doc', { id: 'pending-doc', email: 'doc@acu.edu.eg', role: 'student', account_status: 'unverified' })

  const selfRoleRes = await updateUserRoleAction('adm-real', 'student')
  assert.equal(selfRoleRes.success, false)

  const selfStatusRes = await updateUserAccountStatusAction('adm-real', 'suspended')
  assert.equal(selfStatusRes.success, false)

  const approveStatus = await updateUserAccountStatusAction('pending-doc', 'verified')
  assert.equal(approveStatus.success, true)
  const promoteDoc = await updateUserRoleAction('pending-doc', 'teacher')
  assert.equal(promoteDoc.success, true)
  assert.equal(state.profilesById.get('pending-doc').account_status, 'verified')
  assert.equal(state.profilesById.get('pending-doc').role, 'teacher')
})

test('Users cannot edit full_name or avatar_url through UI or profile server action', async () => {
  // Unauthenticated / unverified / suspended sessions are rejected
  resetState()
  let res = await updateOwnProfileAction({ bio: 'Hello' })
  assert.equal(res.success, false)

  state.currentAuthUser = { id: 'prof-unv' }
  state.profilesById.set('prof-unv', {
    id: 'prof-unv',
    email: 'staff@acu.edu.eg',
    full_name: 'Dr. Authenticated',
    role: 'student',
    account_status: 'unverified',
    bio: null,
    avatar_url: null,
  })
  res = await updateOwnProfileAction({ bio: 'Hello' })
  assert.equal(res.success, false)

  // Verified user can update bio only; injected full_name, avatar_url, and role are ignored
  resetState()
  state.currentAuthUser = { id: 'stu-profile-1' }
  state.profilesById.set('stu-profile-1', {
    id: 'stu-profile-1',
    email: '42510777.student@acu.edu.eg',
    full_name: 'Abdullah Hussein Ali',
    role: 'student',
    account_status: 'verified',
    bio: 'Old bio',
    avatar_url: 'data:image/jpeg;base64,originalmsphoto',
  })

  const tamperedPayload = {
    bio: 'Updated bio text',
    avatarUrl: '',
    avatar_url: null,
    full_name: 'Spoofed Name',
    role: 'admin',
  }
  res = await updateOwnProfileAction(tamperedPayload)
  assert.equal(res.success, true)
  assert.equal(state.profilesById.get('stu-profile-1').bio, 'Updated bio text')
  assert.equal(
    state.profilesById.get('stu-profile-1').avatar_url,
    'data:image/jpeg;base64,originalmsphoto'
  )
  assert.equal(state.profilesById.get('stu-profile-1').full_name, 'Abdullah Hussein Ali')
  assert.equal(state.profilesById.get('stu-profile-1').role, 'student')

  // Overly long bio (> 500 chars) is rejected
  const tooLongBioRes = await updateOwnProfileAction({ bio: 'a'.repeat(501) })
  assert.equal(tooLongBioRes.success, false)

  // Verify UI page locks both full_name and avatar_url read-only and never calls direct client update
  const profilePageSrc = fs.readFileSync(path.join(ROOT, 'app/(app)/profile/page.tsx'), 'utf8')
  assert.match(profilePageSrc, /updateOwnProfileAction/)
  assert.doesNotMatch(profilePageSrc, /\.from\(\s*['"]profiles['"]\s*\)\s*\.update\s*\(/)
  assert.doesNotMatch(profilePageSrc, /setFullName/)
  assert.doesNotMatch(profilePageSrc, /setAvatarUrl/)
  assert.match(profilePageSrc, /Full Name/)
  assert.match(profilePageSrc, /Profile Photo/)
  assert.doesNotMatch(profilePageSrc, /\(Read-only\)/)

  // Verify DB migration locks both full_name and avatar_url for authenticated/anon roles cleanly
  const lockMigrationSql = fs.readFileSync(path.join(ROOT, 'migration_lock_profile_name.sql'), 'utf8')
  assert.match(lockMigrationSql, /NEW\.full_name IS DISTINCT FROM OLD\.full_name/i)
  assert.match(lockMigrationSql, /NEW\.avatar_url IS DISTINCT FROM OLD\.avatar_url/i)
  assert.match(lockMigrationSql, /BEFORE UPDATE ON public\.profiles/i)
  assert.doesNotMatch(lockMigrationSql, /pg_catalog\.current_user/i)
  assert.match(lockMigrationSql, /\bIF\s+current_user\s+IN\s*\(/i)
})

test('Encrypted Graph token cookie & /api/profile/microsoft-sync update and clear photos safely', async () => {
  resetState()
  const now = 1_700_000_000_000
  const sealed = sealGraphToken('secret-ms-token', 'user-a', now)
  assert.ok(sealed)
  assert.equal(unsealGraphToken(sealed, 'user-a', now + 1000), 'secret-ms-token')
  // Rejects wrong user, expired timestamp, or tampered ciphertext
  assert.equal(unsealGraphToken(sealed, 'user-b', now + 1000), null)
  assert.equal(unsealGraphToken(sealed, 'user-a', now + 3_700_000), null)
  assert.equal(unsealGraphToken(`${sealed}tamper`, 'user-a', now + 1000), null)

  // Unauthenticated sync request -> 401
  let res = await microsoftSyncPOST()
  assert.equal(res.status, 401)

  // Authenticated request with valid sealed Graph cookie updates changed photo via fallback /me/photo/$value
  const pngBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x11, 0x22,
  ])
  state.currentAuthUser = { id: 'live-user-1' }
  state.profilesById.set('live-user-1', {
    id: 'live-user-1',
    email: '42510555.omar@acu.edu.eg',
    full_name: 'Omar Old',
    avatar_url: 'https://old-storage.example/stale.jpg',
    role: 'student',
    account_status: 'verified',
    student_id: '42510555',
    level_id: 'l1',
    academic_year: 2,
    department: 'Computer Science',
    semester: 1,
    created_at: '2026-01-01T00:00:00Z',
  })
  state.cookies.set(
    MS_GRAPH_TOKEN_COOKIE_NAME,
    sealGraphToken('live-graph-token', 'live-user-1')
  )
  state.graphMeResponse = () =>
    new Response(JSON.stringify({ displayName: 'Omar Updated' }), { status: 200 })
  state.graphPhotoResponse = (target) => {
    if (target.endsWith('/me/photo/$value')) {
      return new Response(pngBytes, { status: 200, headers: { 'content-type': 'image/png' } })
    }
    return new Response(null, { status: 404 })
  }

  res = await microsoftSyncPOST()
  assert.equal(res.status, 200)
  let body = await res.json()
  assert.equal(body.synced, true)
  assert.equal(body.updated, true)
  assert.equal(body.fullName, 'Omar Updated')
  assert.equal(
    body.avatarUrl,
    `data:image/png;base64,${Buffer.from(pngBytes).toString('base64')}`
  )
  assert.equal(state.storageUploads.length, 0)
  assert.equal(state.profilesById.get('live-user-1').avatar_url, body.avatarUrl)

  // When Graph token expires (401), route reports token_expired and clears cookie without losing photo
  state.graphMeResponse = () => new Response(null, { status: 401 })
  state.graphPhotoResponse = () => new Response(null, { status: 401 })
  res = await microsoftSyncPOST()
  assert.equal(res.status, 200)
  body = await res.json()
  assert.equal(body.synced, false)
  assert.equal(body.reason, 'token_expired')
  assert.equal(res.cookies.get(MS_GRAPH_TOKEN_COOKIE_NAME)?.maxAge, 0)

  // DELETE clears cookie cleanly
  const delRes = await microsoftSyncDELETE()
  assert.equal(delRes.status, 200)
  assert.equal(delRes.cookies.get(MS_GRAPH_TOKEN_COOKIE_NAME)?.maxAge, 0)

  // Teams/Entra /beta photo fallback succeeds when v1.0 Exchange returns ErrorNonExistentMailbox (404)
  resetState()
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
  state.currentAuthUser = { id: 'teams-user-1' }
  state.profilesById.set('teams-user-1', {
    id: 'teams-user-1',
    email: '42510888.teams@acu.edu.eg',
    full_name: 'Old Name',
    avatar_url: null,
    role: 'student',
    account_status: 'verified',
    student_id: '42510888',
    level_id: 'l1',
    academic_year: 1,
    department: 'Computer Science',
    semester: 1,
    created_at: '2026-01-01T00:00:00Z',
  })
  state.cookies.set(
    MS_GRAPH_TOKEN_COOKIE_NAME,
    sealGraphToken('teams-graph-token', 'teams-user-1')
  )
  state.graphMeResponse = () =>
    new Response(
      JSON.stringify({ displayName: '', givenName: 'Sara', surname: 'Mohamed' }),
      { status: 200 }
    )
  state.graphPhotoResponse = (target) => {
    if (target.startsWith('https://graph.microsoft.com/v1.0/')) {
      return new Response(JSON.stringify({ error: { code: 'ErrorNonExistentMailbox' } }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (target === 'https://graph.microsoft.com/beta/me/photos/96x96/$value') {
      return new Response(jpegBytes, { status: 200, headers: { 'content-type': 'image/jpeg' } })
    }
    return new Response(null, { status: 404 })
  }

  res = await microsoftSyncPOST()
  assert.equal(res.status, 200)
  body = await res.json()
  assert.equal(body.synced, true)
  assert.equal(body.updated, true)
  assert.equal(body.fullName, 'Sara Mohamed')
  assert.equal(
    body.avatarUrl,
    `data:image/jpeg;base64,${Buffer.from(jpegBytes).toString('base64')}`
  )

  // Outlook (v1.0) fallback succeeds when Teams/Entra (beta) returns 404
  state.graphPhotoResponse = (target) => {
    if (target.startsWith('https://graph.microsoft.com/beta/')) {
      return new Response(JSON.stringify({ error: { code: 'ImageNotFound' } }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (target === 'https://graph.microsoft.com/v1.0/me/photos/96x96/$value') {
      return new Response(jpegBytes, { status: 200, headers: { 'content-type': 'image/jpeg' } })
    }
    return new Response(null, { status: 404 })
  }
  res = await microsoftSyncPOST()
  assert.equal(res.status, 200)
  body = await res.json()
  assert.equal(body.synced, true)
  assert.equal(body.avatarUrl, `data:image/jpeg;base64,${Buffer.from(jpegBytes).toString('base64')}`)

  // Authoritative 404 across BOTH beta and v1.0 removes stale avatar_url cleanly
  state.graphPhotoResponse = () =>
    new Response(JSON.stringify({ error: { code: 'ImageNotFound' } }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    })
  res = await microsoftSyncPOST()
  assert.equal(res.status, 200)
  body = await res.json()
  assert.equal(body.synced, true)
  assert.equal(body.updated, true)
  assert.equal(body.avatarUrl, null)
  assert.equal(state.profilesById.get('teams-user-1').avatar_url, null)
})

// ---------------------------------------------------------------------------
// 10. New Registration Welcome Email Tests (Hostinger SMTP via Nodemailer)
// ---------------------------------------------------------------------------
const { buildWelcomeRegistrationEmailContent, sendWelcomeRegistrationEmail } = await import(
  '@/lib/email/welcome'
)

test('Welcome registration email sends once on new Microsoft registration via Hostinger SMTP and skips returning logins', async () => {
  // 1. Content builder escapes HTML & distinguishes verified vs pending verification
  const xssContent = buildWelcomeRegistrationEmailContent({
    toEmail: '42510111.ali@acu.edu.eg',
    fullName: 'Ali <script>alert(1)</script>',
    accountStatus: 'verified',
    studentId: '42510111',
    academicYear: 2,
    department: 'Computer Science',
    semester: 1,
    siteUrl: 'https://cslords.it',
  })
  assert.match(xssContent.subject, /Registered Successfully/)
  assert.doesNotMatch(xssContent.html, /<script>/)
  assert.match(xssContent.html, /&lt;script&gt;/)
  assert.match(xssContent.html, /Second Year/)
  assert.match(xssContent.html, /https:\/\/cslords\.it\/home/)

  // 2. Callback sends welcome email for brand-new verified student via default Hostinger SMTP (port 465 SSL)
  resetState()
  process.env.SMTP_USER = 'noreply@cslords.it'
  process.env.SMTP_PASS = 'mock-smtp-pass'
  state.academicRules.set('42510', {
    id: 'r1',
    prefix: '42510',
    level_id: 'l1',
    academic_year: 2,
    semester: 1,
    department: 'Computer Science',
    is_enabled: true,
  })
  const createdMs = Date.now()
  const newStudent = makeAzureUser({
    id: 'welcome-stu-1',
    email: '42510999.nadia@acu.edu.eg',
    createdAt: new Date(createdMs).toISOString(),
  })
  newStudent.last_sign_in_at = new Date(createdMs + 300).toISOString()
  newStudent.identities[0].identity_data.full_name = 'Nadia Hassan'
  state.authUsersById.set('welcome-stu-1', newStudent)
  state.exchangeResult = { data: { user: newStudent, session: { user: newStudent } }, error: null }
  let res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/home')
  assert.equal(state.smtpCalls.length, 1)
  assert.equal(state.smtpCalls[0].transportOptions.host, 'smtp.hostinger.com')
  assert.equal(state.smtpCalls[0].transportOptions.port, 465)
  assert.equal(state.smtpCalls[0].transportOptions.secure, true)
  assert.equal(state.smtpCalls[0].transportOptions.auth.user, 'noreply@cslords.it')
  assert.equal(state.smtpCalls[0].mailOptions.to, '42510999.nadia@acu.edu.eg')
  assert.equal(state.smtpCalls[0].mailOptions.from, '"Cs Lords" <noreply@cslords.it>')
  assert.match(state.smtpCalls[0].mailOptions.subject, /Welcome to CS Lords/)

  // Rapid second sign-in (> 10s after created_at, even within 60s) must NOT duplicate welcome email
  newStudent.last_sign_in_at = new Date(createdMs + 25_000).toISOString()
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/home')
  assert.equal(state.smtpCalls.length, 1)

  // 3. Callback sends pending-verification confirmation for brand-new unclassified ACU user (with display-name-only SMTP_FROM & STARTTLS 587)
  resetState()
  process.env.SMTP_HOST = 'smtp.hostinger.com'
  process.env.SMTP_PORT = '587'
  process.env.SMTP_USER = 'noreply@cslords.it'
  process.env.SMTP_PASS = 'mock-smtp-pass'
  process.env.SMTP_FROM = 'Cs Lords Mail'
  const newStaff = makeAzureUser({
    id: 'welcome-staff-1',
    email: 'dr.mona@acu.edu.eg',
  })
  state.authUsersById.set('welcome-staff-1', newStaff)
  state.exchangeResult = { data: { user: newStaff, session: { user: newStaff } }, error: null }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/pending-verification')
  assert.equal(state.smtpCalls.length, 1)
  assert.equal(state.smtpCalls[0].transportOptions.port, 587)
  assert.equal(state.smtpCalls[0].transportOptions.secure, false)
  assert.equal(state.smtpCalls[0].mailOptions.from, '"Cs Lords Mail" <noreply@cslords.it>')
  assert.match(state.smtpCalls[0].mailOptions.subject, /Pending Verification/)
  assert.match(state.smtpCalls[0].mailOptions.html, /\/pending-verification/)

  // 4. Returning pre-existing user does NOT receive another registration welcome email
  resetState()
  process.env.SMTP_USER = 'noreply@cslords.it'
  process.env.SMTP_PASS = 'mock-smtp-pass'
  state.profilesById.set('returning-stu', {
    id: 'returning-stu',
    email: '42510777.kariem@acu.edu.eg',
    full_name: 'Kariem',
    avatar_url: null,
    role: 'student',
    account_status: 'verified',
    student_id: '42510777',
    level_id: 'l1',
    academic_year: 2,
    department: 'Computer Science',
    semester: 1,
    created_at: '2026-01-01T00:00:00Z',
  })
  const returningUser = makeAzureUser({
    id: 'returning-stu',
    email: '42510777.kariem@acu.edu.eg',
    createdAt: '2026-01-01T00:00:00Z',
  })
  state.authUsersById.set('returning-stu', returningUser)
  state.exchangeResult = {
    data: { user: returningUser, session: { user: returningUser } },
    error: null,
  }
  res = await callbackGET(new MockNextRequest('https://cslords.it/auth/callback?code=ok'))
  assert.equal(res.headers.get('location'), 'https://cslords.it/home')
  assert.equal(state.smtpCalls.length, 0)

  // 5. Fallback from noreply@cslords.it to authenticated SMTP_USER on Hostinger 553 Sender rejected
  resetState()
  process.env.SMTP_USER = 'support@cslords.it'
  process.env.SMTP_PASS = 'mock-smtp-pass'
  process.env.SMTP_FROM = 'Cs Lords <noreply@cslords.it>'
  state.smtpError = (mailOptions) =>
    String(mailOptions.from).includes('noreply@cslords.it')
      ? '553 5.7.1 <noreply@cslords.it>: Sender address rejected: not owned by user support@cslords.it'
      : null
  const fallbackRes = await sendWelcomeRegistrationEmail({
    userId: 'fallback-553-user',
    toEmail: '42510666.tarek@acu.edu.eg',
    fullName: 'Tarek',
    accountStatus: 'verified',
  })
  assert.equal(fallbackRes.sent, true)
  assert.equal(state.smtpCalls.length, 1)
  assert.equal(state.smtpCalls[0].mailOptions.from, '"Cs Lords" <support@cslords.it>')

  // 6. SMTP error or missing credentials never block login / throw
  resetState()
  process.env.SMTP_USER = 'noreply@cslords.it'
  process.env.SMTP_PASS = 'mock-smtp-pass'
  state.smtpError = '535 Authentication failed'
  const failRes = await sendWelcomeRegistrationEmail({
    userId: 'fail-user',
    toEmail: 'fail@acu.edu.eg',
    fullName: 'Fail Safe',
    accountStatus: 'verified',
  })
  assert.equal(failRes.sent, false)
  assert.equal(failRes.reason, 'smtp_error')

  resetState()
  const missingCfgRes = await sendWelcomeRegistrationEmail({
    userId: 'no-cfg',
    toEmail: 'nocfg@acu.edu.eg',
    accountStatus: 'verified',
  })
  assert.equal(missingCfgRes.sent, false)
  assert.equal(missingCfgRes.reason, 'missing_smtp_config')
})
