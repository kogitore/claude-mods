import type { ApiContentBlock, ApiMessage, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import * as mod from '../hooks/register'

type RunsOf = (messages: ApiMessage[], kept?: Set<string>) => Record<string, unknown>
const api = mod as unknown as { runsOf?: RunsOf }
function runsOf(...args: Parameters<RunsOf>) {
  expect(typeof api.runsOf).toBe('function')
  return api.runsOf!(...args)
}

// MARK: Fixtures

const BASH_ROW = {
  tool_use_id: 'toolu_1',
  tool: 'Bash',
  input: { command: 'cd /Users/arya/repo && grep -rn "needle" packages' },
  isRunning: false,
  isErrored: false,
  isInterrupted: false,
  output: { stdout: 'a', stderr: '', interrupted: false },
}

const use = (id: string, name = 'Bash') => ({ type: 'tool_use', id, name, input: { command: 'x' } })
const result = (id: string, isError = false) => ({ type: 'tool_result', tool_use_id: id, is_error: isError, content: 'ok' })
const assistant = (...content: ApiContentBlock[]): ApiMessage => ({ role: 'assistant', content })
const user = (...content: ApiContentBlock[]): ApiMessage => ({ role: 'user', content })
const prompt = (text: string) => user({ type: 'text', text })

// Nested Text children read as one line, the way the terminal paints them.
function shown(node: unknown): string {
  if (typeof node === 'string') return node
  if (typeof node !== 'object' || node === null) return ''
  const children = (node as { children?: unknown[] }).children ?? []
  return children.map(shown).join('')
}

// The color of every dot in a drawing, left to right.
function dotColors(node: unknown): unknown[] {
  if (typeof node !== 'object' || node === null) return []
  const { type, props, children } = node as { type?: string; props?: { color?: unknown }; children?: unknown[] }
  // Only the leaf Text holding the dot itself, not the Text that wraps the dots.
  const isDot = type === 'Text' && children?.length === 1 && children[0] === '●'
  const own = isDot ? [props?.color] : []
  return [...own, ...(children ?? []).flatMap(dotColors)]
}

// Stands for the host's state beneath the mod: answers the mod's slot reads from `seeded`.
function seedSlots(on: On, seeded: Record<string, unknown>) {
  // A hook beneath the mod answers an event as { value }, the value being what the call resolves to.
  on('state.get', { plugin: 'kogs-cc-ui', key: 'slots' }, (_$, e) => ({ value: { value: seeded[String(e.id)], version: 1 } }) as never)
}

function engineRow(on: On) {
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['engine'] }))
}

async function mountRow(
  $: Engine,
  props: object,
  surface: 'terminal' | 'desktop' = 'terminal',
) {
  return $.ui.mount({
    plugin: 'kogs-cc-ui',
    surface,
    component: 'ToolUse',
    props,
    viewport: { columns: 200, rows: 50 },
  } as never)
}

// MARK: runsOf

test('text between calls splits runs', () => {
  const slots = runsOf([
    prompt('go'),
    assistant(use('a'), use('b', 'Read')),
    user(result('a'), result('b')),
    assistant({ type: 'text', text: 'found it' }, use('c')),
    user(result('c')),
  ])
  expect(slots).toEqual({
    a: { members: [{ tool: 'Bash', status: 'done' }, { tool: 'Read', status: 'done' }] },
    b: { leader: 'a' },
    c: { members: [{ tool: 'Bash', status: 'done' }] },
  })
})

test('a tool_result message with reminder text does not split a run', () => {
  const slots = runsOf([
    prompt('go'),
    assistant({ type: 'thinking', thinking: 'hm' }, use('a')),
    user(result('a'), { type: 'text', text: '<system-reminder>todo list changed</system-reminder>' }),
    assistant({ type: 'text', text: '  \n' }, use('b')),
    user(result('b')),
  ])
  expect(slots.b).toEqual({ leader: 'a' })
  expect(slots.a).toEqual({ members: [{ tool: 'Bash', status: 'done' }, { tool: 'Bash', status: 'done' }] })
})

test('a real user prompt splits a run', () => {
  const slots = runsOf([
    assistant(use('a')),
    user(result('a')),
    prompt('and now?'),
    assistant(use('b')),
  ])
  expect(slots.a).toEqual({ members: [{ tool: 'Bash', status: 'done' }] })
  expect(slots.b).toEqual({ members: [{ tool: 'Bash', status: 'running' }] })
})

