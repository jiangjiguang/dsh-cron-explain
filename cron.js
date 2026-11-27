// Pure cron parsing/matching helpers. No DSH imports, no dependencies.

export class CronError extends Error {
  constructor(message) {
    super(message)
    this.name = 'CronError'
  }
}

const MONTH_NAMES = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
}

const DOW_NAMES = {
  SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
}

const DOW_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH_LABELS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function parseValue(token, min, max, field, names) {
  const upper = token.toUpperCase()
  if (names && Object.hasOwn(names, upper)) return names[upper]
  if (!/^\d+$/.test(token)) {
    throw new CronError(`Invalid ${field} value "${token}"; expected a number${names ? ' or a name' : ''}`)
  }
  const value = Number(token)
  if (value < min || value > max) {
    throw new CronError(`Invalid ${field} value ${value}; expected ${min}-${max}`)
  }
  return value
}

function parseField(spec, min, max, field, names) {
  if (typeof spec !== 'string' || spec.length === 0) {
    throw new CronError(`Missing ${field} field`)
  }

  const values = new Set()
  let wildcard = true

  for (const part of spec.split(',')) {
    if (part.length === 0) {
      throw new CronError(`Empty list element in ${field} field "${spec}"`)
    }

    const pieces = part.split('/')
    if (pieces.length > 2) {
      throw new CronError(`Invalid step in ${field} field "${part}"`)
    }
    let range = pieces[0]
    let step = 1
    if (pieces.length === 2) {
      if (!/^\d+$/.test(pieces[1]) || Number(pieces[1]) === 0) {
        throw new CronError(`Invalid step "${pieces[1]}" in ${field} field; expected a positive integer`)
      }
      step = Number(pieces[1])
    }

    let low
    let high
    if (range === '*' || range === '?') {
      low = min
      high = max
      if (step !== 1) wildcard = false
    } else {
      wildcard = false
      const bounds = range.split('-')
      if (bounds.length === 1) {
        low = parseValue(bounds[0], min, max, field, names)
        high = step === 1 ? low : max
      } else if (bounds.length === 2) {
        low = parseValue(bounds[0], min, max, field, names)
        high = parseValue(bounds[1], min, max, field, names)
      } else {
        throw new CronError(`Invalid range "${range}" in ${field} field`)
      }
      if (low > high) {
        throw new CronError(`Invalid range "${range}" in ${field} field; start is after end`)
      }
    }

    for (let value = low; value <= high; value += step) {
      // Cron allows 7 for Sunday as well as 0.
      values.add(field === 'day-of-week' && value === 7 ? 0 : value)
    }
  }

  return { values, wildcard }
}

export function parseCron(expression) {
  if (typeof expression !== 'string') {
    throw new CronError('The cron expression must be a string')
  }
  const text = expression.trim()
  if (text.length === 0) {
    throw new CronError('The cron expression is empty')
  }
  const fields = text.split(/\s+/)
  if (fields.length !== 5) {
    throw new CronError(`Expected 5 fields (minute hour day-of-month month day-of-week), got ${fields.length}`)
  }

  const minute = parseField(fields[0], 0, 59, 'minute')
  const hour = parseField(fields[1], 0, 23, 'hour')
  const dom = parseField(fields[2], 1, 31, 'day-of-month')
  const month = parseField(fields[3], 1, 12, 'month', MONTH_NAMES)
  const dow = parseField(fields[4], 0, 7, 'day-of-week', DOW_NAMES)

  return {
    expression: text,
    fields: {
      minute: fields[0],
      hour: fields[1],
      dayOfMonth: fields[2],
      month: fields[3],
      dayOfWeek: fields[4],
    },
    minutes: minute.values,
    hours: hour.values,
    daysOfMonth: dom.values,
    months: month.values,
    daysOfWeek: dow.values,
    domRestricted: !dom.wildcard,
    dowRestricted: !dow.wildcard,
  }
}

function resolveZone(timezone) {
  const raw = (timezone ?? 'local').trim()
  if (raw === '' || raw.toLowerCase() === 'local') {
    return { kind: 'local', offsetMs: 0, label: Intl.DateTimeFormat().resolvedOptions().timeZone || 'local' }
  }
  if (raw.toUpperCase() === 'UTC' || raw.toUpperCase() === 'Z') {
    return { kind: 'utc', offsetMs: 0, label: 'UTC' }
  }
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(raw)
  if (!match) {
    throw new CronError('timezone must be "local", "UTC", or a fixed offset such as "+08:00"')
  }
  const hours = Number(match[2])
  const minutes = Number(match[3])
  if (hours > 14 || minutes > 59 || (hours === 14 && minutes > 0)) {
    throw new CronError('timezone offset must be between -14:00 and +14:00')
  }
  const sign = match[1] === '-' ? -1 : 1
  const offsetMs = sign * (hours * 60 + minutes) * 60_000
  return { kind: 'offset', offsetMs, label: `UTC${match[1]}${match[2]}:${match[3]}` }
}

