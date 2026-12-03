import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import { accessOf, canAccessPath, homeOf } from '@/lib/auth/access'

export async function middleware(request) {
  let supabaseResponse = NextResponse.next({ request })

  // Check if environment variables are available
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('Missing Supabase environment variables')
    // Let the page render: the dashboard layout shows a connection error
    return supabaseResponse
  }

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  let user = null
  try {
    const { data, error } = await supabase.auth.getUser()
    user = data?.user ?? null
    if (error && (error.name === 'AuthRetryableFetchError' || error.status === 0 || error.status >= 500)) {
      throw error
    }
  } catch (e) {
    // Supabase unreachable: don't block, the dashboard layout shows the error
    console.error('Supabase unreachable in middleware:', e?.message)
    return supabaseResponse
  }

  // A new redirect response must carry the cookies Supabase set on
  // supabaseResponse: when a refresh token is dead, auth-js clears the session
  // cookies there, and dropping them keeps the stale token in the browser, so
  // every visit retried it ("Invalid Refresh Token" in the runtime logs).
  const redirectTo = (url) => {
    const res = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach((cookie) => res.cookies.set(cookie))
    return res
  }

  // Protected routes - dashboard: the owner sees everything, fiscale users only their section.
  if (request.nextUrl.pathname.startsWith('/dashboard')) {
    if (!user) {
      // Remember the page, so login brings the user back to it (e.g. the Fiscale home-screen app).
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.search = ''
      url.searchParams.set('next', request.nextUrl.pathname)
      return redirectTo(url)
    }

    const access = accessOf(user.email)
    if (!access) {
      const url = request.nextUrl.clone()
      url.pathname = '/'
      return redirectTo(url)
    }
    if (!canAccessPath(access, request.nextUrl.pathname)) {
      const url = request.nextUrl.clone()
      url.pathname = homeOf(access)
      url.search = ''
      return redirectTo(url)
    }
  }

  // Redirect an authenticated user from login to their dashboard
  if (request.nextUrl.pathname === '/login' && user) {
    const access = accessOf(user.email)
    if (access) {
      const next = request.nextUrl.searchParams.get('next')
      const url = request.nextUrl.clone()
      url.pathname = next?.startsWith('/dashboard') && canAccessPath(access, next) ? next : homeOf(access)
      url.search = ''
      return redirectTo(url)
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/dashboard/:path*', '/login'],
}