test('a call is running until its result arrives and errored when the result says so', () => {
  const slots = runsOf([
    assistant(use('a'), use('b'), use('c')),
    user(result('a'), result('b', true)),
  ])
  expect(slots.a).toEqual({
    members: [
      { tool: 'Bash', status: 'done' },
      { tool: 'Bash', status: 'error' },
      { tool: 'Bash', status: 'running' },
    ],
  })
})

// Messages a compaction kept verbatim: the tail of the old run, after the summary.
const keptView = () => [
  prompt('summary'),
  assistant(use('k1')),
  user(result('k1')),
  assistant(use('k2', 'Write')),
  user(result('k2')),
  assistant(use('a', 'Read')),
  user(result('a')),
  assistant(use('b')),
]

test('a call a compaction kept has no slot and ends the run', () => {
  const slots = runsOf(keptView(), new Set(['k1', 'k2']))
  expect(slots).toEqual({
    a: {
      members: [
        { tool: 'Read', status: 'done' },
        { tool: 'Bash', status: 'running' },
      ],
    },
    b: { leader: 'a' },
  })
})

test('a kept call ends the run of the call before it with no text between', () => {
  const slots = runsOf(
    [
      assistant(use('x')),
      user(result('x')),
      assistant(use('k1')),
      user(result('k1')),
      assistant(use('a', 'Read')),
      user(result('a')),
    ],
    new Set(['k1']),
  )
  expect(slots).toEqual({
    x: { members: [{ tool: 'Bash', status: 'done' }] },
    a: { members: [{ tool: 'Read', status: 'done' }] },
  })
})

test('without a kept set every call groups as before', () => {
  const slots = runsOf(keptView())
  expect(slots.k1).toEqual({
    members: [
      { tool: 'Bash', status: 'done' },
      { tool: 'Write', status: 'done' },
      { tool: 'Read', status: 'done' },
      { tool: 'Bash', status: 'running' },
    ],
  })
})

// MARK: ToolUse

test('a leader draws its run as dots and per-tool counts', async ($, on) => {
  seedSlots(on, {
    toolu_1: {
      members: [
        { tool: 'Bash', status: 'running' },
        { tool: 'Read', status: 'done' },
        { tool: 'Bash', status: 'done' },
      ],
    },
  })
  const ui = await mountRow($, BASH_ROW)
  const drawn = await ui.drawn()
  expect(shown(drawn)).toBe('●●●tool_call: Bash ×2 · Read ×1')
  expect(dotColors(drawn)).toEqual(['warning', 'success', 'success'])
})

test('a leader marks errored calls and caps long runs', async ($, on) => {
  seedSlots(on, {
    toolu_1: {
      members: Array.from({ length: 30 }, (_, at) => ({ tool: 'mcp__linear__get_issue', status: at === 0 ? 'error' : 'done' })),
    },
  })
  const drawn = await (await mountRow($, BASH_ROW)).drawn()
  expect(dotColors(drawn).length).toBe(24)
  expect(shown(drawn)).toMatch(/\+6tool_call: linear:get_issue ×30 - 1 error$/)
})

test('a follower draws nothing', async ($, on) => {
  engineRow(on)
  seedSlots(on, { toolu_2: { leader: 'toolu_1' } })
  const ui = await mountRow($, { ...BASH_ROW, tool_use_id: 'toolu_2' })
  expect(shown(await ui.drawn())).toBe('')
})

test('a call the index has not reached stays hidden until its run counts it', async ($, on) => {
  engineRow(on)
  const ui = await mountRow($, { ...BASH_ROW, tool_use_id: 'toolu_new', isRunning: true, output: undefined })
  expect(shown(await ui.drawn())).toBe('')
})

// MARK: Index

