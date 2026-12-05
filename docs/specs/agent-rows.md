# agent-rows: spec

## Goal

Claude Code deprecates the `subagentStatusLine` setting in favour of mods. `agent-rows` is the mod that takes its place: it draws each running subagent's row in the terminal's agent list as Catppuccin Mocha Powerline pills, shows at most two such rows, and hides the rest. The look and the rules below are those of the command it replaces, ported to the `AgentRow` render site.

## Interface

`agent-rows/hooks/register.ts` exports:

- `register`: one hook, `on('ui.render', { component: 'AgentRow' }, hook)`.
- `layout(agents: AgentInfo[], rowIds: string[], nowMs: number): Record<string, { body: string; isHidden: boolean }>`: pure. One entry for each id in `rowIds`, and no other.
- `modelShort(model: string): string`: pure.

The hook:

1. On a surface other than `terminal`, it answers `next(e)` with `e` unchanged.
2. Else it reads `await $.agent.list()`, calls `layout(list, e.props.rowIds, Date.now())`, and answers `next(e)` with `e.props.body` and `e.props.isHidden` both replaced by the entry for `e.props.id`. It sets both every time, whatever values arrived.
3. When `$.agent.list()` throws, it answers `next(e)` with `e` unchanged.
4. Freshness: the mod keeps the set of visible ids it last answered with. When `layout` gives a different visible set, it calls `$.ui.invalidate('ui.render')` once, so the other rows are asked again. When the set is the same, it does not call it.

## Rules of `layout`

**Which rows show.** An agent is active when its id is in `rowIds` and its `status` is `running` or `waiting`. Active agents are ordered by `startTime` ascending, then `id` ascending. The first 2 are visible. Every other id in `rowIds` (active past the first 2, any other status, or absent from `agents`) gets `{ body: '', isHidden: true }`. A visible agent gets `isHidden: false` and a non-empty `body`.

**More.** When more than 2 agents are active, the body of the second visible row ends with `+<n> more`, where n is the count of active agents that are not visible.

**Body.** With every SGR sequence (`ESC [ … m`) removed, a visible row's body holds these parts in this order, each separated by at least one space:

| Part | Text | Shown when |
|---|---|---|
| identity | `⬢ ` + the label, cut to 44 characters (code points) with the 44th being `…` when longer | always |
| model | `◆ ` + `modelShort(model)` | `model` is a non-empty string |
| context | `⬡ ` + a 5-cell bar of `▰` and `▱` + ` <pct>%`, where pct = min(100, floor(tokenCount × 100 / contextWindowSize)) and the filled cells are round(pct × 5 / 100) | `contextWindowSize` > 0 |
| tokens | `⬡ ` + tokenCount as `<n>` below 1000, `<x.y>k` below 1 000 000, `<x.y>M` above | `contextWindowSize` absent or 0 |
| duration | `⧖ ` + elapsed seconds s = floor((nowMs − startTime) / 1000) as `<s>s` below 60, `<m>m<ss>s` below 3600, `<h>h<mm>m` above | nowMs ≥ startTime |

The label: identity is `<name> (<type>)` when `name` is non-empty and differs from `type`, else `name`, else `type`. Detail is the first line of `label`, trimmed; when that is empty, `description`. When detail is non-empty and differs from both `name` and `type`, the label is identity + ` · ` + detail. When identity is empty, the label is detail.

**Colours.** Truecolor SGR, Catppuccin Mocha: identity pill background blue `137;180;250` for `running`, dim surface `49;50;68` with subtext `166;173;200` for `waiting`; model pill mauve `203;166;247`; the context bar's foreground green `166;227;161` below 50 %, yellow `249;226;175` from 50 %, red `243;139;168` from 75 %. A row opens with the left cap U+E0B6, pills join with U+E0B0, and the row closes with the right cap U+E0B4, as Powerline does. The exact glyph bytes and spacing are not tested.

**Safety.** Every string taken from an agent loses C0 (`\x00`–`\x1f`), DEL and C1 (`\x80`–`\x9f`) characters before it is used, after the first line of `label` is taken. A body contains no escape sequence other than SGR, and no line break.

**`modelShort`.** For an id `claude-<family>-<version>[-<YYYYMMDD>][<[tag]>]` with family one of fable, opus, sonnet, haiku and version made of digits and dashes: `<Family> <version with dashes as dots>`, the date and the bracket tag dropped. `claude-haiku-4-5-20251001` → `Haiku 4.5`; `claude-opus-5-5[1m]` → `Opus 5.5`. Any other id comes back unchanged.

## Acceptance

Run from the repo root; paste the real output of each.

1. `claude plugin test ./agent-rows` → last summary line `0 fail`, at least one `pass`.
2. `claude plugin test ./tool-dots` → `0 fail` (unchanged mod stays green).
3. `claude plugin validate ./agent-rows` → exit 0 and no error line.
4. `.claude-plugin/marketplace.json` lists `agent-rows` with `"source": "./agent-rows"`: `jq -r '.plugins[].name' .claude-plugin/marketplace.json | grep -c '^agent-rows$'` → `1`.
5. Commander only, live: with the mod enabled and `subagentStatusLine` removed, three subagents running at once show two pill rows, the second ending `+1 more`; colours draw.

## Invariants

- States: empty `agents`, empty `rowIds`, `$.agent.list()` throwing, an id in `rowIds` absent from `agents`: each covered by a rule above.
- Kept: `tool-dots` and `tool-lines` unchanged; non-terminal surfaces get the engine's own row.
- Repeated: the same inputs give the same `layout` result; no `invalidate` call when the visible set does not change.
- Old data: `body` and `isHidden` that arrive pre-filled by a still-set `subagentStatusLine` are replaced.
- Input neighbours: empty `name`; `name` equal to `type`; `label` with line breaks or escape bytes; `contextWindowSize` 0 or absent; `startTime` later than nowMs; a model id with a bracket tag; a non-claude model id; ties on `startTime`.

## Scope

- `test_paths`: `agent-rows/tests/**`.
- Fence for the implementation: `agent-rows/hooks/**`, `agent-rows/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`. Nothing else.
- Estimated size: module about 200 lines, tests about 250.
