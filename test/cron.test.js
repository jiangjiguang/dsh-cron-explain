import assert from 'node:assert/strict'
import test from 'node:test'

import { CronError, describeCron, nextRuns, parseCron } from '../cron.js'

function utcNext(expression, from, count = 1) {
  return nextRuns(parseCron(expression), { from, count, timezone: 'UTC' }).runs.map((run) => run.iso)
}

test('parses steps, ranges, and weekday names', () => {
  const parsed = parseCron('*/15 9-17 * * MON-FRI')
  assert.deepEqual([...parsed.minutes].sort((a, b) => a - b), [0, 15, 30, 45])
  assert.equal(parsed.hours.size, 9)
  assert.equal(parsed.dowRestricted, true)
  assert.equal(parsed.domRestricted, false)
  assert.deepEqual([...parsed.daysOfWeek].sort((a, b) => a - b), [1, 2, 3, 4, 5])
})

test('treats 7 as Sunday', () => {
  const parsed = parseCron('0 0 * * 7')
  assert.deepEqual([...parsed.daysOfWeek], [0])
  assert.deepEqual(utcNext('0 0 * * 7', '2026-01-03T00:00:00Z'), ['2026-01-04T00:00:00.000Z'])
})

test('computes next runs in UTC', () => {
  assert.deepEqual(utcNext('0 9 * * *', '2026-01-01T08:30:00Z', 2), [
    '2026-01-01T09:00:00.000Z',
    '2026-01-02T09:00:00.000Z',
  ])
})

test('starts at the next minute when from is exactly on a match', () => {
  assert.deepEqual(utcNext('0 9 * * *', '2026-01-01T09:00:00Z'), ['2026-01-02T09:00:00.000Z'])
})

test('supports fixed offsets', () => {
  const result = nextRuns(parseCron('0 9 * * *'), {
    from: '2026-01-01T00:00:00Z',
    count: 1,
    timezone: '+08:00',
  })
  assert.equal(result.timezone, 'UTC+08:00')
  assert.equal(result.runs[0].iso, '2026-01-01T01:00:00.000Z')
  assert.match(result.runs[0].inZone, /2026-01-01 09:00/)
})

test('applies cron OR semantics when both day fields are restricted', () => {
  // 1 Jan 2026 is a Thursday, so the next Monday is 5 Jan; February 1 is later.
  assert.deepEqual(utcNext('0 0 1 * MON', '2026-01-01T00:00:01Z'), ['2026-01-05T00:00:00.000Z'])

  // June 2026: the 1st is a Monday and the 8th is a Monday, so both match.
  assert.deepEqual(utcNext('0 0 1 6 MON', '2026-05-31T00:00:00Z', 2), [
    '2026-06-01T00:00:00.000Z',
    '2026-06-08T00:00:00.000Z',
  ])
})

test('finds leap-day schedules', () => {
  assert.deepEqual(utcNext('0 0 29 2 *', '2026-03-01T00:00:00Z'), ['2028-02-29T00:00:00.000Z'])
})

test('explains OR semantics when both day fields are restricted', () => {
  const text = describeCron(parseCron('0 0 1 * MON'))
  assert.match(text, /on day 1 of the month or on Monday/)
})

test('describes a workday schedule', () => {
  const text = describeCron(parseCron('*/15 9-17 * * MON-FRI'))
  assert.match(text, /minutes 0, 15, 30, 45/)
  assert.match(text, /Monday, Tuesday, Wednesday, Thursday, Friday/)
})

test('rejects malformed expressions', () => {
  for (const expression of ['', '* * * *', '0 0 * * * *', '60 * * * *', '*/0 * * * *', '0 0 * * 8']) {
    assert.throws(() => parseCron(expression), CronError, expression)
  }
  assert.throws(() => nextRuns(parseCron('* * * * *'), { from: 'not-a-date' }), CronError)
  assert.throws(() => nextRuns(parseCron('* * * * *'), { timezone: 'Asia/Shanghai' }), CronError)
  assert.throws(() => nextRuns(parseCron('* * * * *'), { timezone: '+14:01' }), CronError)
})
