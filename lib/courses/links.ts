export type MaterialFileType = 'pdf' | 'docx' | 'pptx' | 'zip' | 'video' | 'other'

export const MATERIAL_FILE_ICONS: Record<MaterialFileType, string> = {
  pdf: '📕',
  docx: '📘',
  pptx: '📙',
  zip: '🗜️',
  video: '🎬',
  other: '📄',
}

/**
 * Normalizes Google Drive / Google Docs links into clean View and Direct Download URLs.
 */
export function parseDriveLink(raw: string): { url: string; download: string } | null {
  let parsed: URL
  try {
    parsed = new URL(raw.trim())
  } catch {
    return null
  }

  if (parsed.hostname !== 'drive.google.com' && parsed.hostname !== 'docs.google.com') {
    return null
  }

  const pathMatch = parsed.pathname.match(/\/d\/([\w-]+)/)
  const id = pathMatch?.[1] || parsed.searchParams.get('id')
  if (!id) return null

  return {
    url: `https://drive.google.com/file/d/${id}/view`,
    download: `https://drive.google.com/uc?export=download&id=${id}`,
  }
}

/**
 * Accepts safe external links (`http:` / `https:`) and upgrades Google Drive URLs
 * with view + direct download variants.
 */
export function parseMaterialLink(raw: string): { url: string; download?: string } | null {
  const drive = parseDriveLink(raw)
  if (drive) return drive

  let parsed: URL
  try {
    parsed = new URL(raw.trim())
  } catch {
    return null
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null
  }

  return { url: parsed.toString() }
}

/**
 * Validates that a redirect target uses only http or https protocol.
 */
export function isSafeExternalHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Infers resource file type from the filename extension.
 */
export function inferMaterialFileType(name: string): MaterialFileType {
  const ext = name.split('.').pop()?.toLowerCase().trim() || ''
  if (ext === 'pdf') return 'pdf'
  if (ext === 'doc' || ext === 'docx') return 'docx'
  if (ext === 'ppt' || ext === 'pptx') return 'pptx'
  if (ext === 'zip' || ext === 'rar' || ext === '7z') return 'zip'
  if (ext === 'mp4' || ext === 'mkv' || ext === 'mov' || ext === 'webm') return 'video'
  return 'other'
}

/**
 * Creates a clean URL/identifier slug supporting Latin and Arabic characters.
 */
export function slugifyMaterialLabel(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Normalizes Arabic & English text for forgiving search matching.
 */
export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim()
}

export function isMissingMaterialsSchemaError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    Boolean(error.message && /course_folders|course_files/i.test(error.message))
  )
}
