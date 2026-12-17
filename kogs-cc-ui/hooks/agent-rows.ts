import type { AgentInfo, Register } from 'claude-code'

// MARK: Colour

const BLUE = '137;180;250'
const SURFACE = '49;50;68'
const SUBTEXT = '166;173;200'
const MAUVE = '203;166;247'
const GREEN = '166;227;161'
const YELLOW = '249;226;175'
const RED = '243;139;168'
const CRUST = '17;17;27'

const LEFT = '\uE0B6'
const JOIN = '\uE0B0'
const RIGHT = '\uE0B4'

// An 8-digit group is the date only when a version stands before it. A greedy version would swallow it.
const MODEL_ID = /^claude-(fable|opus|sonnet|haiku)-(\d+(?:-\d+)*?)(?:-\d{8})?(?:\[[^\]]*\])?$/

type Row = { body: string; isHidden: boolean }
type Segment = { bg: string; fg: string; text: string }

function sgrFg(rgb: string): string {
  return `\x1b[38;2;${rgb}m`
}

function sgrBg(rgb: string): string {
  return `\x1b[48;2;${rgb}m`
}

// C0, DEL and C1 never reach a pill. The first line of `label` is taken before this runs.
function plainText(value: string | undefined): string {
  return (value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
}

// MARK: modelShort

export function modelShort(model: string): string {
  const match = MODEL_ID.exec(model)
  const family = match?.[1]
  const version = match?.[2]
  if (family === undefined || version === undefined) return model
  return `${family.charAt(0).toUpperCase()}${family.slice(1)} ${version.replace(/-/g, '.')}`
}

// MARK: Layout

function labelOf(agent: AgentInfo): string {
  const name = plainText(agent.name)
  const type = plainText(agent.type)
  const identity = name !== '' && name !== type ? `${name} (${type})` : name !== '' ? name : type
  const line = plainText(agent.label.split(/\r\n|[\n\r\u2028\u2029]/)[0]).trim()
  const detail = line !== '' ? line : plainText(agent.description).trim()
  const text = identity === '' ? detail : detail !== '' && detail !== name && detail !== type ? `${identity} · ${detail}` : identity
  const chars = [...text]
  return chars.length > 44 ? `${chars.slice(0, 43).join('')}…` : text
}

function tokensOf(count: number): string {
  if (count < 1000) return String(count)
  if (count < 1_000_000) return `${(count / 1000).toFixed(1)}k`
  return `${(count / 1_000_000).toFixed(1)}M`
}

function durationOf(elapsedMs: number): string {
  const seconds = Math.floor(elapsedMs / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (seconds < 3600) return `${minutes}m${String(seconds % 60).padStart(2, '0')}s`
  return `${Math.floor(seconds / 3600)}h${String(minutes % 60).padStart(2, '0')}m`
}

function contextOf(tokenCount: number, contextWindowSize: number): string {
  const pct = Math.min(100, Math.floor((tokenCount * 100) / contextWindowSize))
  const color = pct >= 75 ? RED : pct >= 50 ? YELLOW : GREEN
  const filled = Math.max(0, Math.min(5, Math.round((pct * 5) / 100)))
  const bar = `${'▰'.repeat(filled)}${'▱'.repeat(5 - filled)}`
  return `⬡ ${sgrFg(color)}${bar}${sgrFg(SUBTEXT)} ${pct}%`
}

function segmentsOf(agent: AgentInfo, nowMs: number): Segment[] {
  const waiting = agent.status === 'waiting'
  const segments: Segment[] = [{
    bg: waiting ? SURFACE : BLUE,
    fg: waiting ? SUBTEXT : CRUST,
    text: `⬢ ${labelOf(agent)}`,
  }]
  const model = plainText(agent.model)
  if (model !== '') segments.push({ bg: MAUVE, fg: CRUST, text: `◆ ${modelShort(model)}` })
  const contextWindowSize = agent.contextWindowSize
  if (typeof contextWindowSize === 'number' && contextWindowSize > 0) {
    segments.push({ bg: SURFACE, fg: SUBTEXT, text: contextOf(agent.tokenCount, contextWindowSize) })
  } else {
    segments.push({ bg: SURFACE, fg: SUBTEXT, text: `⬡ ${tokensOf(agent.tokenCount)}` })
  }
  if (nowMs >= agent.startTime) {
    segments.push({ bg: SURFACE, fg: SUBTEXT, text: `⧖ ${durationOf(nowMs - agent.startTime)}` })
  }
  return segments
}

function paint(segments: readonly Segment[], more: string): string {
  const first = segments[0]
  const last = segments[segments.length - 1]
  if (first === undefined || last === undefined) return more
  let out = sgrFg(first.bg) + LEFT
  let previous: Segment | undefined
  for (const segment of segments) {
    if (previous !== undefined) out += sgrFg(previous.bg) + sgrBg(segment.bg) + JOIN
    out += sgrBg(segment.bg) + sgrFg(segment.fg) + ` ${segment.text} `
    previous = segment
  }
  out += `\x1b[0m${sgrFg(last.bg)}${RIGHT}\x1b[0m`
  return more === '' ? out : `${out} ${more}`
}

function bodyOf(agent: AgentInfo, nowMs: number, more: string): string {
  return paint(segmentsOf(agent, nowMs), more)
}

// Active rows are the ones in `rowIds` whose status is running or waiting, oldest first.
export function layout(agents: readonly AgentInfo[], rowIds: readonly string[], nowMs: number): Record<string, Row> {
  const byId = new Map<string, AgentInfo>()
  for (const agent of agents) if (!byId.has(agent.id)) byId.set(agent.id, agent)

  const seen = new Set<string>()
  const active: AgentInfo[] = []
  for (const id of rowIds) {
    if (seen.has(id)) continue
    const agent = byId.get(id)
    if (agent === undefined || (agent.status !== 'running' && agent.status !== 'waiting')) continue
    seen.add(id)
    active.push(agent)
  }
  active.sort((a, b) => a.startTime - b.startTime || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  const shown = active.slice(0, 2)
  const shownIds = new Set(shown.map(agent => agent.id))
  const extra = active.length - shown.length
  const secondId = shown[1]?.id
  const rows: Record<string, Row> = {}
  for (const id of rowIds) {
    const agent = shownIds.has(id) ? byId.get(id) : undefined
    rows[id] = agent === undefined
      ? { body: '', isHidden: true }
      : { body: bodyOf(agent, nowMs, id === secondId && extra > 0 ? `+${extra} more` : ''), isHidden: false }
  }
  return rows
}

// MARK: Hook

// The last visible set this process answered with. A change asks every row again; one row cannot see the others.
let shownKey: string | undefined

function keyOf(rows: Record<string, Row>): string {
  return Object.entries(rows).flatMap(([id, row]) => row.isHidden ? [] : [id]).sort().join('\0')
}

export const register: Register = on => {
  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    let agents: AgentInfo[]
    try {
      agents = await $.agent.list()
    } catch {
      return next(e)
    }
    const rows = layout(agents, e.props.rowIds, Date.now())
    const key = keyOf(rows)
    if (key !== shownKey) {
      shownKey = key
      $.ui.invalidate('ui.render')
    }
    const row = rows[e.props.id] ?? { body: '', isHidden: true }
    return next({ ...e, props: { ...e.props, body: row.body, isHidden: row.isHidden } })
  })
}
