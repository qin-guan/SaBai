/**
 * Bulk staff creation: reads a pasted or uploaded sheet of accounts into rows
 * the API can create, and writes the sign-in details back out for handing over.
 */

export const STAFF_IMPORT_MAX_ROWS = 200
export const STAFF_IMPORT_MIN_PASSWORD = 8

export const STAFF_IMPORT_COLUMNS = ['username', 'display name', 'email', 'password', 'roles', 'tags'] as const
type Column = 'userName' | 'nickname' | 'email' | 'password' | 'roles' | 'tags'
const COLUMN_ORDER: Column[] = ['userName', 'nickname', 'email', 'password', 'roles', 'tags']

/** Header spellings people use, compared with spaces, dashes and underscores removed. */
const HEADER_ALIASES: Record<string, Column> = {
  username: 'userName',
  user: 'userName',
  login: 'userName',
  displayname: 'nickname',
  nickname: 'nickname',
  name: 'nickname',
  email: 'email',
  emailaddress: 'email',
  password: 'password',
  roles: 'roles',
  role: 'roles',
  tags: 'tags',
  tag: 'tags',
}

export interface StaffImportRow {
  /** 1-based line of the sheet the row came from, counting the header. */
  line: number
  userName: string
  nickname: string
  email: string
  password: string
  /** True when the sheet left the password empty and one was made up. */
  passwordGenerated: boolean
  roles: string[]
  tags: string[]
  errors: string[]
}

export interface StaffImportResult {
  rows: StaffImportRow[]
  /** A problem with the sheet as a whole, such as a header nobody can read. */
  error: string | null
}

/**
 * Splits delimited text into cells (RFC 4180: quoted cells may hold the
 * delimiter, line breaks and doubled quotes). Blank lines are dropped.
 */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endRow = () => {
    row.push(cell)
    if (row.some(x => x.trim() !== ''))
      rows.push(row)
    row = []
    cell = ''
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch !== '"')
        cell += ch
      else if (text[i + 1] === '"')
        cell += text[++i]
      else
        quoted = false
    }
    else if (ch === '"' && cell.trim() === '') {
      cell = ''
      quoted = true
    }
    else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n')
        i++
      endRow()
    }
    else {
      cell += ch
    }
  }
  endRow()
  return rows
}

function splitList(value: string): string[] {
  return [...new Set(value.split(/[;,|]/).map(x => x.trim()).filter(Boolean))]
}

const PASSWORD_SETS = [
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  'abcdefghijkmnpqrstuvwxyz',
  '23456789',
  '!@#$%*-_+=?',
]

function randomIndex(below: number): number {
  const limit = Math.floor(0x1_0000_0000 / below) * below
  const buffer = new Uint32Array(1)
  let value: number
  do {
    crypto.getRandomValues(buffer)
    value = buffer[0]!
  } while (value >= limit)
  return value % below
}

/**
 * A random password that passes the strictest server policy (upper, lower,
 * digit and symbol), without the look-alikes 0/O and 1/l/I, since it is read
 * off a sheet and typed in by hand.
 */
export function generateStaffPassword(length = 16): string {
  const all = PASSWORD_SETS.join('')
  const chars = PASSWORD_SETS.map(set => set[randomIndex(set.length)]!)
  while (chars.length < length)
    chars.push(all[randomIndex(all.length)]!)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1)
    ;[chars[i], chars[j]] = [chars[j]!, chars[i]!]
  }
  return chars.join('')
}

/**
 * Reads a sheet of staff accounts: comma-separated, or tab-separated as pasted
 * from a spreadsheet. A header row is optional; without one the columns are
 * username, display name, email, password, roles, tags. Several roles or tags
 * go in one cell separated by `;`. Empty roles get `defaultRoles`, and an empty
 * password gets a generated one.
 */
