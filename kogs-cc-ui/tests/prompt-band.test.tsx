import { expect, test, type Engine } from 'claude-code/testing'
import type { On, PromptOrigin, RenderElement, RenderSurface } from 'claude-code'

const B = '#45475a'
const M = '#cba6f7'
const T = '#cdd6f4'
const composer = { kind: 'composer' } as const
const origins: PromptOrigin[] = [
  composer, { kind: 'bridge' }, { kind: 'sdk' }, { kind: 'task-notification' },
  { kind: 'scheduled-trigger' }, { kind: 'peer' }, { kind: 'peer-send-message' },
  { kind: 'projects-relay' }, { kind: 'channel', server: 'test' },
  { kind: 'coordinator' }, { kind: 'observer' }, { kind: 'observer-activity' },
  { kind: 'auto-continuation' }, { kind: 'unclassified' }, { kind: 'slack-ping' },
  { kind: 'plugin', name: 'test', asUser: true },
]

function beneath(on: On) {
  const events: unknown[] = []
  let result: RenderElement | undefined
  on('ui.render', { component: 'UserMessage' }, ($, e) => {
    const { surface, component, requestId, viewport, props } = e
    events.push({ surface, component, requestId, viewport, props })
    result = $.ui.resolve(e).Text({ children: ['beneath ' + requestId] })
    return result
  })
  return { events, result: () => result }
}

function mount($: Engine, text: string, origin: PromptOrigin = composer,
  surface: RenderSurface = 'terminal', columns?: number, isExpanded = false) {
  return $.ui.mount({
    plugin: 'kogs-cc-ui', component: 'UserMessage', surface, requestId: 'message-1',
    props: { origin, text, isExpanded, onScreen: null },
    ...(columns === undefined ? {} : { viewport: { columns, rows: 24 } }),
  })
}

function children(node: unknown, type: string, props: Record<string, unknown>, count: number) {
  expect(node).toMatchObject({ type })
  const el = node as { props?: Record<string, unknown>; children?: unknown[] }
  if (Object.keys(props).length) expect(el.props).toMatchObject(props)
  expect(el.children).toHaveLength(count)
  return el.children!
}

function compactBody(tree: RenderElement) {
  return children(tree, 'Box', { flexDirection: 'column', marginBottom: 1 }, 1)[0]
}

function band(tree: unknown, text: string, width: number) {
  const [top, body, bottom] = children(tree, 'Box', { flexDirection: 'column' }, 3)
  for (const [edge, glyph] of [[top, '▄'], [bottom, '▀']] as const) {
    const [leaf] = children(edge, 'Box', { height: 1, overflow: 'hidden' }, 1)
    expect(children(leaf, 'Text', { color: B }, 1)).toEqual([glyph.repeat(width)])
  }
  const [marker, content] = children(body, 'Box', { backgroundColor: B, paddingRight: 1 }, 2)
  expect((body as { props: { flexDirection?: string } }).props.flexDirection ?? 'row').toBe('row')
  const [arrow] = children(marker, 'Box', { width: 2, flexShrink: 0 }, 1)
  const [label] = children(content, 'Box', { flexGrow: 1, flexShrink: 1 }, 1)
  expect(children(arrow, 'Text', { color: M, backgroundColor: B }, 1)).toEqual(['›'])
  expect(children(label, 'Text', { color: T, backgroundColor: B }, 1)).toEqual([text])
}

test('each surface and origin forwards once and selects the exact drawing', { timeoutMs: 30000 }, async ($, on) => {
  const host = beneath(on)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const origin of origins) {
      const text = '  原文\r\n\t🙂  '
      const isExpanded = origins.indexOf(origin) % 2 === 0
      if (surface === 'terminal' && origin.kind === 'composer')
        await (await mount($, text, origin, surface, 19, isExpanded)).unmount()
      host.events.length = 0
      const ui = await mount($, text, origin, surface, 19, isExpanded)
      try {
        const drawn = await ui.drawn()
        expect(host.events).toEqual([{
          surface, component: 'UserMessage', requestId: 'message-1',
          viewport: { columns: 19, rows: 24 }, props: { origin, text, isExpanded, onScreen: null },
        }])
        if (surface === 'terminal' && (origin.kind === 'composer' || origin.kind === 'bridge')) {
          band(drawn, '  原文\n  🙂  ', 19)
        } else {
          expect(drawn).toMatchObject(host.result()!)
        }
      } finally { await ui.unmount() }
    }
  }
})

test('both edges follow viewport width and redraw is stable', async ($, on) => {
  const host = beneath(on)
  for (const [columns, width] of [[undefined, 120], [0, 120], [1, 1], [123, 123]] as const) {
    host.events.length = 0
    const ui = await mount($, 'x', composer, 'terminal', columns)
    try {
      const first = await ui.drawn()
      band(compactBody(first), 'x', width)
      expect(host.events).toHaveLength(1)
      await ui.redraw()
      expect(await ui.drawn()).toEqual(first)
      expect(host.events).toEqual([host.events[0], host.events[0]])
    } finally { await ui.unmount() }
  }
})

async function checkClean($: Engine, host: ReturnType<typeof beneath>, input: string, expected: string) {
  host.events.length = 0
  const ui = await mount($, input, composer, 'terminal', 7)
  try {
    const tree = compactBody(await ui.drawn())
    expect(host.events).toHaveLength(1)
    if (expected === '') expect(tree).toMatchObject(host.result()!)
    else band(tree, expected, 7)
  } finally { await ui.unmount() }
}

