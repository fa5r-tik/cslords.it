import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

function redirectPreservingCookies(targetUrl: URL, sourceResponse: NextResponse): NextResponse {
  const redirectResponse = NextResponse.redirect(targetUrl)
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie)
  })
  for (const headerName of ['cache-control', 'expires', 'pragma']) {
    const headerVal = sourceResponse.headers.get(headerName)
    if (headerVal) {
      redirectResponse.headers.set(headerName, headerVal)
    }
  }
  return redirectResponse
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  let user = null
  try {
    const { data } = await supabase.auth.getUser()
    user = data?.user || null
  } catch {
    user = null
  }

  const url = request.nextUrl.clone()
  const pathname = url.pathname

  const isCallbackRoute = pathname.startsWith('/auth/callback')
  const isSuspendedRoute = pathname.startsWith('/suspended')
  const isPendingRoute = pathname.startsWith('/pending-verification')
  const isPublicAuthPage =
    pathname.startsWith('/login') ||
    pathname.startsWith('/register') ||
    pathname.startsWith('/confirm')

  // Always let the OAuth/OTP callback handler process requests unobstructed
  if (isCallbackRoute) {
    return supabaseResponse
  }

  // Unauthenticated requests
  if (!user) {
    if (isPublicAuthPage || isSuspendedRoute || pathname === '/') {
      return supabaseResponse
    }

    const nextTarget =
      pathname === '/chat' && request.nextUrl.search
        ? `${pathname}${request.nextUrl.search}`
        : null
    url.pathname = '/login'
    url.search = ''
    if (nextTarget) {
      url.searchParams.set('next', nextTarget)
    }
    return redirectPreservingCookies(url, supabaseResponse)
  }

  // Authenticated requests: inspect authoritative profile role & account status
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, account_status')
    .eq('id', user.id)
    .maybeSingle()

  // 1. Suspended accounts must never access application routes
  if (profile?.account_status === 'suspended') {
    await supabase.auth.signOut({ scope: 'local' })
    if (isSuspendedRoute) {
      return supabaseResponse
    }
    url.pathname = '/suspended'
    url.search = ''
    return redirectPreservingCookies(url, supabaseResponse)
  }

  // 2. Unverified / pending-classification / missing-profile accounts are restricted
  if (!profile || profile.account_status !== 'verified') {
    if (isPendingRoute || isSuspendedRoute) {
      return supabaseResponse
    }
    url.pathname = '/pending-verification'
    url.search = ''
    return redirectPreservingCookies(url, supabaseResponse)
  }

  // 3. Verified users visiting auth/gate routes should go to /home
  if (isPublicAuthPage || isPendingRoute) {
    url.pathname = '/home'
    url.search = ''
    return redirectPreservingCookies(url, supabaseResponse)
  }

  // 4. Admin route server-side authorization
  if (pathname.startsWith('/admin') && profile.role !== 'admin') {
    url.pathname = '/home'
    url.search = ''
    return redirectPreservingCookies(url, supabaseResponse)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
