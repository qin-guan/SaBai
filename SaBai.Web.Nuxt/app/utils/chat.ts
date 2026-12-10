/**
 * The clinic chat (`components/chat`): clinic broadcasts shown as a group
 * conversation, and each user's own notifications. Framework-free so it can be
 * unit-tested.
 *
 * A chat message is stored as a broadcast. Its first line is the broadcast's
 * title (what a push notification shows in bold) and the rest is its body, so
 * a one-line message is all title and pushes as a single line.
 *
 * A message can carry files and images (the broadcast's attachments). One sent
 * with no text takes its title from them, since a broadcast needs a title.
 */

import { uploadFileError } from './attachments'

export const CHAT_TITLE_MAX = 255
export const CHAT_BODY_MAX = 5000

/** Most files one message can carry, as `BroadcastAttachment.MaxPerBroadcast` in the API. */
export const CHAT_MAX_ATTACHMENTS = 5

/** A file or image sent with a message. */
export interface ChatAttachment {
  id: string
  fileName: string
  /** Read from the file's bytes by the API: PDF, JPEG, PNG or DOCX. */
  contentType: string
  sizeBytes: number | bigint
}

/** The broadcast fields the chat reads. */
export interface ChatBroadcast {
  id: string
  title: string
  body: string
  createdBy?: string | null
  createdByNickname?: string | null
  createdAt: string
  publishedAt?: string | null
  attachments?: readonly ChatAttachment[] | null
}

/** The title of a message sent with files but no text: the file's name, or how many there are. */
export function attachmentsTitle(fileNames: readonly string[]): string {
  if (fileNames.length !== 1)
    return `${fileNames.length} files`
  const name = fileNames[0]!.trim()
  return name.length <= CHAT_TITLE_MAX ? name : `${name.slice(0, CHAT_TITLE_MAX - 1).trimEnd()}…`
}

/** Where an attachment's bytes are served (the API sends it as a download). */
export function chatAttachmentUrl(broadcastId: string, attachmentId: string): string {
  return `/api/broadcasts/${broadcastId}/attachments/${attachmentId}/content`
}

/** Whether an attachment is shown as a picture rather than a file to download. */
export function isChatImage(attachment: Pick<ChatAttachment, 'contentType'>): boolean {
  return attachment.contentType.toLowerCase().startsWith('image/')
}

/**
 * Adds picked files to those already waiting to be sent. A file the API would
 * refuse (wrong type, empty, too large) and any beyond the limit per message
 * are left out, each with the reason to show.
 */
export function addChatFiles<T extends { name: string, size: number }>(
  current: readonly T[],
  picked: readonly T[],
): { files: T[], problems: string[] } {
  const files = [...current]
  const problems: string[] = []
  let overLimit = 0
  for (const file of picked) {
    const problem = uploadFileError(file)
    if (problem)
      problems.push(problem)
    else if (files.length >= CHAT_MAX_ATTACHMENTS)
      overLimit++
    else
      files.push(file)
  }
  if (overLimit)
    problems.push(`A message can carry at most ${CHAT_MAX_ATTACHMENTS} files.`)
  return { files, problems }
}

/** Splits typed text into a broadcast's title (first line) and body (the rest). */
export function splitChatMessage(text: string): { title: string, body: string } {
  const trimmed = text.trim()
  const newline = trimmed.indexOf('\n')
  const first = (newline < 0 ? trimmed : trimmed.slice(0, newline)).trim()
  const rest = newline < 0 ? '' : trimmed.slice(newline + 1).trim()
  if (first.length <= CHAT_TITLE_MAX)
    return { title: first, body: rest }
  // A first line too long for a title: the title is its start and the body keeps all the text.
  return { title: `${first.slice(0, CHAT_TITLE_MAX - 1).trimEnd()}…`, body: trimmed }
}

/**
 * How a broadcast reads in the chat: an optional bold heading and the text.
 * A message typed in the chat comes back as the text it was typed as; a
 * broadcast sent with a separate title and message shows the title as a heading.
 * Files sent with no text have no text here either: their title only names them.
 */
