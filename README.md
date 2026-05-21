# 🥝 Pi KiwiFS Extension

Full KiwiFS knowledge base integration for the [Pi coding agent](https://github.com/earendil-works/pi-coding-agent).

Gives Pi 13 tools and a `/kiwi` command to read, write, search, and navigate
your KiwiFS knowledge base.

## Features

### 13 LLM-Callable Tools

| Tool | Description |
|------|-------------|
| `kiwi_read` | Read full file content |
| `kiwi_write` | Write/create/overwrite a file |
| `kiwi_search` | BM25 full-text search |
| `kiwi_append` | Append to a file (e.g. log.md) |
| `kiwi_tree` | List file tree |
| `kiwi_toc` | Get heading outline for a file |
| `kiwi_backlinks` | Pages that link to a file |
| `kiwi_graph` | Full wiki-link knowledge graph |
| `kiwi_context` | Load playbook + schema + index |
| `kiwi_analytics` | Workspace health overview |
| `kiwi_health_check` | Per-page health analysis |
| `kiwi_write_page` | Create page with auto frontmatter + logging |
| `kiwi_remember` | Save episodic session note |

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
cd /path/to/pi-kiwifs-extension
npm install
npm run build

# Symlink into Pi's extensions directory
mkdir -p ~/.pi/agent/extensions
ln -s /path/to/pi-kiwifs-extension ~/.pi/agent/extensions/pi-kiwifs-extension
```

Pi auto-discovers extensions in `~/.pi/agent/extensions/`. The `pi.extensions` field
in `package.json` points to `dist/index.js`. Restart Pi to load.

### Option 2: Temporary load (for testing)

```bash
cd /path/to/pi-kiwifs-extension
npm install && npm run build
pi -e dist/index.js
```

## Configuration

Set via environment variables (e.g. in `~/.zshrc`):

| Variable | Default | Description |
|----------|---------|-------------|
| `KIWIFS_URL` | `http://192.168.0.66:3333` | KiwiFS server URL |
| `KIWIFS_ACTOR` | `agent:pi` | Actor identity for provenance |

## Development

```bash
npm install
npm run build    # Compile TypeScript
npm run watch    # Watch for changes
npm run clean    # Remove dist/
```

## File Structure

```
pi-kiwifs-extension/
├── package.json       # Extension manifest with pi.extensions entry
├── tsconfig.json      # TypeScript config
├── README.md
└── src/
    ├── index.ts       # Extension entry point — registers tools/commands/events
    ├── api.ts         # KiwiFS REST API client
    └── tools.ts       # Tool definitions and implementations
```

## License

MIT
