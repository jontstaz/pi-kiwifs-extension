/**
 * KiwiFS Pi Extension — Entry Point
 *
 * Registers tools, commands, and event handlers for KiwiFS knowledge base
 * integration with the Pi coding agent.
 *
 * Install:
 *   Symlink this directory to ~/.pi/agent/extensions/pi-kiwifs-extension/
 *   Or: pi -e /path/to/pi-kiwifs-extension/dist/index.js
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { KiwiFSClient } from "./api.js";
import { createTools, type ToolDef } from "./tools.js";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const DEFAULT_BASE_URL = "http://192.168.0.66:3333";
const DEFAULT_ACTOR = "agent:pi";

interface ExtensionConfig {
  baseUrl: string;
  actor: string;
}

function loadConfig(): ExtensionConfig {
  return {
    baseUrl: process.env.KIWIFS_URL ?? DEFAULT_BASE_URL,
    actor: process.env.KIWIFS_ACTOR ?? DEFAULT_ACTOR,
  };
}

// ---------------------------------------------------------------------------
// Extension
// ---------------------------------------------------------------------------

export default function kiwiFSExtension(pi: ExtensionAPI) {
  const config = loadConfig();
  const client = new KiwiFSClient({
    baseUrl: config.baseUrl,
    actor: config.actor,
  });

  const tools = createTools(client);

  // -----------------------------------------------------------------------
  // Register all tools
  // -----------------------------------------------------------------------

  const toolList = Object.values(tools);

  for (const tool of toolList) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const def: any = {
      name: tool.name,
      label: tool.label,
      description: tool.description,
      parameters: tool.parameters,
      execute: tool.execute,
    };
    if (tool.promptSnippet) def.promptSnippet = tool.promptSnippet;
    if (tool.promptGuidelines) def.promptGuidelines = tool.promptGuidelines;
    pi.registerTool(def);
  }

  // -----------------------------------------------------------------------
  // Commands
  // -----------------------------------------------------------------------

  pi.registerCommand("kiwi", {
    description: "KiwiFS knowledge base — status and quick actions",
    getArgumentCompletions(prefix: string) {
      const actions = [
        "status",
        "search",
        "tree",
        "analytics",
        "context",
        "help",
      ];
      const filtered = actions.filter((a) => a.startsWith(prefix));
      return filtered.map((a) => ({ value: a, label: a }));
    },
    handler: async (args: string, ctx) => {
      const parts = args.trim().split(/\s+/);
      const action = parts[0] ?? "status";

      switch (action) {
        case "status": {
          try {
            const root = await client.tree();
            const pageCount = countByPrefix(root, "pages/");
            const epCount = countByPrefix(root, "episodes/");
            const total = countFiles(root);
            ctx.ui.notify(
              `🥝 KiwiFS connected to ${config.baseUrl}\n` +
                `Pages: ${pageCount} · Episodes: ${epCount} · Total files: ${total}`,
              "info"
            );
          } catch (err) {
            ctx.ui.notify(
              `🥝 KiwiFS: connection failed — ${err instanceof Error ? err.message : err}`,
              "error"
            );
          }
          break;
        }

        case "search": {
          const query = args.trim().slice("search".length).trim();
          if (!query) {
            ctx.ui.notify("Usage: /kiwi search <query>", "info");
            break;
          }
          const resp = await client.search(query, { limit: 5 });
          if (resp.results.length === 0) {
            ctx.ui.notify(`No results for "${query}"`, "info");
          } else {
            const lines = resp.results
              .slice(0, 5)
              .map(
                (r, i) =>
                  `${i + 1}. ${r.path} (score: ${r.score.toFixed(2)})`
              );
            pi.sendMessage({
              customType: "kiwi-search",
              content: `Search results for "${query}":\n${lines.join("\n")}`,
              display: true,
            });
          }
          break;
        }

        case "tree": {
          try {
            const root = await client.tree();
            pi.sendMessage({
              customType: "kiwi-tree",
              content: formatTreeText(root, 0),
              display: true,
            });
          } catch (err) {
            ctx.ui.notify(
              `Failed: ${err instanceof Error ? err.message : err}`,
              "error"
            );
          }
          break;
        }

        case "analytics": {
          try {
            const a = await client.analytics();
            pi.sendMessage({
              customType: "kiwi-analytics",
              content:
                `📊 ${a.total_pages} pages · ${a.total_words.toLocaleString()} words · Coverage: ${a.coverage.avg_links_per_page.toFixed(1)} avg links\n` +
                `Orphans: ${a.health.orphans.count} · Broken: ${a.health.broken_links.count} · Stale: ${a.health.stale.count}`,
              display: true,
            });
          } catch (err) {
            ctx.ui.notify(
              `Failed: ${err instanceof Error ? err.message : err}`,
              "error"
            );
          }
          break;
        }

        case "context": {
          try {
            const c = await client.context();
            pi.sendMessage({
              customType: "kiwi-context",
              content: `Loaded KiwiFS context (${c.schema.length + c.index.length + c.playbook.length + c.rules.length} chars)`,
              display: true,
            });
          } catch (err) {
            ctx.ui.notify(
              `Failed: ${err instanceof Error ? err.message : err}`,
              "error"
            );
          }
          break;
        }

        case "help":
        default: {
          pi.sendMessage({
            customType: "kiwi-help",
            content: [
              "🥝 KiwiFS Extension Commands:",
              "",
              "/kiwi status     — Connection status and file counts",
              "/kiwi search <q> — Quick search the knowledge base",
              "/kiwi tree       — Show file tree",
              "/kiwi analytics  — Health and coverage stats",
              "/kiwi context    — Load agent playbook + schema + index",
              "/kiwi help       — This message",
              "",
              "LLM Tools: kiwi_read, kiwi_write, kiwi_search, kiwi_append,",
              "kiwi_tree, kiwi_peek, kiwi_section, kiwi_toc,",
              "kiwi_backlinks, kiwi_graph, kiwi_context, kiwi_analytics,",
              "kiwi_health_check, kiwi_write_page, kiwi_remember",
              "",
              `Server: ${config.baseUrl}`,
              `Actor: ${config.actor}`,
            ].join("\n"),
            display: true,
          });
          break;
        }
      }
    },
  });

  // -----------------------------------------------------------------------
  // System prompt injection — orient the LLM on KiwiFS
  // -----------------------------------------------------------------------

  pi.on("before_agent_start", async (_event, _ctx) => {
    return {
      systemPrompt:
        "You have access to a KiwiFS knowledge base via tools. " +
        "Use kiwi_context to load the playbook and schema, then " +
        "kiwi_search before creating pages. " +
        "Always update log.md after writes. " +
        "Use [[wikilinks]] for cross-references. " +
        "One concept per page. Split pages over 300 lines.",
    };
  });

  // -----------------------------------------------------------------------
  // Session start — log the session
  // -----------------------------------------------------------------------

  let sessionLogged = false;

  pi.on("session_start", async (_event, _ctx) => {
    sessionLogged = false;
  });

  pi.on("agent_start", async (_event, _ctx) => {
    if (!sessionLogged) {
      sessionLogged = true;
      const date = new Date().toISOString().slice(0, 10);
      await client
        .append("log.md", `\n- ${date}: Pi agent session started`)
        .catch(() => {
          // Non-critical — don't block if server is down
        });
    }
  });
}

// ---------------------------------------------------------------------------
// Helpers — tree is a single root node with children[]
// ---------------------------------------------------------------------------

interface TreeNode {
  path: string;
  name: string;
  isDir: boolean;
  size?: number;
  children?: TreeNode[];
}

function countFiles(node: TreeNode): number {
  let total = 0;
  if (!node.isDir) {
    total = 1;
  }
  for (const child of node.children ?? []) {
    total += countFiles(child);
  }
  return total;
}

function countByPrefix(node: TreeNode, prefix: string): number {
  let total = 0;
  if (!node.isDir && node.path.startsWith(prefix)) {
    total = 1;
  }
  for (const child of node.children ?? []) {
    total += countByPrefix(child, prefix);
  }
  return total;
}

function formatTreeText(node: TreeNode, depth: number): string {
  const indent = "  ".repeat(depth);
  const suffix = node.isDir ? "/" : "";
  const size =
    !node.isDir && node.size ? ` (${formatBytes(node.size)})` : "";
  let out = `${indent}${node.name}${suffix}${size}\n`;
  for (const child of node.children ?? []) {
    out += formatTreeText(child, depth + 1);
  }
  return out;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
