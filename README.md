# claude-mods

Make your claude code look and feel better. Easier to read so you miss fewer things. 

| Mod | What it does |
| --- | --- |
| `glamour-dark` | Draws the model's text replies with [glamour](https://github.com/charmbracelet/glamour)'s default dark style |
| `tool-lines` | Draws each tool call as one compact `tool_call: Tool(input) - meta` line and hides its result block |
| `tool-dots` | Collapses each run of consecutive tool calls (no reply text in between) into one line, `●●●●● tool_call: Bash ×3 · Read ×2`: one dot per call, colored by state, and no arguments or paths |
| `agent-rows` | Draws each running subagent's row in the agent list as Catppuccin Mocha Powerline pills (`⬢ name (type) · task  ◆ model  ⬡ context  ⧖ elapsed`), shows the two oldest and folds the rest into `+N more`. Replaces the deprecated `subagentStatusLine` setting; needs a Nerd Font |

> This is a fork of [Tickloop/claude-mods](https://github.com/Tickloop/claude-mods) that adds `tool-dots`. `tool-dots` and `tool-lines` both draw tool rows, so enable only one of them.

## Installation

Add this repo as a plugin marketplace, then install the mods you want:

```sh
claude plugin marketplace add kogitore/claude-mods
claude plugin install glamour-dark@claude-mods
claude plugin install tool-dots@claude-mods
```

Or do the same from inside a session with `/plugin marketplace add kogitore/claude-mods`, then pick the mods from `/plugin`. Run `/reload-plugins` to apply them without restarting.

To pick up a new release (a mod's `version` in its `plugin.json` changed):

```sh
claude plugin marketplace update claude-mods
claude plugin update glamour-dark@claude-mods
```

Then run `/reload-plugins` in any open session to switch to the new version.

## Development

Clone the repo, then start Claude Code from its root with both mods loaded:

```sh
claude --plugin-dir ./glamour-dark --plugin-dir ./tool-lines
```

`--plugin-dir` loads a mod for that session only. To load them every time, add an alias to your shell config (`~/.zshrc` or `~/.bashrc`), pointing at where you cloned the repo:

```sh
alias claude='command claude --plugin-dir ~/path/to/claude-mods/glamour-dark --plugin-dir ~/path/to/claude-mods/tool-lines'
```
