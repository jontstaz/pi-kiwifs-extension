# 🥝 Pi KiwiFS Extension

Full KiwiFS knowledge base integration for the [Pi coding agent](https://github.com/earendil-works/pi-coding-agent).

Gives Pi 12 tools and a `/kiwi` command to read, write, search, and navigate
your KiwiFS knowledge base — the same one used by Claude Code, Hermes, and
Claude Desktop.

## Features

### 12 LLM-Callable Tools

| Tool | Description | Tokens |
|------|-------------|--------|
| `kiwi_read` | Read full file content | ~2000+ |
| `kiwi_write` | Write/create/overwrite a file | ~50 |
| `kiwi_search` | Search the knowledge base | ~50/result |
| `kiwi_append` | Append to a file (e.g. log.md) | ~50 |
| `kiwi_tree` | List file tree | ~200 |
| `kiwi_peek` | Metadata without full content | ~200 |
| `kiwi_section` | Read one section by heading | ~500 |
| `kiwi_backlinks` | Pages that link to a file | ~100 |
| `kiwi_context` | Load playbook + schema + index | ~3000 |
| `kiwi_analytics` | Workspace health stats | ~500 |
| `kiwi_write_page` | Create page with auto frontmatter + logging | ~50 |
| `kiwi_remember` | Save episodic session note | ~50 |

### `/kiwi` Command

Quick actions from the Pi command bar:

- `/kiwi status` — Connection status and file counts
- `/kiwi search <query>` — Quick search
- `/kiwi tree` — Show file tree
- `/kiwi analytics` — Health and coverage stats
- `/kiwi context` — Load agent context
- `/kiwi help` — Available commands and tools

### Automatic Behaviors

- **System prompt injection** — LLM gets KiwiFS usage instructions automatically
- **Session logging** — Agent start is logged to `log.md`
- **Auto frontmatter** — `kiwi_write_page` generates YAML frontmatter

## Installation

### Option 1: Auto-discovered extension (recommended)

```bash
# Build first
cd ~/Projects/pi-kiwifs-extension
npm install
npm run build

# Link into Pi's extensions directory
mkdir -p ~/.pi/agent/extensions
ln -s ~/Projects/pi-kiwifs-extension ~/.pi/agent/extensions/pi-kiwifs-extension
```

Pi auto-discovers extensions in `~/.pi/agent/extensions/`. Restart Pi to load.

### Option 2: Temporary load (for testing)

```bash
cd ~/Projects/pi-kiwifs-extension
npm install && npm run build
pi -e dist/index.js
```

## Configuration

Set via environment variables or a `.env` file in the extension directory:

| Variable | Default | Description |
|----------|---------|-------------|
| `KIWIFS_URL` | `http://192.168.0.66:3333` | KiwiFS server URL |
| `KIWIFS_ACTOR` | `agent:pi` | Actor identity for provenance |

## Architecture

```
Pi Agent
  │
  ├── kiwi_read        ──┐
  ├── kiwi_write       ──┤
  ├── kiwi_search      ──┤
  ├── kiwi_append      ──┤
  ├── kiwi_tree        ──┤
  ├── kiwi_peek        ──┤──► KiwiFSClient ──► HTTP REST API
  ├── kiwi_section     ──┤                   dell4:3333
  ├── kiwi_backlinks   ──┤
  ├── kiwi_context     ──┤
  ├── kiwi_analytics   ──┤
  ├── kiwi_write_page  ──┤
  └── kiwi_remember    ──┘
  │
  ├── /kiwi command
  │
  └── Events:
      ├── before_agent_start → inject system prompt
      └── agent_start        → log session to log.md
```

## Usage Examples

Once installed, Pi's LLM can use KiwiFS tools naturally:

```
You: Search KiwiFS for authentication patterns
Pi: [calls kiwi_search("authentication")]
    Found 3 results:
    1. pages/auth-patterns.md (score: 3.2)
    ...

You: Create a page about the new caching strategy
Pi: [calls kiwi_write_page with title, tags, content]
    Written to pages/caching-strategy.md. Logged.
```

## Development

```bash
# Install dependencies
npm install

# Build
npm run build

# Watch for changes
npm run watch

# Clean
npm run clean
```

## File Structure

```
pi-kiwifs-extension/
├── package.json       # Extension manifest
├── tsconfig.json      # TypeScript config
├── README.md          # This file
└── src/
    ├── index.ts       # Extension entry point — registers tools/commands/events
    ├── api.ts         # KiwiFS REST API client
    └── tools.ts       # Tool definitions and implementations
```

## License

MIT
