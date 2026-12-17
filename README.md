# claude-mods

Make your claude code look and feel better. Easier to read so you miss fewer things. 

| Mod | What it does |
| --- | --- |
| `glamour-dark` | Draws the model's text replies with [glamour](https://github.com/charmbracelet/glamour)'s default dark style |
| `tool-lines` | Draws each tool call as one compact `tool_call: Tool(input) - meta` line and hides its result block |
| `kogs-cc-ui` | Kogitore's interface mod for the terminal, three features in one: **tool dots** collapse each run of consecutive tool calls into one line, `●●●●● tool_call: Bash ×3 · Read ×2`, one dot per call colored by state; **agent rows** draw each running subagent's row as Catppuccin Mocha Powerline pills (`⬢ name (type) · task  ◆ model  ⬡ context  ⧖ elapsed`), the two oldest shown and the rest folded into `+N more` (needs a Nerd Font); **prompt band** draws each prompt you type as a Catppuccin band with half-block edges, so your turns stand out from the replies |

> This is a fork of [Tickloop/claude-mods](https://github.com/Tickloop/claude-mods) that adds `kogs-cc-ui`. Its tool dots and `tool-lines` both draw tool rows, so enable only one of them. The prompt band borrows its look from [cih1120/catppuccin-prose](https://github.com/cih1120/catppuccin-prose) (MIT).
>
> `kogs-cc-ui` replaces the earlier `tool-dots` and `agent-rows` mods. If you installed them, uninstall them before you install `kogs-cc-ui`: `claude plugin uninstall tool-dots@claude-mods` and `claude plugin uninstall agent-rows@claude-mods`.

## Installation

Add this repo as a plugin marketplace, then install the mods you want:

```sh
claude plugin marketplace add kogitore/claude-mods
claude plugin install glamour-dark@claude-mods
claude plugin install kogs-cc-ui@claude-mods
```

Or do the same from inside a session with `/plugin marketplace add kogitore/claude-mods`, then pick the mods from `/plugin`. Run `/reload-plugins` to apply them without restarting.

To pick up a new release (a mod's `version` in its `plugin.json` changed):

```sh
claude plugin marketplace update claude-mods
claude plugin update glamour-dark@claude-mods
```

Then run `/reload-plugins` in any open session to switch to the new version.

## Development

Clone the repo, then start Claude Code from its root with the mods loaded:

```sh
claude --plugin-dir ./glamour-dark --plugin-dir ./kogs-cc-ui
```

`--plugin-dir` loads a mod for that session only. To load them every time, add an alias to your shell config (`~/.zshrc` or `~/.bashrc`), pointing at where you cloned the repo:

```sh
alias claude='command claude --plugin-dir ~/path/to/claude-mods/glamour-dark --plugin-dir ~/path/to/claude-mods/kogs-cc-ui'
```

Run a mod's tests with `claude plugin test ./kogs-cc-ui`.