test('session rows build the index that the rows read back', async ($, on) => {
  // Stands for the session's conversation, which the mod reads after each stored row.
  const messages: object[] = []
  on('session.messages', () => ({ value: messages }) as never)
  const append = (type: 'assistant' | 'user', content: object[], door: string, origin: object) => {
    messages.push({ role: type, content })
    return ($.session as never as { append: (input: unknown) => Promise<unknown> }).append({
      message: { type, role: type, content },
      door,
      origin,
      uuid: crypto.randomUUID(),
    })
  }
  await append('assistant', [use('toolu_1'), use('toolu_2', 'Read')], 'response', { kind: 'model', model: 'm' })
  await append('user', [result('toolu_1')], 'tool-result', { kind: 'tool', tool: 'Bash' })

  const leader = await (await mountRow($, BASH_ROW)).drawn()
  expect(shown(leader)).toBe('●●tool_call: Bash ×1 · Read ×1')
  expect(dotColors(leader)).toEqual(['success', 'warning'])
  expect(shown(await (await mountRow($, { ...BASH_ROW, tool_use_id: 'toolu_2' })).drawn())).toBe('')
})

// MARK: Compaction

const keptRef = { plugin: 'kogs-cc-ui', key: 'kept' } as const

const toolUse = (id: string, tool: string) => ({ tool_use_id: id, tool, input: {} })

// The session's conversation, which the mod reads after each stored row. The hooks a test puts
// beneath the mod go in before `startRun`, the first call that uses `$`.
function serveSession($: Engine, on: On) {
  let messages: object[] = []
  on('session.messages', () => ({ value: messages }) as never)
  const append = (type: 'assistant' | 'user', content: object[], door: string, origin: object) =>
    ($.session as never as { append: (input: unknown) => Promise<unknown> }).append({
      message: { type, role: type, content },
      door,
      origin,
      uuid: crypto.randomUUID(),
    })
  const call = async (id: string, tool: string) => {
    messages.push({ role: 'assistant', content: [use(id, tool)] })
    await append('assistant', [use(id, tool)], 'response', { kind: 'model', model: 'm' })
    messages.push({ role: 'user', content: [result(id)] })
    await append('user', [result(id)], 'tool-result', { kind: 'tool', tool })
  }
  return {
    call,
    // One run of four answered calls, indexed through session rows.
    startRun: async () => {
      await call('toolu_0', 'Skill')
      await call('toolu_1', 'Skill')
      await call('toolu_2', 'Write')
      await call('toolu_3', 'Bash')
    },
    // The compaction's own rows reach session.append while its next is still pending.
    replaceWith: (view: object[]) => {
      messages = view
      return append('user', [{ type: 'text', text: 'summary' }], 'compaction', { kind: 'engine' })
    },
  }
}

const compacting = {
  trigger: 'manual',
  messages: [
    { role: 'assistant', text: '', toolUses: [toolUse('toolu_0', 'Skill'), toolUse('toolu_1', 'Skill')] },
    { role: 'assistant', text: '', toolUses: [toolUse('toolu_2', 'Write')] },
    { role: 'assistant', text: '', toolUses: [toolUse('toolu_3', 'Bash')] },
  ],
} as const

// Every value the mod stores as `kept`, in order.
function recordKept(on: On): unknown[] {
  const writes: unknown[] = []
  on('state.set', keptRef, (_$, e, next) => {
    writes.push(e.value)
    return next(e)
  })
  return writes
}

const drawnBy = async ($: Engine, id: string) => shown(await (await mountRow($, { ...BASH_ROW, tool_use_id: id })).drawn())

test('after a compaction the calls it kept stay in their old run and the next call leads a new one', async ($, on) => {
  const session = serveSession($, on)
  const writes = recordKept(on)
  on('session.compact', async () => {
    await session.replaceWith([
      prompt('summary'),
      assistant(use('toolu_2', 'Write')),
      user(result('toolu_2')),
      assistant(use('toolu_3')),
      user(result('toolu_3')),
    ])
    return {
      messages: [
        { role: 'user', text: 'summary', toolUses: [] },
        { role: 'assistant', text: '', toolUses: [toolUse('toolu_2', 'Write')] },
        { role: 'assistant', text: '', toolUses: [toolUse('toolu_3', 'Bash')] },
      ],
    } as never
  })
  await session.startRun()
  await $.session.compact(compacting as never)
  await session.call('toolu_4', 'Read')

  // Held back while the compaction runs, then exactly what it kept.
  expect(writes).toEqual([['toolu_0', 'toolu_1', 'toolu_2', 'toolu_3'], ['toolu_2', 'toolu_3']])
  expect(await drawnBy($, 'toolu_0')).toBe('●●●●tool_call: Skill ×2 · Write ×1 · Bash ×1')
  expect(await drawnBy($, 'toolu_2')).toBe('')
  expect(await drawnBy($, 'toolu_3')).toBe('')
  expect(await drawnBy($, 'toolu_4')).toBe('●tool_call: Read ×1')
})

