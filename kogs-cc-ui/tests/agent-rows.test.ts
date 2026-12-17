import type { AgentInfo, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import * as mod from '../hooks/register'

type Layout = (agents: AgentInfo[], ids: string[], now: number) => Record<string, { body: string; isHidden: boolean }>
const api = mod as unknown as { layout?: Layout; modelShort?: (model: string) => string }
const now = 10_000_000
const agent = (id: string, patch: Partial<AgentInfo> = {}): AgentInfo => ({
  id, name: id, type: 'worker', label: '', description: '', status: 'running',
  kind: 'local_agent', taskStatus: 'running', startTime: now, cwd: '/',
  tokenCount: 0, tokenSamples: [], hasRow: true, ...patch,
})
function layout(agents: AgentInfo[], ids: string[], at = now) {
  expect(typeof api.layout).toBe('function')
  return api.layout!(agents, ids, at)
}
const sgr = /\x1b\[[0-9;:]*m/g
const plain = (body: string) => body.replace(sgr, '')
const text = (body: string) => plain(body).replace(/[\uE0B0\uE0B4\uE0B6]/g, ' ').trim()
const hidden = { body: '', isHidden: true }
const body = (patch: Partial<AgentInfo>) => layout([agent('a', patch)], ['a']).a!.body
function parts(raw: string, ...expected: string[]) {
  const s = text(raw)
  let end = 0
  for (const part of expected) {
    const i = s.indexOf(part, end)
    expect(i).toBeGreaterThanOrEqual(end)
    if (end) expect(s.slice(end, i)).toMatch(/\s/)
    end = i + part.length
  }
}
test('selection, tie, more and determinism', () => {
  const agents = [
    agent('z', { startTime: now - 10 }), agent('b', { status: 'waiting' }),
    agent('a'), agent('c'), agent('outside', { startTime: 0 }),
    ...(['idle', 'pending', 'completed', 'failed', 'killed'] as const).map(status => agent(status, { status, startTime: 0 })),
  ]
  const ids = ['c', 'b', 'a', 'z', 'idle', 'pending', 'completed', 'failed', 'killed', 'missing']
  const r = layout(agents, ids)
  expect(Object.keys(r).sort()).toEqual([...ids].sort())
  for (const id of ids.filter(id => id !== 'z' && id !== 'a')) expect(r[id]).toEqual(hidden)
  for (const id of ['z', 'a']) {
    expect(r[id]!.isHidden).toBe(false)
    expect(r[id]!.body.length).toBeGreaterThan(0)
  }
  expect(text(r.a!.body)).toMatch(/\+2 more$/)
  expect(text(r.z!.body)).not.toContain('more')
  expect(layout(agents, ids)).toEqual(r)
})
test('empty inputs and waiting visible without more', () => {
  expect(layout([], [])).toEqual({})
  expect(layout([], ['missing'])).toEqual({ missing: hidden })
  expect(layout([agent('a')], [])).toEqual({})
  const r = layout([agent('a', { status: 'waiting' }), agent('b')], ['a', 'b'])
  for (const id of ['a', 'b']) {
    expect(r[id]!.isHidden).toBe(false)
    expect(text(r[id]!.body)).not.toContain('more')
  }
})
test('ordered body, context floors and rounds', () => {
  parts(body({ name: 'Ada', label: '  task\nignored', model: 'claude-opus-5-5[1m]', tokenCount: 599, contextWindowSize: 1000, startTime: now - 65_999 }),
    '⬢ Ada (worker) · task', '◆ Opus 5.5', '⬡ ▰▰▰▱▱ 59%', '⧖ 1m05s')
  for (const [count, expected] of [[0, '▱▱▱▱▱ 0%'], [100, '▰▱▱▱▱ 10%'], [1200, '▰▰▰▰▰ 100%']] as const)
    expect(text(body({ tokenCount: count, contextWindowSize: 1000 }))).toContain('⬡ ' + expected)
})
test('token and duration formatting, optional fields', () => {
  for (const [count, expected] of [[999, '999'], [1000, '1.0k'], [12345, '12.3k'], [1200000, '1.2M']] as const)
    for (const contextWindowSize of [undefined, 0]) {
      const s = text(body({ tokenCount: count, contextWindowSize, model: '', startTime: now + 1 }))
      expect(s).toMatch(new RegExp('⬡ ' + expected.replace('.', '\\.') + '$'))
      expect(s).not.toContain('◆')
      expect(s).not.toContain('⧖')
    }
  for (const [ms, expected] of [[0, '0s'], [59999, '59s'], [60000, '1m00s'], [3599999, '59m59s'], [3600000, '1h00m'], [3900000, '1h05m']] as const)
    expect(text(body({ startTime: now - ms }))).toMatch(new RegExp('⧖ ' + expected + '$'))
})
test('identity and detail fallbacks, Unicode truncation', () => {
  for (const [patch, expected] of [
    [{ name: '', label: 'detail' }, 'worker · detail'],
    [{ name: 'worker', label: 'worker' }, 'worker'],
    [{ name: 'a', label: 'a' }, 'a (worker)'],
    [{ name: 'a', label: 'worker' }, 'a (worker)'],
    [{ name: '', type: '', label: 'detail' }, 'detail'],
    [{ label: ' \nignored', description: 'fallback' }, 'a (worker) · fallback'],
    [{ name: '', type: '', label: '😀'.repeat(45) }, '😀'.repeat(43) + '…'],
    [{ name: '', type: '', label: '😀'.repeat(44) }, '😀'.repeat(44)],
  ] as [Partial<AgentInfo>, string][]) {
    const s = text(body(patch))
    expect(s.startsWith('⬢ ' + expected)).toBe(true)
    expect(s.slice(('⬢ ' + expected).length).trim().startsWith('⬡ ')).toBe(true)
  }
})
test('truecolor roles and thresholds', () => {
  const running = body({ model: 'x', tokenCount: 49, contextWindowSize: 100 })
  expect(running).toContain('48;2;137;180;250')
  expect(running).toContain('48;2;203;166;247')
  for (const [pct, rgb] of [[49, '166;227;161'], [50, '249;226;175'], [74, '249;226;175'], [75, '243;139;168']] as const)
    expect(body({ tokenCount: pct, contextWindowSize: 100 })).toContain('38;2;' + rgb)
  const waiting = body({ status: 'waiting' })
  expect(waiting).toContain('48;2;49;50;68')
  expect(waiting).toContain('38;2;166;173;200')
})
test('control characters removed before display', () => {
  const ctl = '\x00\x07\x1b\x7f\x85\x9b'
  const raw = body({ name: 'a' + ctl, type: 'worker' + ctl, label: 'task' + ctl + '\nignored', model: 'custom' + ctl })
  expect(plain(raw)).not.toMatch(/[\x00-\x1f\x7f-\x9f]/)
  parts(raw, '⬢ a (worker) · task', '◆ custom')
  expect(plain(raw)).not.toContain('ignored')
  const fallback = body({ label: '', description: 'fallback' + ctl })
  expect(plain(fallback)).not.toMatch(/[\x00-\x1f\x7f-\x9f]/)
  expect(text(fallback)).toContain('· fallback')
})
test('modelShort families, dates, tags, nonmatches', () => {
  expect(typeof api.modelShort).toBe('function')
  for (const [input, expected] of [
    ['claude-haiku-4-5-20251001', 'Haiku 4.5'],
    ['claude-opus-5-5[1m]', 'Opus 5.5'],
    ['claude-sonnet-4-6-20260101[1m]', 'Sonnet 4.6'],
    ['claude-fable-5', 'Fable 5'],
    ['gpt-5', 'gpt-5'], ['claude-other-4', 'claude-other-4'],
    ['claude-opus-latest', 'claude-opus-latest'],
  ] as const) expect(api.modelShort!(input)).toBe(expected)
})

type Props = AgentInfo & { rowIds: string[]; body?: string; isHidden: boolean }
function host(on: On, list: () => AgentInfo[]) {
  const seen: Props[] = []
  const invalidations: string[] = []
  let reads = 0
  on('agent.list', () => { reads++; return { value: list() } as never })
  on('ui.invalidate', (_$, e, next) => { invalidations.push(e.event); return next(e) })
  on('ui.render', { component: 'AgentRow' }, ($, e) => {
    seen.push({ ...e.props })
    return $.ui.resolve(e).Text({ children: ['engine'] })
  })
  return { seen, invalidations, reads: () => reads }
}
async function mount($: Engine, h: ReturnType<typeof host>, props: Props, surface: 'terminal' | 'desktop' | 'vscode' | 'mobile' = 'terminal') {
  const start = h.seen.length
  await (await $.ui.mount({ plugin: 'kogs-cc-ui', component: 'AgentRow', surface, props, viewport: { columns: 200, rows: 50 } })).drawn()
  const answer = h.seen.slice(start).filter(p => p.id === props.id).pop()
  expect(answer !== undefined).toBe(true)
  return answer!
}
test('hook overwrites both props, uses list and passes nonterminal through', async ($, on) => {
  const live = agent('a', { name: 'listed', startTime: Date.now() - 1000 })
  const h = host(on, () => [live])
  const stale = { ...agent('a'), rowIds: ['a'], body: 'old', isHidden: true }
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    expect(await mount($, h, stale, surface)).toEqual(stale)
  }
  expect(h.reads()).toBe(0)
  expect(h.invalidations).toEqual([])
  const visible = await mount($, h, stale)
  expect(visible.isHidden).toBe(false)
  expect(text(visible.body!)).toContain('⬢ listed (worker)')
  const absent = await mount($, h, { ...agent('b'), rowIds: ['a', 'b'], body: 'old', isHidden: false })
  expect(absent.body).toBe('')
  expect(absent.isHidden).toBe(true)
})
test('hook list failure passes through, recovery replaces old data', async ($, on) => {
  let fail = true
  const live = agent('a')
  const h = host(on, () => { if (fail) throw new Error('list'); return [live] })
  const stale = { ...live, rowIds: ['a'], body: 'old', isHidden: true }
  expect(await mount($, h, stale)).toEqual(stale)
  expect(h.reads()).toBeGreaterThan(0)
  fail = false
  expect((await mount($, h, stale)).isHidden).toBe(false)
})
test('hook invalidates once on changed visible set, not order or body', async ($, on) => {
  let agents = [agent('a'), agent('b'), agent('c')]
  const h = host(on, () => agents)
  const props = { ...agents[0]!, rowIds: ['a', 'b', 'c'], body: 'old', isHidden: true }
  expect((await mount($, h, props)).isHidden).toBe(false)
  const baseline = h.invalidations.length
  agents = [agent('b', { startTime: now - 1, label: 'new' }), agent('a'), agent('c')]
  await mount($, h, props)
  expect(h.invalidations.length).toBe(baseline)
  agents = [agent('b'), agent('c')]
  expect((await mount($, h, props)).isHidden).toBe(true)
  expect(h.invalidations.slice(baseline)).toEqual(['ui.render'])
  await mount($, h, props)
  expect(h.invalidations.slice(baseline)).toEqual(['ui.render'])
})
