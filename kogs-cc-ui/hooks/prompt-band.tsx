import type { Register } from 'claude-code'

const BAND = '#45475a'
const TEXT = '#cdd6f4'
const MAUVE = '#cba6f7'

function isBlank(line: string): boolean {
  return /^\s*$/u.test(line)
}

export function clean(text: string): string {
  const units: string[] = []
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code === 13) {
      if (text.charCodeAt(i + 1) === 10) i++
      units.push('\n')
    } else if (code === 9) {
      units.push('  ')
    } else if (code === 10 || code > 0x1f && (code < 0x7f || code > 0x9f)) {
      units.push(code === 10 ? '\n' : text.charAt(i))
    }
  }
  const lines = units.join('').split('\n')
  let start = 0
  let end = lines.length
  while (start < end && isBlank(lines[start] ?? '')) start++
  while (end > start && isBlank(lines[end - 1] ?? '')) end--
  return lines.slice(start, end).join('\n')
}

function columnsOf(columns: number | undefined): number {
  return columns !== undefined && Number.isInteger(columns) && columns > 0 ? columns : 120
}

export const register: Register = on => {
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const drawn = await next(e)
    const text = clean(e.props.text)
    const columns = columnsOf(e.viewport?.columns)
    if (e.surface !== 'terminal' || (e.props.origin.kind !== 'composer' && e.props.origin.kind !== 'bridge') || isBlank(text) || text.length + 2 * columns + 1 > 100000) {
      return drawn
    }
    const { Box, Text } = $.ui.resolve(e)
    const edge = (glyph: string) => Box({
      height: 1,
      overflow: 'hidden',
      children: [Text({ color: BAND, children: [glyph.repeat(columns)] })],
    })
    return Box({
      flexDirection: 'column',
      children: [
        edge('▄'),
        Box({
          flexDirection: 'row',
          backgroundColor: BAND,
          paddingRight: 1,
          children: [
            Box({
              width: 2,
              flexShrink: 0,
              children: [Text({ color: MAUVE, backgroundColor: BAND, children: ['›'] })],
            }),
            Box({
              flexGrow: 1,
              flexShrink: 1,
              children: [Text({ color: TEXT, backgroundColor: BAND, children: [text] })],
            }),
          ],
        }),
        edge('▀'),
      ],
    })
  })
}
