'use server'

import { createClient } from '@/lib/supabase/server'
import { requireVerifiedUser } from '@/lib/auth/requireVerifiedUser'
import {
  inferMaterialFileType,
  isMissingMaterialsSchemaError,
  parseMaterialLink,
  slugifyMaterialLabel,
} from '@/lib/courses/links'

async function requireCourseContentManager(courseId: string) {
  const session = await requireVerifiedUser()
  const supabase = await createClient()

  if (session.role === 'admin') {
    return { supabase, session }
  }

  if (session.role !== 'teacher') {
    throw new Error('Forbidden: Only administrators or assigned instructors can manage course materials.')
  }

  const { data: course, error } = await supabase
    .from('courses')
    .select('id, teacher_id, doctor_id')
    .eq('id', courseId)
    .single()

  if (error || !course) {
    throw new Error('Course not found.')
  }

  if (course.teacher_id !== session.userId && course.doctor_id !== session.userId) {
    throw new Error('Forbidden: You can only manage materials for courses assigned to you.')
  }

  return { supabase, session }
}

export async function seedDefaultCourseFoldersAction(
  courseId: string,
  options?: { has_tutorial?: boolean; has_lab?: boolean }
) {
  const { supabase } = await requireCourseContentManager(courseId)

  const candidates: Array<{ slug: string; name: string; order_index: number }> = [
    { slug: 'lecture', name: 'Lecture', order_index: 0 },
  ]
  if (options?.has_tutorial) {
    candidates.push({ slug: 'tutorial', name: 'Tutorial', order_index: 1 })
  }
  if (options?.has_lab) {
    candidates.push({ slug: 'lab', name: 'Lab', order_index: 2 })
  }

  const { error } = await supabase
    .from('course_folders')
    .upsert(
      candidates.map((c) => ({ ...c, course_id: courseId })),
      { onConflict: 'course_id,slug', ignoreDuplicates: true }
    )

  if (error) {
    if (isMissingMaterialsSchemaError(error)) {
      return { success: false, schemaPending: true }
    }
    throw new Error(error.message)
  }

  return { success: true, schemaPending: false }
}

export async function createCourseFolderAction(payload: {
  course_id: string
  name: string
  name_ar?: string | null
}) {
  const cleanName = payload.name.trim()
  if (!cleanName) throw new Error('Folder name is required.')

  const { supabase } = await requireCourseContentManager(payload.course_id)

  const { data: existingFolders, error: listError } = await supabase
    .from('course_folders')
    .select('id, slug, order_index')
    .eq('course_id', payload.course_id)
    .order('order_index', { ascending: true })

  if (listError) throw new Error(listError.message)

  const baseSlug = slugifyMaterialLabel(cleanName) || 'folder'
  const existingSlugs = new Set((existingFolders || []).map((f) => f.slug))
  let uniqueSlug = baseSlug
  let suffix = 2
  while (existingSlugs.has(uniqueSlug)) {
    uniqueSlug = `${baseSlug}-${suffix}`
    suffix++
  }

  const maxOrder = (existingFolders || []).reduce(
    (max, item) => Math.max(max, item.order_index),
    -1
  )

  const { data, error } = await supabase
    .from('course_folders')
    .insert({
      course_id: payload.course_id,
      name: cleanName,
      name_ar: payload.name_ar?.trim() || null,
      slug: uniqueSlug,
      order_index: maxOrder + 1,
    })
    .select('*')
    .single()

  if (error) throw new Error(error.message)
  return { success: true, folder: data }
}

export async function renameCourseFolderAction(
  courseId: string,
  folderId: string,
  name: string,
  nameAr?: string | null
) {
  const cleanName = name.trim()
  if (!cleanName) throw new Error('Folder name is required.')

  const { supabase } = await requireCourseContentManager(courseId)
  const { error } = await supabase
    .from('course_folders')
    .update({
      name: cleanName,
      name_ar: nameAr !== undefined ? nameAr?.trim() || null : undefined,
    })
    .eq('id', folderId)
    .eq('course_id', courseId)

  if (error) throw new Error(error.message)
  return { success: true }
}

export async function reorderCourseFoldersAction(
  courseId: string,
  folderAId: string,
  folderAOrderIndex: number,
  folderBId: string,
  folderBOrderIndex: number
) {
  const { supabase } = await requireCourseContentManager(courseId)
  const [res1, res2] = await Promise.all([
    supabase
      .from('course_folders')
      .update({ order_index: folderAOrderIndex })
      .eq('id', folderAId)
      .eq('course_id', courseId),
    supabase
      .from('course_folders')
      .update({ order_index: folderBOrderIndex })
      .eq('id', folderBId)
      .eq('course_id', courseId),
  ])

  if (res1.error) throw new Error(res1.error.message)
  if (res2.error) throw new Error(res2.error.message)
  return { success: true }
}

export async function deleteCourseFolderAction(courseId: string, folderId: string) {
  const { supabase } = await requireCourseContentManager(courseId)
  const { error } = await supabase
    .from('course_folders')
    .delete()
    .eq('id', folderId)
    .eq('course_id', courseId)

  if (error) throw new Error(error.message)
  return { success: true }
}