test('clean preserves content and passes through blank results', async ($, on) => {
  const host = beneath(on)
  let controls = ''
  for (let n = 0; n <= 159; n++) {
    if ((n < 32 && ![9, 10, 13].includes(n)) || n >= 127) controls += String.fromCharCode(n)
  }
  for (const [input, expected] of [
    ['a\r\nb\rc\n\td', 'a\nb\nc\n  d'],
    ['a' + controls + 'b\x1b[31m紅\x9b0m', 'ab[31m紅0m'],
    ['\u2003\n\r\n  甲 \n \t \n🙂  \r\n\t', '  甲 \n    \n🙂  '],
    ['\ud800A\udfff中e\u0301🙂', '\uFFFDA\uFFFD中e\u0301🙂'],
    ['', ''], ['\u2003\t\r\n ', ''], ['\x00\x1b\x85', ''],
  ] as const) await checkClean($, host, input, expected)
})

test('draws the whole text at the engine cap and passes through above it', async ($, on) => {
  const host = beneath(on)
  const atLimit = 'a'.repeat(99983) + '🙂'
  await checkClean($, host, atLimit, atLimit)
  await checkClean($, host, atLimit + '尾', '')
  await checkClean($, host, 'a'.repeat(99999) + '尾', '')
})

test('clean is idempotent on generated UTF-16 strings (seed 72063)', { timeoutMs: 30000 }, async ($, on) => {
  const host = beneath(on)
  let state = 72063
  function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state >>> 8
  }
  const tokens = ['\r\n', '\r', '\n', '\t', '\x1b[36m', '\x00', '\x9b', '漢', '🙂', '\ud800', ' ']
  async function cleaned(input: string) {
    const ui = await mount($, input, composer, 'terminal', 7)
    try {
      const tree = compactBody(await ui.drawn())
      if (!/[^\s\x00-\x1f\x7f-\x9f]/u.test(input)) {
        expect(tree).toMatchObject(host.result()!)
        return ''
      }
      const [, body] = children(tree, 'Box', {}, 3)
      const [, content] = children(body, 'Box', {}, 2)
      const [leaf] = children(content, 'Box', {}, 1)
      const [output] = children(leaf, 'Text', {}, 1)
      expect(typeof output).toBe('string')
      return output as string
    } finally { await ui.unmount() }
  }
  for (let i = 0; i < 48; i++) {
    let input = ''
    const length = next() % 64
    for (let j = 0; j < length; j++) {
      const index = next() % (tokens.length + 1)
      input += tokens[index] ?? String.fromCharCode(next() % 65536)
    }
    const once = await cleaned(input)
    expect(await cleaned(once)).toBe(once)
  }
})

for (const isExpanded of [false, true]) {
  for (const origin of [composer, { kind: 'bridge' }] as const) {
    const view = isExpanded ? 'expanded' : 'compact'
    test(`${view} ${origin.kind} forwards once and draws the band`, async ($, on) => {
      const host = beneath(on)
      await (await mount($, 'set view', composer, 'terminal', 7, isExpanded)).unmount()
      host.events.length = 0
      const text = '\n\tHello🙂\r\n'
      const ui = await mount($, text, origin, 'terminal', 7, isExpanded)
      try {
        const drawn = await ui.drawn()
        expect(host.events).toEqual([{
          surface: 'terminal', component: 'UserMessage', requestId: 'message-1',
          viewport: { columns: 7, rows: 24 }, props: { origin, text, isExpanded, onScreen: null },
        }])
        const body = origin.kind === 'composer' && !isExpanded ? compactBody(drawn) : drawn
        band(body, '  Hello🙂', 7)
        expect((body as { props?: { marginBottom?: number } }).props?.marginBottom ?? 0).toBe(0)
      } finally { await ui.unmount() }
    })
  }
}

for (const [name, text] of [['blank', ' \t\r\n'], ['over cap', 'a'.repeat(99986)]] as const) {
  test(`compact composer wraps the beneath result for ${name}`, async ($, on) => {
    const host = beneath(on)
    const ui = await mount($, text, composer, 'terminal', 7)
    try {
      const body = compactBody(await ui.drawn())
      expect(host.events).toEqual([{
        surface: 'terminal', component: 'UserMessage', requestId: 'message-1',
        viewport: { columns: 7, rows: 24 }, props: { origin: composer, text, isExpanded: false, onScreen: null },
      }])
      expect(body).toMatchObject(host.result()!)
    } finally { await ui.unmount() }
  })
}

test('only a terminal composer view change invalidates ui.render', async ($, on) => {
  const invalidations: string[] = []
  on('ui.invalidate', (_$, e, next) => { invalidations.push(e.event); return next(e) })
  beneath(on)
  async function draw(origin: PromptOrigin, surface: RenderSurface, expanded: boolean) {
    const ui = await mount($, 'view', origin, surface, 7, expanded)
    try { await ui.drawn() } finally { await ui.unmount() }
  }
  await draw(composer, 'terminal', false)
  invalidations.length = 0
  await draw({ kind: 'bridge' }, 'terminal', true)
  await draw(composer, 'desktop', true)
  expect(invalidations).toEqual([])
  await draw(composer, 'terminal', true)
  expect(invalidations).toEqual(['ui.render'])
  await draw(composer, 'terminal', true)
  await draw({ kind: 'bridge' }, 'terminal', false)
  expect(invalidations).toEqual(['ui.render'])
  await draw(composer, 'terminal', false)
  expect(invalidations).toEqual(['ui.render', 'ui.render'])
})