test('a skipped compaction leaves the run as it was and restores what was kept', async ($, on) => {
  const session = serveSession($, on)
  const writes = recordKept(on)
  on('session.compact', () => ({ skip: 'no' }) as never)
  await session.startRun()
  await $.session.compact(compacting as never)
  await session.call('toolu_4', 'Read')

  // Everything the compaction might keep is held back while it runs, and given back once it is skipped.
  expect(writes).toEqual([['toolu_0', 'toolu_1', 'toolu_2', 'toolu_3'], []])
  expect(await drawnBy($, 'toolu_0')).toBe('●●●●●tool_call: Skill ×2 · Write ×1 · Bash ×1 · Read ×1')
  expect(await drawnBy($, 'toolu_4')).toBe('')
})

test('a compaction that fails still gives back what was kept', async ($, on) => {
  const session = serveSession($, on)
  const writes = recordKept(on)
  on('session.compact', () => {
    throw new Error('summary failed')
  })
  await session.startRun()
  await $.session.compact(compacting as never).catch(() => undefined)

  expect(writes).toEqual([['toolu_0', 'toolu_1', 'toolu_2', 'toolu_3'], []])
})

// MARK: Surfaces

test('leaves a surface that is not the terminal to the engine', async ($, on) => {
  engineRow(on)
  seedSlots(on, { toolu_1: { members: [{ tool: 'Bash', status: 'done' }] } })
  const ui = await mountRow($, BASH_ROW, 'desktop')
  expect(shown(await ui.drawn())).toBe('engine')
  expect(shown(await (await mountRow($, BASH_ROW)).drawn())).toBe('●tool_call: Bash ×1')
})

test('leaves tool rows to the engine while ctrl+o is open', async ($, on) => {
  seedSlots(on, { toolu_1: { members: [{ tool: 'Bash', status: 'done' }] } })
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['engine'] }))
  const mountOn = (component: 'UserMessage' | 'ToolUse' | 'ToolResult', props: object) =>
    $.ui.mount({ plugin: 'kogs-cc-ui', surface: 'terminal', component, props, viewport: { columns: 200, rows: 50 } } as never)
  const prompt = { text: 'find the costs', origin: { kind: 'composer' } }

  await (await mountOn('UserMessage', { ...prompt, isExpanded: true })).unmount()
  expect(shown(await (await mountOn('ToolUse', BASH_ROW)).drawn())).toBe('engine')

  await (await mountOn('UserMessage', { ...prompt, isExpanded: false })).unmount()
  expect(shown(await (await mountOn('ToolUse', BASH_ROW)).drawn())).toMatch(/^●tool_call: Bash/)
})

// MARK: ToolGroup

test('unfolds a group of reads and searches into one row per call', async ($, on) => {
  let isExpanded: boolean | undefined
  // Stands in for the engine beneath the mod, recording what it was asked to draw.
  on('ui.render', { component: 'ToolGroup' }, async ($, e) => {
    isExpanded = e.props.isExpanded
    const { Text } = $.ui.resolve(e)
    return Text({ children: ['engine'] })
  })
  await $.ui.mount({
    plugin: 'kogs-cc-ui',
    surface: 'terminal',
    component: 'ToolGroup',
    props: {
      calls: [{ tool: 'Read', input: { file_path: '/a.md' }, isRunning: false, isErrored: false, isInterrupted: false }],
      isActive: false,
      isExpanded: false,
    },
    viewport: { columns: 200, rows: 50 },
  })
  expect(isExpanded).toBe(true)
})

// MARK: ToolResult

test('hides the result block', async ($, on) => {
  engineRow(on)
  const ui = await $.ui.mount({
    plugin: 'kogs-cc-ui',
    surface: 'terminal',
    component: 'ToolResult',
    props: { tool_use_id: 'toolu_1', tool: 'Bash', output: BASH_ROW.output, isErrored: false },
    viewport: { columns: 200, rows: 50 },
  })
  expect(shown(await ui.drawn())).toBe('')
})