export async function addCourseFilesSingleAction(payload: {
  course_id: string
  folder_id: string
  rows: Array<{ name: string; link: string; description?: string }>
}) {
  const { supabase } = await requireCourseContentManager(payload.course_id)

  const { data: existingFiles, error: listError } = await supabase
    .from('course_files')
    .select('order_index')
    .eq('folder_id', payload.folder_id)
    .eq('course_id', payload.course_id)
    .order('order_index', { ascending: false })
    .limit(1)

  if (listError) throw new Error(listError.message)

  let nextOrder = (existingFiles?.[0]?.order_index ?? -1) + 1
  const toInsert: Array<{
    folder_id: string
    course_id: string
    name: string
    url: string
    download_url: string | null
    file_type: string
    description: string | null
    order_index: number
  }> = []
  const rejected: string[] = []

  for (const row of payload.rows) {
    const cleanName = row.name.trim()
    const cleanLink = row.link.trim()
    if (!cleanName && !cleanLink) continue

    const parsed = parseMaterialLink(cleanLink)
    if (!cleanName || !parsed) {
      rejected.push(`${cleanName || '(no name)'} | ${cleanLink}`)
      continue
    }

    toInsert.push({
      folder_id: payload.folder_id,
      course_id: payload.course_id,
      name: cleanName,
      url: parsed.url,
      download_url: parsed.download ?? null,
      file_type: inferMaterialFileType(cleanName),
      description: row.description?.trim() || null,
      order_index: nextOrder++,
    })
  }

  if (toInsert.length > 0) {
    const { error: insertError } = await supabase.from('course_files').insert(toInsert)
    if (insertError) throw new Error(insertError.message)
  }

  return {
    added: toInsert.map((item) => item.name),
    rejected,
  }
}

export async function addCourseFilesBulkAction(payload: {
  course_id: string
  folder_id: string
  lines: string
}) {
  const rawLines = payload.lines
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  const rows = rawLines.map((line) => {
    const pipeIndex = line.indexOf('|')
    if (pipeIndex === -1) {
      return { name: line, link: '' }
    }
    return {
      name: line.slice(0, pipeIndex).trim(),
      link: line.slice(pipeIndex + 1).trim(),
    }
  })

  return addCourseFilesSingleAction({
    course_id: payload.course_id,
    folder_id: payload.folder_id,
    rows,
  })
}

export async function renameCourseFileAction(
  courseId: string,
  fileId: string,
  name: string,
  description?: string | null
) {
  const cleanName = name.trim()
  if (!cleanName) throw new Error('File name is required.')

  const { supabase } = await requireCourseContentManager(courseId)
  const { error } = await supabase
    .from('course_files')
    .update({
      name: cleanName,
      file_type: inferMaterialFileType(cleanName),
      description: description !== undefined ? description?.trim() || null : undefined,
    })
    .eq('id', fileId)
    .eq('course_id', courseId)

  if (error) throw new Error(error.message)
  return { success: true }
}

export async function reorderCourseFilesAction(
  courseId: string,
  fileAId: string,
  fileAOrderIndex: number,
  fileBId: string,
  fileBOrderIndex: number
) {
  const { supabase } = await requireCourseContentManager(courseId)
  const [res1, res2] = await Promise.all([
    supabase
      .from('course_files')
      .update({ order_index: fileAOrderIndex })
      .eq('id', fileAId)
      .eq('course_id', courseId),
    supabase
      .from('course_files')
      .update({ order_index: fileBOrderIndex })
      .eq('id', fileBId)
      .eq('course_id', courseId),
  ])

  if (res1.error) throw new Error(res1.error.message)
  if (res2.error) throw new Error(res2.error.message)
  return { success: true }
}

export async function deleteCourseFileAction(courseId: string, fileId: string) {
  const { supabase } = await requireCourseContentManager(courseId)
  const { error } = await supabase
    .from('course_files')
    .delete()
    .eq('id', fileId)
    .eq('course_id', courseId)

  if (error) throw new Error(error.message)
  return { success: true }
}

export async function updateCourseBannerAction(courseId: string, imageUrl: string) {
  const trimmed = imageUrl.trim()
  if (trimmed) {
    const parsed = parseMaterialLink(trimmed)
    if (!parsed) {
      throw new Error('Banner URL must start with http:// or https://')
    }
  }

  const { supabase } = await requireCourseContentManager(courseId)
  const value = trimmed || null
  const { error } = await supabase
    .from('courses')
    .update({
      image_url: value,
      thumbnail_url: value,
    })
    .eq('id', courseId)

  if (error) throw new Error(error.message)
  return { success: true }
}

