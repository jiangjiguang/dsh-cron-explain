import { CronError, describeCron, nextRuns, parseCron } from './cron.js'

export const name = 'cron-explain'
export const inject = ['tools']

const tool = {
  name: 'cron_explain',
  description:
    'Validate a 5-field cron expression (minute hour day-of-month month day-of-week), explain it in plain English, and compute the next run times. Supports *, lists, ranges, steps, month and weekday names, and the standard day-of-month OR day-of-week rule. Use when the user asks what a cron schedule means or when it runs next.',
  parameters: {
    type: 'object',
    properties: {
      expression: {
        type: 'string',
        description: 'A 5-field cron expression, for example "*/15 9-17 * * MON-FRI".',
      },
      count: {
        type: 'integer',
        minimum: 1,
        maximum: 20,
        default: 5,
        description: 'How many upcoming run times to return (1-20, default 5).',
      },
      from: {
        type: 'string',
        description:
          'ISO 8601 date/time to start searching from, for example "2026-01-01T00:00:00Z". Defaults to now.',
      },
      timezone: {
        type: 'string',
        description:
          'Timezone used to interpret the cron fields: "local" (the DSH host timezone, default), "UTC", or a fixed offset such as "+08:00".',
      },
    },
    required: ['expression'],
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: {
        expression: { type: 'string' },
        timezone: { type: 'string' },
        description: { type: 'string' },
        next: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              iso: { type: 'string' },
              inZone: { type: 'string' },
            },
            required: ['iso', 'inZone'],
            additionalProperties: false,
          },
        },
      },
      required: ['expression', 'timezone', 'description', 'next'],
      additionalProperties: false,
    },
    render: (_args, value) => [
      {
        type: 'text',
        text: [
          `expression: ${value.expression}`,
          `timezone: ${value.timezone}`,
          `description: ${value.description}`,
          'next:',
          ...value.next.map((run, index) => `  ${index + 1}. ${run.iso}  (${run.inZone})`),
        ].join('\n'),
      },
    ],
  },
  async execute(args) {
    const parsed = parseCron(args.expression)
    const result = nextRuns(parsed, {
      count: args.count,
      from: args.from,
      timezone: args.timezone,
    })
    return {
      expression: parsed.expression,
      timezone: result.timezone,
      description: describeCron(parsed),
      next: result.runs.map(({ iso, inZone }) => ({ iso, inZone })),
    }
  },
}

export function apply(ctx) {
  const dispose = ctx.tools.register(tool)
  ctx.effect(() => () => dispose())
}

export { CronError, describeCron, nextRuns, parseCron }