export function chatMessageParts(item: Pick<ChatBroadcast, 'title' | 'body' | 'attachments'>): { heading?: string, text: string } {
  const title = item.title.trim()
  const body = item.body.trim()
  if (!body && item.attachments?.length && title === attachmentsTitle(item.attachments.map(x => x.fileName)))
    return { text: '' }
  if (!body || body === title)
    return { text: title }
  if (title.endsWith('…') && body.startsWith(title.slice(0, -1).trimEnd()))
    return { text: body }
  return { heading: title, text: body }
}

/** Who sent a broadcast: their nickname, else the name part of their email, else "Unknown". */
export function chatSenderLabel(item: Pick<ChatBroadcast, 'createdBy' | 'createdByNickname'>): string {
  const nickname = item.createdByNickname?.trim()
  if (nickname)
    return nickname
  const sender = item.createdBy?.trim()
  if (!sender)
    return 'Unknown'
  const at = sender.indexOf('@')
  return at > 0 ? sender.slice(0, at) : sender
}

/** Whether the signed-in user sent this broadcast (CreatedBy is their email, or username without one). */
export function isOwnChatMessage(
  item: Pick<ChatBroadcast, 'createdBy'>,
  user: { email?: string | null, userName?: string | null } | null | undefined,
): boolean {
  const sender = item.createdBy?.trim().toLowerCase()
  if (!sender || !user)
    return false
  return [user.email, user.userName].some(x => !!x && x.trim().toLowerCase() === sender)
}

/** Compares UUIDv7 ids by creation order (they sort as text). */
function isNewer(id: string, than: string): boolean {
  return id.toLowerCase() > than.toLowerCase()
}

/**
 * Messages from others newer than the last one this user saw. `lastSeenId`
 * undefined means the chat was never opened on this device: nothing counts,
 * so a new device does not light up with the whole history.
 */
export function unreadChatCount(
  items: readonly ChatBroadcast[],
  lastSeenId: string | undefined,
  isOwn: (item: ChatBroadcast) => boolean,
): number {
  if (!lastSeenId)
    return 0
  return items.filter(x => x.publishedAt && isNewer(x.id, lastSeenId) && !isOwn(x)).length
}

/** The newest id of a list, or undefined when it is empty. */
export function newestId(items: readonly { id: string }[]): string | undefined {
  let newest: string | undefined
  for (const item of items) {
    if (!newest || isNewer(item.id, newest))
      newest = item.id
  }
  return newest
}

export interface ChatDay<T> {
  /** `YYYY-MM-DD` in local time. */
  key: string
  items: T[]
}

function localDayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * The conversation oldest first, grouped by local day. Unsent messages (a
 * publish that failed) are kept only when they are the user's own.
 */
export function chatDays<T extends ChatBroadcast>(items: readonly T[], isOwn: (item: T) => boolean): ChatDay<T>[] {
  const shown = items
    .filter(x => x.publishedAt || isOwn(x))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const days: ChatDay<T>[] = []
  for (const item of shown) {
    const key = localDayKey(new Date(item.createdAt))
    const last = days.at(-1)
    if (last?.key === key)
      last.items.push(item)
    else
      days.push({ key, items: [item] })
  }
  return days
}

/** "Today", "Yesterday", or a date such as "Mon, 8 Dec 2026". */
export function chatDayLabel(key: string, now = new Date()): string {
  const today = localDayKey(now)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (key === today)
    return 'Today'
  if (key === localDayKey(yesterday))
    return 'Yesterday'
  const [y, m, d] = key.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** "now", "5 min", "3 h", or a date for anything older than a day. */
export function shortTimeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000)
  if (minutes < 1)
    return 'now'
  if (minutes < 60)
    return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24)
    return `${hours} h`
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/** Which part of the chat window is showing. */
export type ChatTab = 'general' | 'inbox'

/** The `?chat=` value that opens the chat window on a tab (push notifications link to it). */
export function chatTabFromQuery(value: unknown): ChatTab | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === 'general' || raw === 'inbox')
    return raw
  return raw === '' || raw === 'true' ? 'general' : undefined
}