export function parseStaffImport(
  text: string,
  options: { knownRoles: readonly string[], defaultRoles: readonly string[], generatePassword?: () => string },
): StaffImportResult {
  const generate = options.generatePassword ?? generateStaffPassword
  const firstLine = text.split(/\r?\n/).find(x => x.trim() !== '') ?? ''
  const cells = parseDelimited(text, firstLine.includes('\t') ? '\t' : ',')
  if (cells.length === 0)
    return { rows: [], error: null }

  let columns = COLUMN_ORDER
  let body = cells
  const header = cells[0]!.map(x => x.trim().toLowerCase().replace(/[\s_-]/g, ''))
  if (header.some(x => HEADER_ALIASES[x] === 'userName')) {
    const unknown = cells[0]!.filter((x, i) => x.trim() !== '' && !HEADER_ALIASES[header[i]!])
    if (unknown.length > 0) {
      return {
        rows: [],
        error: `Unknown column "${unknown[0]!.trim()}". Use: ${STAFF_IMPORT_COLUMNS.join(', ')}.`,
      }
    }
    columns = header.map(x => HEADER_ALIASES[x]!)
    body = cells.slice(1)
  }

  if (body.length > STAFF_IMPORT_MAX_ROWS) {
    return {
      rows: [],
      error: `This sheet has ${body.length} rows. Create at most ${STAFF_IMPORT_MAX_ROWS} users at a time.`,
    }
  }

  const known = new Map(options.knownRoles.map(x => [x.toLowerCase(), x]))
  const firstLineOf = new Map<string, number>()
  const firstEmailLineOf = new Map<string, number>()
  const rows = body.map((record, index): StaffImportRow => {
    const line = index + 1 + (body === cells ? 0 : 1)
    const value = (column: Column) => {
      const at = columns.indexOf(column)
      return at < 0 ? '' : (record[at] ?? '')
    }
    const errors: string[] = []

    const userName = value('userName').trim()
    if (!userName)
      errors.push('Username is missing.')
    else if (!/^[\w.@+-]+$/.test(userName))
      errors.push('Username may use letters, digits and . _ @ + - only.')
    else if (firstLineOf.has(userName.toLowerCase()))
      errors.push(`Same username as line ${firstLineOf.get(userName.toLowerCase())}.`)
    else
      firstLineOf.set(userName.toLowerCase(), line)

    const email = value('email').trim()
    if (email && !/^\S+@\S+\.\S+$/.test(email))
      errors.push('Email is not a valid address.')
    else if (email && firstEmailLineOf.has(email.toLowerCase()))
      errors.push(`Same email as line ${firstEmailLineOf.get(email.toLowerCase())}.`)
    else if (email)
      firstEmailLineOf.set(email.toLowerCase(), line)

    const given = value('password').trim()
    const passwordGenerated = given === ''
    if (!passwordGenerated && given.length < STAFF_IMPORT_MIN_PASSWORD)
      errors.push(`Password needs at least ${STAFF_IMPORT_MIN_PASSWORD} characters.`)

    const roles: string[] = []
    for (const role of splitList(value('roles'))) {
      const match = known.get(role.toLowerCase())
      if (!match)
        errors.push(`Unknown role "${role}".`)
      else if (!roles.includes(match))
        roles.push(match)
    }

    return {
      line,
      userName,
      nickname: value('nickname').trim(),
      email,
      password: passwordGenerated ? generate() : given,
      passwordGenerated,
      roles: roles.length > 0 || errors.some(x => x.startsWith('Unknown role')) ? roles : [...options.defaultRoles],
      tags: splitList(value('tags')),
      errors,
    }
  })

  return { rows, error: null }
}

function escapeCsvCell(value: string): string {
  // A leading = + - @ would run as a formula when the file is opened in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** The sheet an admin fills in, with one example row. */
export function buildStaffImportTemplate(): string {
  return [
    STAFF_IMPORT_COLUMNS.join(','),
    'sokha.nurse,Sokha,sokha@example.org,,nurse;registration,Khmer-speaking',
    '',
  ].join('\r\n')
}

/** Sign-in details of the accounts just created, to hand to each person. */
export function buildStaffCredentialsCsv(
  rows: readonly Pick<StaffImportRow, 'userName' | 'nickname' | 'email' | 'password' | 'roles'>[],
): string {
  return [
    'username,display name,email,password,roles',
    ...rows.map(row =>
      [row.userName, row.nickname || row.userName, row.email, row.password, row.roles.join(';')]
        .map(escapeCsvCell)
        .join(','),
    ),
    '',
  ].join('\r\n')
}

/**
 * Per-row messages from a rejected bulk create. The API names each rejected row
 * as `users[index]` (optionally with a field), in the order the rows were sent.
 */
export function readBulkCreateRowErrors(error: unknown): Map<number, string[]> {
  const result = new Map<number, string[]>()
  const errors = (error as { data?: { errors?: unknown } } | null)?.data?.errors
  const entries: [string, string[]][] = Array.isArray(errors)
    ? errors.map((x: { name?: string, reason?: string }) => [x.name ?? '', [x.reason ?? '']])
    : errors && typeof errors === 'object'
      ? Object.entries(errors as Record<string, string | string[]>).map(([k, v]) => [k, [v].flat()])
      : []
  for (const [name, reasons] of entries) {
    const match = /^users\[(\d+)\]/i.exec(name)
    if (!match)
      continue
    const index = Number(match[1])
    result.set(index, [...(result.get(index) ?? []), ...reasons.filter(Boolean)])
  }
  return result
}
