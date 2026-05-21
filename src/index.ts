/**
 * KiwiFS Pi Extension — Entry Point
 *
 * Registers tools, commands, and event handlers for KiwiFS knowledge base
 * integration with the Pi coding agent.
 *
 * Install:
 *   Copy this directory to ~/.pi/agent/extensions/pi-kiwifs-extension/
 *   Or: pi -e /path/to/pi-kiwifs-extension/dist/index.js
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { KiwiFSClient } from "./api.js";
import { createTools } from "./tools.js";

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
    pi.registerTool({
      name: tool.name,
      label: tool.label,
      description: tool.description,
      parameters: tool.parameters,
      execute: tool.execute,
    });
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
      const action = args.trim().split(/\s+/)[0] ?? "status";

      switch (action) {
        case "status": {
          try {
            const tree = await client.tree();
            const pageCount = countFiles(tree, "pages/");
            const epCount = countFiles(tree, "episodes/");
            ctx.ui.notify(
              `🥝 KiwiFS connected to ${config.baseUrl}\n` +
                `Pages: ${pageCount} · Episodes: ${epCount} · Total files: ${countFiles(tree)}`,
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
          const results = await client.search(query, { limit: 5 });
          if (results.results.length === 0) {
            ctx.ui.notify(`No results for "${query}"`, "info");
          } else {
            const lines = results.results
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
          const tree = await client.tree();
          pi.sendMessage({
            customType: "kiwi-tree",
            content: formatTreeText(tree),
            display: true,
          });
          break;
        }

        case "analytics": {
          const a = await client.analytics();
          pi.sendMessage({
            customType: "kiwi-analytics",
            content:
              `📊 ${a.total_pages} pages · ${a.total_words.toLocaleString()} words\n` +
              `Orphans: ${a.health.orphans.count} · Broken links: ${a.health.broken_links.count} · ` +
              `No frontmatter: ${a.health.no_frontmatter.count}`,
            display: true,
          });
          break;
        }

        case "context": {
          const c = await client.context();
          pi.sendMessage({
            customType: "kiwi-context",
            content: `Loaded KiwiFS context (${c.schema.length + c.index.length + c.playbook.length} chars)`,
            display: true,
          });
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
              "kiwi_tree, kiwi_peek, kiwi_section, kiwi_backlinks,",
              "kiwi_context, kiwi_analytics, kiwi_write_page, kiwi_remember",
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
      await client.append(
        "log.md",
        `\n- ${date}: Pi agent session started`
      ).catch(() => {
        // Non-critical — don't block if server is down
      });
    }
  });
}

// ---------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------

interface TreeNode {
  path: string;
  name: string;
  isDir: boolean;
  size?: number;
  children?: TreeNode[];
}

function countFiles(node: TreeNode, prefix?: string): number {
  // If filtering by prefix, only count nodes under that path
  if (prefix) {
    if (!node.isDir) {
      return node.path.startsWith(prefix) ? 1 : 0;
    }
    let total = 0;
    for (const child of node.children ?? []) {
      total += countFiles(child, prefix);
    }
    return total;
  }

  if (!node.isDir) return 1;

  let total = 0;
  for (const child of node.children ?? []) {
    total += countFiles(child, prefix);
  }
  return total;
}

function formatTreeText(node: TreeNode, depth = 0): string {
  const indent = "  ".repeat(depth);
  const suffix = node.isDir ? "/" : "";
  const size = !node.isDir && node.size ? ` (${node.size}B)` : "";
  let out = `${indent}${node.name}${suffix}${size}\n`;
  for (const child of node.children ?? []) {
    out += formatTreeText(child, depth + 1);
  }
  return out;
}
