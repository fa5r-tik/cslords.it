'use client'

import { useRef, useState, useEffect, useCallback } from 'react'
import { AtSign, Check, CornerUpLeft, Loader2, Send, X } from 'lucide-react'
import { formatFirstTwoNames } from './ChatMessageBubble'

export interface MentionCandidate {
  id: string
  full_name: string | null
  student_id?: string | null
  avatar_url: string | null
  role: string
  academic_year: number | null
}

export interface ReplyMessageInfo {
  id: string
  senderName: string
  content: string
  is_deleted?: boolean
}

interface ChatInputProps {
  roomId?: string
  roomParticipants?: MentionCandidate[]
  directoryUsers?: MentionCandidate[]
  onSend: (
    content: string,
    replyToMessageId?: string,
    mentionedUserIds?: string[]
  ) => Promise<void>
  onTyping: () => void
  disabled?: boolean
  placeholder?: string
  /** When set, the input is in "edit message" mode */
  editingMessage?: { id: string; content: string } | null
  /** Called when the user saves an edit */
  onSaveEdit?: (messageId: string, newContent: string) => Promise<void>
  /** Called when the user cancels an edit */
  onCancelEdit?: () => void
  /** When set, the input is in "reply message" mode */
  replyToMessage?: ReplyMessageInfo | null
  /** Called when the user cancels a reply */
  onCancelReply?: () => void
}

const MAX_LENGTH = 2000

