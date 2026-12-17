# kogs-cc-ui: spec

## Goal

Fewer mods. The three interface mods of this repo that Yeee uses (`tool-dots`, `agent-rows`, `prompt-band`) become one mod, `kogs-cc-ui`: `kogs` the brand, `cc` because it runs only in Claude Code, `ui` because it changes how things look and nothing else. Functional mods (the dispatcher board) stay separate. Each feature keeps its behaviour; the one new rule is how the two hooks on the person's prompt row compose. `glamour-dark` and `tool-lines` are upstream code, not ours, and stay as they are.

## Layout

```
kogs-cc-ui/
  .claude-plugin/plugin.json   name kogs-cc-ui, version 0.1.0, author kogitore, "types": "./types/index.d.ts"
  types/index.d.ts             the tool-dots contract, its PluginState key renamed to 'kogs-cc-ui'
  hooks/hooks.json             { "modules": ["./register.tsx"] }
  hooks/register.tsx           register, and re-exports runsOf, modelShort, layout, clean
  hooks/tool-dots.ts           from tool-dots/hooks/register.ts
  hooks/agent-rows.ts          from agent-rows/hooks/register.ts
  hooks/prompt-band.tsx        from prompt-band/hooks/register.tsx
  tests/                       the three suites, and the composition tests
  tsconfig.json                { "extends": "./.claude-plugin/types/tsconfig.json" }
```

- The folders `tool-dots/`, `agent-rows/` and `prompt-band/` are removed. Their marketplace entries are replaced by one entry `{ "name": "kogs-cc-ui", "source": "./kogs-cc-ui", "description": <plugin.json description> }`. The `glamour-dark` and `tool-lines` entries and folders do not change.
- Every `$.state` ref and every test that names the plugin `'tool-dots'`, `'agent-rows'` or `'prompt-band'` names `'kogs-cc-ui'`.
- The feature files keep their code. Changes are limited to: the plugin name, imports between files, and splitting each feature's `register` so `register.tsx` can compose the prompt row (below).

## Hooks of `kogs-cc-ui`

Every hook of the three old mods, with the same matcher and behaviour, except the two on `UserMessage` (tool-dots' and prompt-band's). Those become one hook, `on('ui.render', { component: 'UserMessage' }, hook)`, which for an event `e`:

1. When `e.props.origin.kind` is `composer` and `e.surface` is `terminal`: applies tool-dots' expanded-view rule as before (when `e.props.isExpanded` differs from the stored view, store it and call `$.ui.invalidate('ui.render')`).
2. Calls `await next(e)` exactly once, with `e` unchanged.
3. Takes `body`: the prompt-band band when the prompt-band rules (`docs/specs/prompt-band.md`, The hook, rules 2 and 3) draw one; else the result of `next(e)`.
4. When `e.props.origin.kind` is `composer` and tool-dots' compact rule holds (terminal and not the expanded view), answers tool-dots' wrapper around `body`: a column `Box` with `marginBottom` 1 whose one child is `body`. Else answers `body`.

So in the compact terminal view a typed prompt draws as: the band, one blank row, then the tool dots. In the expanded view, the band alone.

## Acceptance

Run from the repo root; paste the real output.

1. `claude plugin test ./kogs-cc-ui`: `0 fail`, and at least 19 + 11 + 5 + the composition tests `pass`.
2. `claude plugin validate ./kogs-cc-ui`: `Validation passed` (warnings allowed).
3. `jq -r '.plugins[].name' .claude-plugin/marketplace.json` prints exactly `glamour-dark`, `tool-lines`, `kogs-cc-ui`, in that order.
4. `ls tool-dots agent-rows prompt-band 2>&1 | grep -c 'No such file'` prints `3`.
5. `git diff <base> -- glamour-dark tool-lines` prints nothing.
6. `rg -n "'(tool-dots|agent-rows|prompt-band)'" kogs-cc-ui` prints nothing.
7. Commander only: type check against the engine's types, no error in `kogs-cc-ui/hooks` or `kogs-cc-ui/tests`.
8. Commander only, live: `claude --plugin-dir ./kogs-cc-ui`: tool runs draw as dots, a typed prompt draws as the band with one blank row under it in the compact view, ctrl+o expands the tool rows and the band stays, a subagent row draws as pills.

## Invariants

- States: the prompt-band states (no viewport, blank text, the engine cap), tool-dots' state before `session.start`, agent-rows when `$.agent.list()` throws: each as in its own spec or suite.
- Kept: every behaviour pinned by the three moved suites. A plugin beneath sees each `UserMessage` event once, unchanged.
- Repeated: the same event gives the same tree; a reload keeps `$.state` (now under `'kogs-cc-ui'`).
- Old data: `$.state` written under `'tool-dots'` by the old mod is not read; a session that switches mods starts its tool runs fresh. Accepted: `$.state` lasts one session.
- Input neighbours: composer and bridge prompts in the compact and the expanded view; a composer prompt the band passes through (blank, over the cap) still gets tool-dots' wrapper in the compact view; a bridge prompt gets the band and no wrapper.

## test_paths

- `kogs-cc-ui/tests/`

## Checks on test files

- `claude plugin test ./kogs-cc-ui`

## Scope

- Fence for the implementation: `kogs-cc-ui/` except `kogs-cc-ui/tests/`; removal of `tool-dots/`, `agent-rows/`, `prompt-band/`; `.claude-plugin/marketplace.json`. Not README, CHANGELOG or `docs/` (the commander writes those).
- Estimated size: about 450 lines moved, about 60 new; tests about 650 moved, about 80 new.
