# prompt-band: spec

## Goal

In a long Claude Code transcript full of tool rows, the person's own prompts are hard to find. `prompt-band` draws each prompt the person typed as a full-width Catppuccin Mocha band: a tinted row with a mauve `›` marker, and half a row of the same tint above and below it, made with half-block glyphs. Every other row keeps the engine's own drawing. The band idea comes from `cih1120/catppuccin-prose` (MIT); this mod is written fresh.

## Interface

`prompt-band/hooks/hooks.json` is `{ "modules": ["./register.tsx"] }`. `prompt-band/hooks/register.tsx` exports:

- `register`: one hook, `on('ui.render', { component: 'UserMessage' }, hook)`.
- `clean(text: string): string`: pure, the text the band draws (rules below).

The hook, for an event `e`:

1. It calls `await next(e)` exactly once, with `e` unchanged, on every event it receives, before it decides anything else. Plugins beneath it (for example `tool-dots`, which tracks `isExpanded` from this event) must keep seeing every `UserMessage` render.
2. When `e.surface` is not `terminal`, or `e.props.origin.kind` is neither `composer` nor `bridge`, or `clean(e.props.text)` has no character other than whitespace, or the band would pass the engine's cap of 100 000 characters of text in one rewrite (that is, `clean(e.props.text).length + 2 × columns + 1 > 100000`, lengths in UTF-16 code units): it answers the result of that `next(e)` unchanged.
3. Else it answers the band and drops the result of `next(e)`.

## The band

From `$.ui.resolve(e)`, a column `Box` with three children, in this order:

| Part | Drawn as |
|---|---|
| top edge | a `Box` of `height` 1 and `overflow` `hidden` holding one `Text` of `color` BAND whose text is `▄` repeated `columns` times |
| body | a row `Box` with `backgroundColor` BAND and `paddingRight` 1, holding: a `Box` of `width` 2 and `flexShrink` 0 with a `Text` `›` of `color` MAUVE and `backgroundColor` BAND; then a `Box` with `flexGrow` 1 and `flexShrink` 1 with one `Text` of `color` TEXT and `backgroundColor` BAND whose text is `clean(e.props.text)` |
| bottom edge | as the top edge, with `▀` |

- `columns` is `e.viewport.columns` when `e.viewport` is present and that number is a positive integer, else 120.
- Colours, Catppuccin Mocha: BAND `#45475a` (Surface 1), TEXT `#cdd6f4` (Text), MAUVE `#cba6f7` (Mauve).

## Rules of `clean`

Input class: any JS string, including empty strings, lone surrogates, CR, CRLF, tabs, ESC sequences, C1 bytes and text 100 000 characters long.

1. CRLF and a lone CR become LF.
2. A tab becomes two spaces.
3. Every other C0 character (`\x00`–`\x1f` except LF), DEL (`\x7f`) and every C1 character (`\x80`–`\x9f`) is removed. An ESC sequence loses its ESC byte; the printable characters after it stay.
4. Leading and trailing blank lines are removed: lines that are empty or only whitespace. The other lines are kept as they are, including their indentation and inner blank lines.
5. Nothing else changes: CJK, emoji and every other printable character pass through.

`clean` is idempotent: `clean(clean(x)) === clean(x)` for every string `x`.

## Acceptance

Run each from the repo root and paste the real output.

1. `claude plugin test ./prompt-band`: the summary shows `0 fail` and at least one `pass`.
2. `claude plugin validate ./prompt-band`: exit 0 and the line `Validation passed` (warnings allowed).
3. `jq -r '.plugins[] | select(.name=="prompt-band") | .source' .claude-plugin/marketplace.json` prints exactly `./prompt-band`, and the other four entries are unchanged.
4. `jq -r .version prompt-band/.claude-plugin/plugin.json` prints `0.1.0`.
5. `claude plugin test ./tool-dots` and `claude plugin test ./agent-rows`: each `0 fail` (unchanged mods stay green).
6. Commander only: a type check with the engine's types (`tsc` against the `claude-code.d.ts` that the engine writes, strict, `noUncheckedIndexedAccess`) reports no error in `hooks/` or `tests/`.
7. Commander only, live: `claude --plugin-dir ./prompt-band` with `tool-dots` also enabled. A typed prompt draws as the band. ctrl+o still expands and collapses the tool rows of `tool-dots`.

## Invariants

- States: an event with no `viewport`; `viewport.columns` 0, negative or fractional; an empty or whitespace-only text. Each is covered by a rule above. The test kit's `$.ui.mount` refuses a negative or fractional `columns`, so tests reach only absent, 0 and positive integers; the module still applies the fallback to the others.
- Engine cap: a text at the boundary (`length + 2 × columns + 1` equal to 100000) draws the band; one code unit more passes through. Chosen: pass through, so the engine draws such a prompt as it would without the mod. The alternative, cutting the text so the band fits, was not taken: it would hide part of what the person sent.
- Kept: a plugin beneath sees each event once, unchanged, on every surface and every origin. Non-terminal surfaces and other origins get exactly the result of `next(e)`.
- Repeated: the same event gives the same tree. `clean` is idempotent.
- Old data: a message stored before origin stamps arrives as `unclassified` and keeps the engine's drawing.
- Input neighbours: CRLF, a lone CR, tabs, ESC and CSI sequences, C1 bytes, leading and trailing blank lines, inner blank lines, CJK and emoji, a 100 000-character text.

## test_paths

- `prompt-band/tests/`

## Checks on test files

- `claude plugin test ./prompt-band` (the runner type-checks nothing; no format or lint command applies)

## Scope

- Fence for the implementation: `prompt-band/hooks/**`, `prompt-band/.claude-plugin/plugin.json`, `prompt-band/tsconfig.json`, `.claude-plugin/marketplace.json`. Nothing else; the other mods are not touched.
- `prompt-band/tsconfig.json` is `{ "extends": "./.claude-plugin/types/tsconfig.json" }`, as in `agent-rows`.
- `plugin.json` gets `"version": "0.1.0"` and `"author": { "name": "kogitore" }`. `marketplace.json` gets one entry appended: `{ "name": "prompt-band", "source": "./prompt-band", "description": <the plugin.json description> }`.
- Estimated size: module about 80 lines, tests about 150.