function readParts(timestamp, zone, date) {
  date.setTime(timestamp + zone.offsetMs)
  if (zone.kind === 'local') {
    return {
      minute: date.getMinutes(),
      hour: date.getHours(),
      day: date.getDate(),
      month: date.getMonth() + 1,
      dow: date.getDay(),
    }
  }
  return {
    minute: date.getUTCMinutes(),
    hour: date.getUTCHours(),
    day: date.getUTCDate(),
    month: date.getUTCMonth() + 1,
    dow: date.getUTCDay(),
  }
}

function matches(parsed, parts) {
  if (!parsed.minutes.has(parts.minute) || !parsed.hours.has(parts.hour) || !parsed.months.has(parts.month)) {
    return false
  }
  const domMatch = parsed.daysOfMonth.has(parts.day)
  const dowMatch = parsed.daysOfWeek.has(parts.dow)
  // Standard cron (Vixie) semantics: when both day fields are restricted,
  // a day matches if either one matches. Otherwise only the restricted one matters.
  if (parsed.domRestricted && parsed.dowRestricted) return domMatch || dowMatch
  if (parsed.domRestricted) return domMatch
  if (parsed.dowRestricted) return dowMatch
  return true
}

function formatInZone(timestamp, zone, date) {
  date.setTime(timestamp + zone.offsetMs)
  if (zone.kind === 'local') {
    return date.toLocaleString('sv-SE', { hour12: false, timeZoneName: 'short' })
  }
  const iso = date.toISOString()
  const base = `${iso.slice(0, 10)} ${iso.slice(11, 16)}`
  return zone.kind === 'utc' ? `${base} UTC` : `${base} (${zone.label})`
}

export function nextRuns(parsed, options = {}) {
  const count = options.count ?? 5
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    throw new CronError('count must be an integer between 1 and 20')
  }
  const from = options.from === undefined ? new Date() : new Date(options.from)
  if (Number.isNaN(from.getTime())) {
    throw new CronError('from must be a valid ISO 8601 date/time')
  }
  const zone = resolveZone(options.timezone)

  // Start at the next whole minute: cron fires on minute boundaries, and a
  // time equal to `from` should not be reported as the next run.
  let timestamp = Math.floor(from.getTime() / 60_000) * 60_000 + 60_000
  const limit = timestamp + 8 * 366 * 24 * 60 * 60_000
  const date = new Date(0)
  const runs = []

  for (; timestamp <= limit && runs.length < count; timestamp += 60_000) {
    const parts = readParts(timestamp, zone, date)
    if (!matches(parsed, parts)) continue
    runs.push({
      iso: new Date(timestamp).toISOString(),
      inZone: formatInZone(timestamp, zone, date),
      timestamp,
    })
  }

  if (runs.length === 0) {
    throw new CronError('No matching time found within 8 years of the start time')
  }
  return { timezone: zone.label, runs }
}

function listNumbers(values, max) {
  if (values.size === max) return null
  return [...values].sort((a, b) => a - b).join(', ')
}

export function describeCron(parsed) {
  const minuteList = listNumbers(parsed.minutes, 60)
  const hourList = listNumbers(parsed.hours, 24)
  const monthList = listNumbers(parsed.months, 12)

  let text
  if (minuteList === null && hourList === null) {
    text = 'Every minute'
  } else {
    const minutePart = minuteList === null ? 'every minute' : (parsed.minutes.size === 1 ? `minute ${minuteList}` : `minutes ${minuteList}`)
    const hourPart = hourList === null ? 'every hour' : (parsed.hours.size === 1 ? `hour ${hourList}` : `hours ${hourList}`)
    text = `At ${minutePart} of ${hourPart}`
  }

  const domText = parsed.domRestricted
    ? (parsed.daysOfMonth.size === 1
        ? `day ${[...parsed.daysOfMonth][0]} of the month`
        : `days ${[...parsed.daysOfMonth].sort((a, b) => a - b).join(', ')} of the month`)
    : null
  const dowText = parsed.dowRestricted
    ? [...parsed.daysOfWeek].sort((a, b) => a - b).map((d) => DOW_LABELS[d]).join(', ')
    : null

  if (domText !== null && dowText !== null) {
    text += ` on ${domText} or on ${dowText}`
  } else if (domText !== null) {
    text += ` on ${domText}`
  } else if (dowText !== null) {
    text += ` on ${dowText}`
  }
  if (monthList !== null) {
    const months = [...parsed.months].sort((a, b) => a - b).map((m) => MONTH_LABELS[m - 1]).join(', ')
    text += ` in ${months}`
  }
  return `${text}.`
}