export async function assignMaterialsToWeekAction(payload: {
  course_id: string
  week_id: string
  component_type: 'lecture' | 'tutorial' | 'lab'
  file_ids: string[]
}) {
  const uniqueFileIds = [...new Set(payload.file_ids.map((id) => id.trim()).filter(Boolean))]
  if (uniqueFileIds.length === 0) {
    throw new Error('Select at least one material file.')
  }

  const { supabase } = await requireCourseContentManager(payload.course_id)

  const [{ data: weekRow, error: weekErr }, { data: validFiles, error: filesErr }] =
    await Promise.all([
      supabase
        .from('course_weeks')
        .select('id')
        .eq('id', payload.week_id)
        .eq('course_id', payload.course_id)
        .maybeSingle(),
      supabase
        .from('course_files')
        .select('id')
        .eq('course_id', payload.course_id)
        .in('id', uniqueFileIds),
    ])

  if (weekErr) throw new Error(weekErr.message)
  if (!weekRow) throw new Error('Target week not found in this course.')
  if (filesErr) {
    if (isMissingMaterialsSchemaError(filesErr)) {
      return { success: false, schemaPending: true, assigned: 0 }
    }
    throw new Error(filesErr.message)
  }

  const allowedIds = (validFiles ?? []).map((f) => f.id)
  if (allowedIds.length === 0) {
    throw new Error('No matching course material files found.')
  }

  const { data: existingLinks, error: existingErr } = await supabase
    .from('course_week_files')
    .select('order_index')
    .eq('week_id', payload.week_id)
    .order('order_index', { ascending: false })
    .limit(1)

  if (existingErr) {
    if (isMissingMaterialsSchemaError(existingErr)) {
      return { success: false, schemaPending: true, assigned: 0 }
    }
    throw new Error(existingErr.message)
  }

  const baseOrder = existingLinks?.[0] ? existingLinks[0].order_index + 1 : 0
  const rows = allowedIds.map((fileId, idx) => ({
    course_id: payload.course_id,
    week_id: payload.week_id,
    file_id: fileId,
    component_type: payload.component_type,
    order_index: baseOrder + idx,
  }))

  const { error: upsertErr } = await supabase
    .from('course_week_files')
    .upsert(rows, { onConflict: 'week_id,file_id' })

  if (upsertErr) {
    if (isMissingMaterialsSchemaError(upsertErr)) {
      return { success: false, schemaPending: true, assigned: 0 }
    }
    throw new Error(upsertErr.message)
  }

  return { success: true, schemaPending: false, assigned: rows.length }
}

export async function removeWeekMaterialAction(courseId: string, linkId: string) {
  const { supabase } = await requireCourseContentManager(courseId)
  const { error } = await supabase
    .from('course_week_files')
    .delete()
    .eq('id', linkId)
    .eq('course_id', courseId)

  if (error) {
    if (isMissingMaterialsSchemaError(error)) {
      return { success: false, schemaPending: true }
    }
    throw new Error(error.message)
  }

  return { success: true, schemaPending: false }
}

export async function setFileWeeksAction(payload: {
  course_id: string
  file_id: string
  week_ids: string[]
  component_type: 'lecture' | 'tutorial' | 'lab'
}) {
  const uniqueWeekIds = [...new Set(payload.week_ids.map((id) => id.trim()).filter(Boolean))]
  const { supabase } = await requireCourseContentManager(payload.course_id)

  const { data: fileRow, error: fileErr } = await supabase
    .from('course_files')
    .select('id')
    .eq('id', payload.file_id)
    .eq('course_id', payload.course_id)
    .maybeSingle()

  if (fileErr) throw new Error(fileErr.message)
  if (!fileRow) throw new Error('Material file not found in this course.')

  const { data: currentLinks, error: linksErr } = await supabase
    .from('course_week_files')
    .select('id, week_id, component_type')
    .eq('course_id', payload.course_id)
    .eq('file_id', payload.file_id)

  if (linksErr) {
    if (isMissingMaterialsSchemaError(linksErr)) {
      return { success: false, schemaPending: true }
    }
    throw new Error(linksErr.message)
  }

  const existingByWeek = new Map((currentLinks ?? []).map((l) => [l.week_id, l]))
  const targetSet = new Set(uniqueWeekIds)

  const toDeleteIds = (currentLinks ?? [])
    .filter((l) => !targetSet.has(l.week_id))
    .map((l) => l.id)

  if (toDeleteIds.length > 0) {
    const { error: delErr } = await supabase
      .from('course_week_files')
      .delete()
      .in('id', toDeleteIds)
      .eq('course_id', payload.course_id)
    if (delErr) throw new Error(delErr.message)
  }

  const toUpsert = uniqueWeekIds
    .filter((wId) => {
      const prev = existingByWeek.get(wId)
      return !prev || prev.component_type !== payload.component_type
    })
    .map((wId, idx) => ({
      course_id: payload.course_id,
      week_id: wId,
      file_id: payload.file_id,
      component_type: payload.component_type,
      order_index: idx,
    }))

  if (toUpsert.length > 0) {
    const { error: upsertErr } = await supabase
      .from('course_week_files')
      .upsert(toUpsert, { onConflict: 'week_id,file_id' })
    if (upsertErr) throw new Error(upsertErr.message)
  }

  return { success: true, schemaPending: false }
}
