import React from 'react'
import { FloatingNotice } from '@/components/auth/FloatingNotice'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div suppressHydrationWarning className="min-h-[100dvh] flex flex-col items-center justify-center p-4 bg-black/40 backdrop-blur-sm relative">
      <div suppressHydrationWarning className="w-full max-w-md relative z-10">
        <FloatingNotice />
        {children}
      </div>
    </div>
  )
}
