import { redirect } from 'next/navigation'

export default function SemestersPageRedirect() {
  redirect('/admin/courses?tab=semesters')
}
