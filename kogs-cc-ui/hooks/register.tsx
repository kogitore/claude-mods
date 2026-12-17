import type { Register } from 'claude-code'

import { layout, modelShort, register as registerAgentRows } from './agent-rows'
import { bandFor, clean } from './prompt-band'
import { noteExpanded, register as registerToolDots, runsOf, wrapCompact } from './tool-dots'

export { runsOf, modelShort, layout, clean }

export const register: Register = (on, options) => {
  registerToolDots(on, options)
  registerAgentRows(on, options)
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    noteExpanded($, e)
    const drawn = await next(e)
    const body = bandFor($, e) ?? drawn
    return wrapCompact($, e, body)
  })
}
