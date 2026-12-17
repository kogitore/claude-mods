# Changelog

Notable changes to the mods in this repo. Each mod carries its own `version` in its `plugin.json`; the marketplace offers an update only when that number changes, so bump it with the entry here.

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## kogs-cc-ui 0.1.0 - 2026-12-17

### Added
- `kogs-cc-ui`: one interface mod that holds tool dots, agent rows and a new prompt band. The band draws each prompt you type or send from another device as a Catppuccin band with half-block edges; its look is borrowed from cih1120/catppuccin-prose (MIT). In the compact view the band sits above the tool dots with one blank row between them.

### Removed
- `tool-dots` and `agent-rows` as separate mods: their behaviour moved into `kogs-cc-ui` unchanged. Uninstall them before you install `kogs-cc-ui`. Tool runs kept by the old mod in an open session are not carried over.

## agent-rows 0.1.0 - 2026-12-05

### Added
- `agent-rows`: draws each running or waiting subagent's row in the terminal's agent list as Powerline pills (identity and task, model, context gauge or token count, elapsed time), shows the two oldest and ends the second with `+N more`, hides the rest. Takes the place of the deprecated `subagentStatusLine` setting.

## tool-dots 0.1.1 - 2026-10-14

### Fixed
- `tool-dots`: a compaction no longer counts the calls it kept in two lines or folds the calls made after it into a line above its rows; kept calls stay in their old run and the first call after the compaction leads a new one.

## tool-dots 0.1.0 - 2026-10-13

### Added
- `tool-dots`: collapses each run of consecutive tool calls into one line (`●●●●● tool_call: Bash ×3 · Read ×2`), one dot per call colored by state, no arguments or paths (c07d1cd).

### Changed
- Marketplace owner is kogitore (5773da1).

## glamour-dark 0.1.0, tool-lines 0.1.0 - 2026-10-08

### Added
- Plugin marketplace so the mods install without cloning (bf42fa1); README notes that updates follow each mod's `plugin.json` version (d1674fb).
- `glamour-dark` and `tool-lines`, forked from Tickloop/claude-mods; `tool-lines` caps the subject length of tool rows (86e97bf).
