import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  inferMaterialFileType,
  isSafeExternalHttpUrl,
  normalizeSearchText,
  parseDriveLink,
  parseMaterialLink,
  slugifyMaterialLabel,
} from '../lib/courses/links.ts'

test('parseDriveLink converts Google Drive & Docs URLs to view and direct download links', () => {
  const drive = parseDriveLink('https://drive.google.com/file/d/1AbCdEfGhIjK_987/view?usp=sharing')
  assert.deepEqual(drive, {
    url: 'https://drive.google.com/file/d/1AbCdEfGhIjK_987/view',
    download: 'https://drive.google.com/uc?export=download&id=1AbCdEfGhIjK_987',
  })

  const driveByIdParam = parseDriveLink('https://drive.google.com/open?id=XYZ_12345')
  assert.deepEqual(driveByIdParam, {
    url: 'https://drive.google.com/file/d/XYZ_12345/view',
    download: 'https://drive.google.com/uc?export=download&id=XYZ_12345',
  })

  const docs = parseDriveLink('https://docs.google.com/presentation/d/9988SlideId/edit')
  assert.deepEqual(docs, {
    url: 'https://drive.google.com/file/d/9988SlideId/view',
    download: 'https://drive.google.com/uc?export=download&id=9988SlideId',
  })
})

test('parseMaterialLink & isSafeExternalHttpUrl allow safe HTTP(S) and reject unsafe schemes', () => {
  assert.deepEqual(parseMaterialLink('https://ocw.mit.edu/courses/6-006/notes.pdf'), {
    url: 'https://ocw.mit.edu/courses/6-006/notes.pdf',
  })

  assert.equal(parseMaterialLink('javascript:alert(1)'), null)
  assert.equal(parseMaterialLink('data:text/html,<h1>x</h1>'), null)
  assert.equal(parseMaterialLink('not-a-url'), null)

  assert.equal(isSafeExternalHttpUrl('https://drive.google.com/file/d/123/view'), true)
  assert.equal(isSafeExternalHttpUrl('http://example.com/sheet.pdf'), true)
  assert.equal(isSafeExternalHttpUrl('javascript:alert(1)'), false)
  assert.equal(isSafeExternalHttpUrl(null), false)
})

test('inferMaterialFileType detects document, archive, video, and fallback file types', () => {
  assert.equal(inferMaterialFileType('Lecture 01.pdf'), 'pdf')
  assert.equal(inferMaterialFileType('Assignment Sheet.DOCX'), 'docx')
  assert.equal(inferMaterialFileType('Week 3 Slides.pptx'), 'pptx')
  assert.equal(inferMaterialFileType('Lab Code.zip'), 'zip')
  assert.equal(inferMaterialFileType('Recorded Session.mp4'), 'video')
  assert.equal(inferMaterialFileType('Course Syllabus'), 'other')
})

test('slugifyMaterialLabel and normalizeSearchText handle Arabic and English cleanly', () => {
  assert.equal(slugifyMaterialLabel('Lecture Notes (1)'), 'lecture-notes-1')
  assert.equal(slugifyMaterialLabel('  ملخص المادة ١  '), 'ملخص-المادة-١')

  assert.equal(normalizeSearchText('أحمد وإبراهيم وآية'), 'احمد وابراهيم وايه')
  assert.equal(normalizeSearchText('المُحَاضَرَة الأُولَى'), 'المحاضره الاولي')
})

test('API go redirect, search endpoint, material actions, and multi-semester switcher enforce security & completeness', () => {
  const goRoute = fs.readFileSync(path.join(process.cwd(), 'app/api/go/[fileId]/route.ts'), 'utf8')
  assert.match(goRoute, /requireVerifiedUser/)
  assert.match(goRoute, /isSafeExternalHttpUrl/)
  assert.match(goRoute, /mode === 'view'/)

  const searchRoute = fs.readFileSync(path.join(process.cwd(), 'app/api/search/route.ts'), 'utf8')
  assert.match(searchRoute, /requireVerifiedUser/)
  assert.match(searchRoute, /normalizeSearchText/)
  assert.match(searchRoute, /course_folders/)
  assert.match(searchRoute, /course_files/)

  const materialActions = fs.readFileSync(
    path.join(process.cwd(), 'app/(app)/admin/materialActions.ts'),
    'utf8'
  )
  assert.match(materialActions, /requireCourseContentManager/)
  assert.match(materialActions, /\.from\('course_folders'\)\s*\.delete\(\)/)
  assert.match(materialActions, /\.from\('course_files'\)\s*\.delete\(\)/)

  const mySemester = fs.readFileSync(
    path.join(process.cwd(), 'app/(app)/my-semester/page.tsx'),
    'utf8'
  )
  assert.match(mySemester, /setActiveSemesterId/)
  assert.match(mySemester, /semesters\.map/)
})
