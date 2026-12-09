import { describe, expect, it } from 'vitest'
import {
  CHAT_TITLE_MAX,
  chatDayLabel,
  chatDays,
  chatMessageParts,
  chatSenderLabel,
  chatTabFromQuery,
  isOwnChatMessage,
  newestId,
  shortTimeAgo,
  splitChatMessage,
  unreadChatCount,
  type ChatBroadcast,
} from '~/utils/chat'

const message = (id: string, extra: Partial<ChatBroadcast> = {}): ChatBroadcast => ({
  id,
  title: `Message ${id}`,
  body: '',
  createdBy: 'nurse@clinic.org',
  createdAt: '2026-12-09T03:00:00Z',
  publishedAt: '2026-12-09T03:00:00Z',
  ...extra,
})

describe('splitChatMessage', () => {
  it('makes a one-line message all title', () => {
    expect(splitChatMessage('  Clinic closes at 3pm  ')).toEqual({ title: 'Clinic closes at 3pm', body: '' })
  })

  it('makes the first line the title and the rest the body', () => {
    expect(splitChatMessage('Paracetamol is low\n\nPlease give 10 tablets at most.\nThanks'))
      .toEqual({ title: 'Paracetamol is low', body: 'Please give 10 tablets at most.\nThanks' })
  })

  it('keeps all of a first line too long for a title in the body', () => {
    const long = 'x'.repeat(CHAT_TITLE_MAX + 20)
    const { title, body } = splitChatMessage(long)
    expect(title.length).toBe(CHAT_TITLE_MAX)
    expect(title.endsWith('…')).toBe(true)
    expect(body).toBe(long)
  })
})

describe('chatMessageParts', () => {
  it('reads a chat message back as it was typed', () => {
    expect(chatMessageParts({ title: 'Hello', body: '' })).toEqual({ text: 'Hello' })
    const long = splitChatMessage('y'.repeat(300))
    expect(chatMessageParts(long)).toEqual({ text: 'y'.repeat(300) })
  })

  it('shows a separate title as a heading', () => {
    expect(chatMessageParts({ title: 'Closing early', body: 'The clinic closes at 3pm.' }))
      .toEqual({ heading: 'Closing early', text: 'The clinic closes at 3pm.' })
  })

  it('does not repeat a body that is the title', () => {
    expect(chatMessageParts({ title: 'Same', body: 'Same' })).toEqual({ text: 'Same' })
  })
})

describe('chatSenderLabel', () => {
  it('prefers the nickname, then the name part of the email', () => {
    expect(chatSenderLabel({ createdBy: 'a@b.org', createdByNickname: 'Dr Sok' })).toBe('Dr Sok')
    expect(chatSenderLabel({ createdBy: 'sokha@clinic.org', createdByNickname: ' ' })).toBe('sokha')
    expect(chatSenderLabel({ createdBy: 'registration1' })).toBe('registration1')
    expect(chatSenderLabel({ createdBy: null })).toBe('Unknown')
  })
})

describe('isOwnChatMessage', () => {
  it('matches the email or the username, ignoring case', () => {
    expect(isOwnChatMessage({ createdBy: 'Nurse@Clinic.org' }, { email: 'nurse@clinic.org' })).toBe(true)
    expect(isOwnChatMessage({ createdBy: 'reg1' }, { email: null, userName: 'reg1' })).toBe(true)
    expect(isOwnChatMessage({ createdBy: 'other@clinic.org' }, { email: 'nurse@clinic.org' })).toBe(false)
    expect(isOwnChatMessage({ createdBy: null }, { email: 'nurse@clinic.org' })).toBe(false)
    expect(isOwnChatMessage({ createdBy: 'nurse@clinic.org' }, null)).toBe(false)
  })
})

describe('unreadChatCount', () => {
  const isOwn = (x: ChatBroadcast) => x.createdBy === 'me@clinic.org'
  const items = [
    message('0193a000-0000-7000-8000-000000000003'),
    message('0193a000-0000-7000-8000-000000000002', { createdBy: 'me@clinic.org' }),
    message('0193a000-0000-7000-8000-000000000004', { publishedAt: null }),
    message('0193a000-0000-7000-8000-000000000001'),
  ]

  it('counts published messages from others newer than the last seen', () => {
    expect(unreadChatCount(items, '0193a000-0000-7000-8000-000000000001', isOwn)).toBe(1)
    expect(unreadChatCount(items, '0193a000-0000-7000-8000-000000000003', isOwn)).toBe(0)
  })

  it('counts nothing on a device that never opened the chat', () => {
    expect(unreadChatCount(items, undefined, isOwn)).toBe(0)
  })
})

describe('newestId', () => {
  it('finds the newest UUIDv7', () => {
    expect(newestId([{ id: '0193a000-0000-7000-8000-000000000002' }, { id: '0193a000-0000-7000-8000-00000000000a' }]))
      .toBe('0193a000-0000-7000-8000-00000000000a')
    expect(newestId([])).toBeUndefined()
  })
})

describe('chatDays', () => {
  it('lists oldest first, grouped by day, keeping only your own unsent messages', () => {
    const isOwn = (x: ChatBroadcast) => x.createdBy === 'me@clinic.org'
    const days = chatDays([
      message('0193a000-0000-7000-8000-000000000004', { createdAt: '2026-12-09T05:00:00' }),
      message('0193a000-0000-7000-8000-000000000003', { createdAt: '2026-12-09T04:00:00', publishedAt: null }),
      message('0193a000-0000-7000-8000-000000000002', { createdAt: '2026-12-09T03:00:00', publishedAt: null, createdBy: 'me@clinic.org' }),
      message('0193a000-0000-7000-8000-000000000001', { createdAt: '2026-12-08T03:00:00' }),
    ], isOwn)
    expect(days.map(d => d.key)).toEqual(['2026-12-08', '2026-12-09'])
    expect(days[1]!.items.map(x => x.id.slice(-1))).toEqual(['2', '4'])
  })
})

describe('chatDayLabel', () => {
  const now = new Date(2026, 11, 9, 10)
  it('names today and yesterday', () => {
    expect(chatDayLabel('2026-12-09', now)).toBe('Today')
    expect(chatDayLabel('2026-12-08', now)).toBe('Yesterday')
    expect(chatDayLabel('2026-11-30', now)).toContain('2026')
  })
})

describe('shortTimeAgo', () => {
  const now = Date.parse('2026-12-09T10:00:00Z')
  it('is short', () => {
    expect(shortTimeAgo('2026-12-09T09:59:30Z', now)).toBe('now')
    expect(shortTimeAgo('2026-12-09T09:55:00Z', now)).toBe('5 min')
    expect(shortTimeAgo('2026-12-09T07:00:00Z', now)).toBe('3 h')
    expect(shortTimeAgo('2026-12-01T07:00:00Z', now)).not.toMatch(/h|min/)
  })
})

describe('chatTabFromQuery', () => {
  it('reads ?chat=', () => {
    expect(chatTabFromQuery('general')).toBe('general')
    expect(chatTabFromQuery(['inbox'])).toBe('inbox')
    expect(chatTabFromQuery('')).toBe('general')
    expect(chatTabFromQuery('nope')).toBeUndefined()
    expect(chatTabFromQuery(undefined)).toBeUndefined()
  })
})
