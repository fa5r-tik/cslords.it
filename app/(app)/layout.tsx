'use client'

import { useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Navbar } from '@/components/layout/Navbar'
import { Footer } from '@/components/layout/Footer'

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const supabase = createClient()

  useEffect(() => {
    const checkStatus = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const { data } = await supabase
          .from('profiles')
          .select('account_status')
          .eq('id', user.id)
          .maybeSingle()

        if (data?.account_status === 'suspended') {
          await supabase.auth.signOut({ scope: 'local' })
          router.push('/suspended')
        } else if (!data || data.account_status !== 'verified') {
          router.push('/pending-verification')
        }
      }
    }
    void checkStatus()
  }, [pathname, router, supabase])
  return (
    <div suppressHydrationWarning className="min-h-screen flex flex-col bg-transparent">
      <Navbar />
      <div suppressHydrationWarning className="flex-1 flex flex-col min-w-0">
        <main suppressHydrationWarning className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full transition-all">
          {children}
        </main>
      </div>
      <Footer />
    </div>
  )
}