export function ChatInput({
  roomId,
  roomParticipants = [],
  directoryUsers = [],
  onSend,
  onTyping,
  disabled,
  placeholder,
  editingMessage,
  onSaveEdit,
  onCancelEdit,
  replyToMessage,
  onCancelReply,
}: ChatInputProps) {
  const [value, setValue] = useState(editingMessage?.content ?? '')
  const [sending, setSending] = useState(false)
  const [mentionQuery, setMentionQuery] = useState<{
    query: string
    startIndex: number
    endIndex: number
  } | null>(null)
  const [mentionCandidates, setMentionCandidates] = useState<MentionCandidate[]>([])
  const [mentionLoading, setMentionLoading] = useState(false)
  const [activeMentionIndex, setActiveMentionIndex] = useState(0)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const selectedMentionsRef = useRef<Map<string, string>>(new Map())

  const isEditMode = !!editingMessage
  const isReplyMode = !!replyToMessage

  // Focus textarea when entering edit or reply mode
  useEffect(() => {
    if (!editingMessage) return
    const timer = setTimeout(() => {
      const el = textareaRef.current
      if (el) {
        el.focus()
        el.selectionStart = el.selectionEnd = el.value.length
      }
    }, 0)
    return () => clearTimeout(timer)
  }, [editingMessage])

  useEffect(() => {
    if (!replyToMessage) return
    const timer = setTimeout(() => {
      textareaRef.current?.focus()
    }, 0)
    return () => clearTimeout(timer)
  }, [replyToMessage])

  // Auto-resize textarea up to 120px
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 120) + 'px'
  }, [value])

  const visibleMentionCandidates = (() => {
    if (!mentionQuery || isEditMode || disabled) return []
    const q = mentionQuery.query.trim().toLowerCase()
    const matches = (u: MentionCandidate) => {
      if (!q) return true
      const nameMatch = (u.full_name || '').toLowerCase().includes(q)
      const idMatch = (u.student_id || '').toLowerCase().includes(q)
      return nameMatch || idMatch
    }
    const merged = new Map<string, MentionCandidate>()
    for (const u of roomParticipants) {
      if (matches(u)) merged.set(u.id, u)
    }
    for (const u of directoryUsers) {
      if (!merged.has(u.id) && matches(u)) merged.set(u.id, u)
    }
    for (const u of mentionCandidates) {
      if (!merged.has(u.id) && matches(u)) merged.set(u.id, u)
    }
    return Array.from(merged.values()).slice(0, 8)
  })()

  // Only query the server when preloaded directory has fewer than 5 matches for a typed query
  useEffect(() => {
    if (!mentionQuery || isEditMode || disabled) {
      return
    }
    const q = mentionQuery.query.trim()
    if (directoryUsers.length > 0 && q.length < 2) {
      return
    }

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setMentionLoading(true)
      try {
        const params = new URLSearchParams({ q })
        if (roomId) params.set('roomId', roomId)
        const res = await fetch(`/api/chat/mention-users?${params.toString()}`, {
          signal: controller.signal,
        })
        if (!res.ok) {
          setMentionCandidates([])
          return
        }
        const data = (await res.json()) as { users?: MentionCandidate[] }
        const users = data.users || []
        setMentionCandidates(users)
        setActiveMentionIndex(0)
      } catch {
        // Ignore aborted or transient fetch errors
      } finally {
        setMentionLoading(false)
      }
    }, 70)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [mentionQuery, roomId, isEditMode, disabled, directoryUsers.length])

  const detectMentionAtCursor = useCallback(
    (text: string, cursorPos: number | null) => {
      if (isEditMode || cursorPos === null) {
        setMentionQuery(null)
        return
      }
      const beforeCursor = text.slice(0, cursorPos)
      const match = beforeCursor.match(/(?:^|\s)@([^\s@]{0,40})$/)
      if (!match) {
        setMentionQuery(null)
        return
      }
      const query = match[1]
      const atIndex = beforeCursor.lastIndexOf('@')
      setMentionQuery({
        query,
        startIndex: atIndex,
        endIndex: cursorPos,
      })
    },
    [isEditMode]
  )

  const handleSelectMention = useCallback(
    (candidate: MentionCandidate) => {
      if (!mentionQuery) return
      const mentionName = `@${formatFirstTwoNames(candidate.full_name)}`
      const before = value.slice(0, mentionQuery.startIndex)
      const after = value.slice(mentionQuery.endIndex)
      const inserted = `${mentionName} `
      const nextValue = `${before}${inserted}${after}`
      if (nextValue.length > MAX_LENGTH) return

      selectedMentionsRef.current.set(candidate.id, mentionName.toLowerCase())
      setValue(nextValue)
      setMentionQuery(null)
      setMentionCandidates([])

      const nextCursor = before.length + inserted.length
      setTimeout(() => {
        const el = textareaRef.current
        if (el) {
          el.focus()
          el.selectionStart = el.selectionEnd = nextCursor
        }
      }, 0)
    },
    [mentionQuery, value]
  )

  const handleInsertAtSymbol = useCallback(() => {
    const el = textareaRef.current
    if (!el || disabled || sending || isEditMode) return
    const cursor = el.selectionStart ?? value.length
    const before = value.slice(0, cursor)
    const after = value.slice(el.selectionEnd ?? cursor)
    const needsSpace = before.length > 0 && !/\s$/.test(before)
    const prefix = needsSpace ? ' @' : '@'
    const nextValue = `${before}${prefix}${after}`
    if (nextValue.length > MAX_LENGTH) return
    setValue(nextValue)
    const nextCursor = before.length + prefix.length
    detectMentionAtCursor(nextValue, nextCursor)
    setTimeout(() => {
      el.focus()
      el.selectionStart = el.selectionEnd = nextCursor
    }, 0)
  }, [value, disabled, sending, isEditMode, detectMentionAtCursor])

  const handleSubmit = useCallback(async () => {
    const trimmed = value.trim()
    if (!trimmed || sending || disabled) return

    setSending(true)
    try {
      if (isEditMode && editingMessage && onSaveEdit) {
        if (trimmed !== editingMessage.content.trim()) {
          await onSaveEdit(editingMessage.id, trimmed)
        } else {
          onCancelEdit?.()
        }
      } else {
        const lowerText = trimmed.toLowerCase()
        const mentionedUserIds = Array.from(selectedMentionsRef.current.entries())
          .filter(([, tag]) => lowerText.includes(tag))
          .map(([id]) => id)

        await onSend(trimmed, replyToMessage?.id, mentionedUserIds)
        setValue('')
        selectedMentionsRef.current.clear()
        setMentionQuery(null)
        setMentionCandidates([])
        if (isReplyMode) {
          onCancelReply?.()
        }
      }
    } finally {
      setSending(false)
      if (!isEditMode) textareaRef.current?.focus()
    }
  }, [
    value,
    sending,
    disabled,
    isEditMode,
    editingMessage,
    onSaveEdit,
    onCancelEdit,
    isReplyMode,
    replyToMessage,
    onCancelReply,
    onSend,
  ])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery && visibleMentionCandidates.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveMentionIndex((i) => (i + 1) % visibleMentionCandidates.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveMentionIndex(
          (i) => (i - 1 + visibleMentionCandidates.length) % visibleMentionCandidates.length
        )
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        const picked =
          visibleMentionCandidates[activeMentionIndex] || visibleMentionCandidates[0]
        if (picked) handleSelectMention(picked)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setMentionQuery(null)
        return
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
    if (e.key === 'Escape') {
      if (isEditMode) {
        e.preventDefault()
        onCancelEdit?.()
      } else if (isReplyMode) {
        e.preventDefault()
        onCancelReply?.()
      }
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (e.target.value.length <= MAX_LENGTH) {
      setValue(e.target.value)
      detectMentionAtCursor(e.target.value, e.target.selectionStart)
      if (!isEditMode) onTyping()
    }
  }

  const remaining = MAX_LENGTH - value.length
  const isNearLimit = remaining < 200
  const isOverLimit = remaining < 0

  return (
    <div className="shrink-0 border-t border-[var(--blue-border)]/30 bg-[var(--bg-primary)]/80 backdrop-blur-md px-3 sm:px-4 pt-2.5 pb-3">
      {/* Edit mode banner */}
      {isEditMode && (
        <div className="flex items-center justify-between mb-2 px-1 animate-fadeIn">
          <div className="flex items-center gap-1.5">
            <div className="w-0.5 h-3.5 rounded-full bg-[var(--blue-glow)]" />
            <span className="text-[11px] font-medium text-[var(--blue-glow)]">
              Editing message
            </span>
          </div>
          <button
            onClick={onCancelEdit}
            className="flex items-center gap-1 text-[10px] text-[var(--text-secondary)] hover:text-white transition-colors px-1.5 py-0.5 rounded hover:bg-[var(--bg-secondary)]"
          >
            <X className="w-3 h-3" />
            Cancel
          </button>
        </div>
      )}

      {/* Reply mode banner */}
      {!isEditMode && isReplyMode && replyToMessage && (
        <div className="flex items-center justify-between mb-2 px-3 py-1.5 rounded-xl bg-[var(--bg-secondary)]/80 border-l-2 border-[var(--blue-glow)] text-xs animate-fadeIn">
          <div className="flex flex-col min-w-0 pr-2">
            <div className="flex items-center gap-1 font-semibold text-[var(--blue-glow)] text-[11px]">
              <CornerUpLeft className="w-3 h-3 shrink-0" />
              <span>Replying to {formatFirstTwoNames(replyToMessage.senderName)}</span>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">
              {replyToMessage.is_deleted ? 'Message deleted' : replyToMessage.content}
            </p>
          </div>
          <button
            onClick={onCancelReply}
            className="p-1 text-[var(--text-secondary)] hover:text-white transition-colors shrink-0 rounded-lg hover:bg-[var(--bg-primary)]/60"
            title="Cancel reply (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div
        className={`relative flex items-end gap-2 rounded-xl bg-[var(--bg-secondary)]/70 border transition-all ${
          disabled
            ? 'border-[var(--blue-border)]/20 opacity-60'
            : isEditMode
            ? 'border-[var(--blue-border)] shadow-[0_0_12px_rgba(30,144,255,0.2)]'
            : 'border-[var(--blue-border)]/40 focus-within:border-[var(--blue-border)] focus-within:shadow-[0_0_12px_rgba(30,144,255,0.15)]'
        }`}
      >
        {/* @Mention Autocomplete Popover */}
        {mentionQuery && !isEditMode && (mentionLoading || visibleMentionCandidates.length > 0) && (
          <div
            role="listbox"
            aria-label="Mention a user"
            className="absolute bottom-full left-0 right-0 mb-2 z-30 rounded-xl border border-[var(--blue-border)]/50 bg-[#0b1023]/95 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.65)] overflow-hidden"
          >
            <div className="px-3 py-1.5 border-b border-[var(--blue-border)]/20 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <span>Mention someone</span>
              {mentionLoading && <Loader2 className="w-3 h-3 animate-spin text-[var(--blue-glow)]" />}
            </div>
            <div className="max-h-52 overflow-y-auto py-1">
              {visibleMentionCandidates.map((candidate, idx) => {
                const name = formatFirstTwoNames(candidate.full_name)
                const isSelected = idx === activeMentionIndex
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      handleSelectMention(candidate)
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-[var(--blue-glow)]/20 text-white'
                        : 'text-[var(--text-primary)] hover:bg-white/5'
                    }`}
                  >
                    {candidate.avatar_url ? (
                      <img
                        src={candidate.avatar_url}
                        alt={name}
                        className="w-6 h-6 rounded-full object-cover border border-[var(--blue-border)]/40 shrink-0"
                      />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-[var(--blue-glow)]/20 border border-[var(--blue-border)]/40 flex items-center justify-center text-[10px] font-bold text-white shrink-0">
                        {name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="font-medium truncate block">{name}</span>
                      {candidate.student_id && (
                        <span className="text-[10px] text-[var(--text-secondary)] font-mono">
                          ID: {candidate.student_id}
                        </span>
                      )}
                    </div>
                    {candidate.role === 'admin' ? (
                      <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        Admin
                      </span>
                    ) : candidate.academic_year ? (
                      <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-[var(--blue-glow)]/10 text-[var(--blue-glow)] border border-[var(--blue-border)]/30">
                        Year {candidate.academic_year}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onClick={(e) =>
            detectMentionAtCursor(
              e.currentTarget.value,
              e.currentTarget.selectionStart
            )
          }
          disabled={disabled || sending}
          placeholder={
            isEditMode
              ? 'Edit your message...'
              : isReplyMode
              ? `Reply to ${formatFirstTwoNames(replyToMessage?.senderName ?? null)}...`
              : (placeholder || 'Type a message... (use @ to mention)')
          }
          rows={1}
          className="flex-1 resize-none bg-transparent px-3 sm:px-4 py-3 text-sm text-white placeholder-[var(--text-secondary)] focus:outline-none leading-relaxed min-h-[44px] max-h-[120px]"
        />

        <div className="flex items-end gap-1.5 p-2 shrink-0">
          {/* Character counter */}
          {isNearLimit && (
            <span className={`text-[10px] font-mono ${isOverLimit ? 'text-red-400' : 'text-amber-400'}`}>
              {remaining}
            </span>
          )}

          {/* @ Mention trigger button */}
          {!isEditMode && (
            <button
              type="button"
              onClick={handleInsertAtSymbol}
              disabled={disabled || sending}
              className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition-all text-[var(--text-secondary)] hover:text-[var(--blue-glow)] hover:bg-[var(--blue-glow)]/10 disabled:opacity-40"
              title="Mention someone (@)"
              aria-label="Mention someone"
            >
              <AtSign className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Cancel edit button (mobile) */}
          {isEditMode && (
            <button
              onClick={onCancelEdit}
              className="sm:hidden shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition-all text-[var(--text-secondary)] hover:text-white hover:bg-[var(--bg-primary)]/60"
              title="Cancel edit (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Send / Save button */}
          <button
            onClick={handleSubmit}
            disabled={!value.trim() || sending || disabled || isOverLimit}
            className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition-all p-0 disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none ${
              isEditMode
                ? 'bg-[var(--blue-glow)] text-white hover:bg-[var(--blue-glow)]/80 shadow-[0_0_8px_rgba(30,144,255,0.4)]'
                : 'btn-primary'
            }`}
            title={isEditMode ? 'Save edit (Enter)' : 'Send message (Enter)'}
          >
            {isEditMode ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Keyboard hints — hidden on mobile */}
      <p className="hidden sm:block text-[10px] text-[var(--text-secondary)]/50 mt-1.5 px-1">
        {isEditMode ? (
          <>
            Press{' '}
            <kbd className="px-1 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--blue-border)]/20 text-[9px]">Enter</kbd>
            {' '}to save &nbsp;·&nbsp;{' '}
            <kbd className="px-1 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--blue-border)]/20 text-[9px]">Esc</kbd>
            {' '}to cancel
          </>
        ) : (
          <>
            Press{' '}
            <kbd className="px-1 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--blue-border)]/20 text-[9px]">Enter</kbd>
            {' '}to send &nbsp;·&nbsp;{' '}
            <kbd className="px-1 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--blue-border)]/20 text-[9px]">Shift+Enter</kbd>
            {' '}for new line
          </>
        )}
      </p>
    </div>
  )
}
