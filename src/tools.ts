/**
 * Pi tool definitions for KiwiFS.
 *
 * Every tool wraps a KiwiFS REST API call and returns a result the Pi LLM
 * can reason about. Response shapes match the actual running KiwiFS instance.
 */
import type { KiwiFSClient } from "./api.js";

// ---------------------------------------------------------------------------
// Tool type (loose for Pi compatibility)
// ---------------------------------------------------------------------------

export interface ToolDef {
  name: string;
  label: string;
  description: string;
  promptSnippet?: string;
  promptGuidelines?: string[];
  parameters: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  execute: (id: string, params: any, signal: AbortSignal) => Promise<any>;
}

export function createTools(client: KiwiFSClient): Record<string, ToolDef> {
  return {
    // -------------------------------------------------------------------
    // Core read/write
    // -------------------------------------------------------------------

    kiwi_read: {
      name: "kiwi_read",
      label: "KiwiFS Read",
      description:
        "Read the full content of a file from the KiwiFS knowledge base. Returns raw markdown.",
      promptSnippet: "Read a file from KiwiFS knowledge base",
      promptGuidelines: [
        "Use kiwi_read to fetch full file content from KiwiFS. Use kiwi_search to find files first.",
      ],
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description:
              "File path relative to workspace root (e.g. 'pages/auth.md')",
          },
        },
        required: ["path"],
      },
      async execute(
        _id: string,
        params: { path: string },
        _signal: AbortSignal
      ) {
        try {
          const result = await client.read(params.path);
          return ok(result.content);
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_write: {
      name: "kiwi_write",
      label: "KiwiFS Write",
      description:
        "Write (create or overwrite) a file in the KiwiFS knowledge base. Creates a git commit.",
      promptSnippet: "Write a file to KiwiFS knowledge base",
      promptGuidelines: [
        "Use kiwi_write for raw file writes. Use kiwi_write_page for pages with auto-generated frontmatter.",
      ],
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Destination path" },
          content: {
            type: "string",
            description: "Full markdown content",
          },
          provenance: {
            type: "string",
            description: "Provenance marker (e.g. 'run:42')",
          },
        },
        required: ["path", "content"],
      },
      async execute(
        _id: string,
        params: { path: string; content: string; provenance?: string },
        _signal: AbortSignal
      ) {
        try {
          const result = await client.write(params.path, params.content, {
            provenance: params.provenance,
          });
          return ok(`Written to ${result.path} (etag: ${result.etag})`);
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_search: {
      name: "kiwi_search",
      label: "KiwiFS Search",
      description:
        "Search the KiwiFS knowledge base using BM25 full-text search. Always search before creating pages.",
      promptSnippet: "Search KiwiFS knowledge base",
      promptGuidelines: [
        "Use kiwi_search before creating new pages to check if the topic already exists.",
      ],
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "Search query. Supports AND, OR, NOT, and phrase matching.",
          },
          limit: { type: "number", description: "Max results (default 10)" },
        },
        required: ["query"],
      },
      async execute(
        _id: string,
        params: { query: string; limit?: number },
        _signal: AbortSignal
      ) {
        try {
          const resp = await client.search(params.query, {
            limit: params.limit ?? 10,
          });
          if (resp.results.length === 0) {
            return ok(`No results for "${params.query}".`);
          }
          const lines = resp.results.map(
            (r, i) =>
              `${i + 1}. **${r.path}** (score: ${r.score.toFixed(2)})` +
              (r.snippet ? `\n   > ${stripMarks(r.snippet)}` : "")
          );
          return ok(
            `Found ${resp.results.length} results for "${params.query}":\n\n${lines.join("\n\n")}`
          );
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_append: {
      name: "kiwi_append",
      label: "KiwiFS Append",
      description:
        "Append text to an existing file without reading it first. Primarily for log.md.",
      promptSnippet: "Append to a KiwiFS file",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File to append to" },
          content: {
            type: "string",
            description: "Markdown text to append",
          },
          separator: {
            type: "string",
            description:
              "String between existing and new content (default: newline)",
          },
        },
        required: ["path", "content"],
      },
      async execute(
        _id: string,
        params: { path: string; content: string; separator?: string },
        _signal: AbortSignal
      ) {
        try {
          const result = await client.append(params.path, params.content, {
            separator: params.separator,
          });
          return ok(`Appended to ${result.path} (etag: ${result.etag})`);
        } catch (err) {
          return fail(err);
        }
      },
    },

    // -------------------------------------------------------------------
    // Navigation & structure
    // -------------------------------------------------------------------

    kiwi_tree: {
      name: "kiwi_tree",
      label: "KiwiFS Tree",
      description: "List the file tree of the KiwiFS workspace.",
      promptSnippet: "List KiwiFS file tree",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Subdirectory to list (default: root)",
          },
        },
      },
      async execute(
        _id: string,
        params: { path?: string },
        _signal: AbortSignal
      ) {
        try {
          const root = await client.tree(params.path);
          return ok(formatTree(root, 0));
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_peek: {
      name: "kiwi_peek",
      label: "KiwiFS Peek",
      description:
        "Peek at a file without full content. Returns title, snippet, headings, links, word count.",
      promptSnippet: "Peek at KiwiFS file metadata",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File to peek at" },
        },
        required: ["path"],
      },
      async execute(
        _id: string,
        params: { path: string },
        _signal: AbortSignal
      ) {
        try {
          const p = await client.peek(params.path);
          const tags = (p.frontmatter.tags as string[]) ?? [];
          const status = (p.frontmatter.status as string) ?? "none";
          return ok(
            [
              `**${p.title}** (${p.word_count} words)`,
              `> ${p.snippet}`,
              ``,
              `Headings: ${p.headings.join(" → ")}`,
              `Links in: ${p.links_in.length} · Links out: ${p.links_out.length}`,
              `Tags: ${tags.join(", ") || "none"}`,
              `Status: ${status}`,
            ].join("\n")
          );
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_section: {
      name: "kiwi_section",
      label: "KiwiFS Section",
      description: "Read a specific section of a file by heading.",
      promptSnippet: "Read a section of a KiwiFS file by heading",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File path" },
          heading: { type: "string", description: "Heading text" },
        },
        required: ["path", "heading"],
      },
      async execute(
        _id: string,
        params: { path: string; heading: string },
        _signal: AbortSignal
      ) {
        try {
          const s = await client.section(params.path, params.heading);
          return ok(
            `## ${s.heading} (lines ${s.line_start}–${s.line_end})\n\n${s.content}`
          );
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_toc: {
      name: "kiwi_toc",
      label: "KiwiFS Table of Contents",
      description:
        "Get the heading outline for a file. Shows structure without reading full content.",
      promptSnippet: "Get heading outline of a KiwiFS file",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File path" },
        },
        required: ["path"],
      },
      async execute(
        _id: string,
        params: { path: string },
        _signal: AbortSignal
      ) {
        try {
          const entries = await client.toc(params.path);
          const lines = entries.map(
            (e) =>
              `${"  ".repeat(e.level - 1)}${"#".repeat(e.level)} ${e.text}`
          );
          return ok(`TOC for ${params.path}:\n${lines.join("\n")}`);
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_backlinks: {
      name: "kiwi_backlinks",
      label: "KiwiFS Backlinks",
      description:
        "Get pages that link to a given file via [[wikilinks]].",
      promptSnippet: "Check backlinks for a KiwiFS page",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "File to check backlinks for",
          },
        },
        required: ["path"],
      },
      async execute(
        _id: string,
        params: { path: string },
        _signal: AbortSignal
      ) {
        try {
          const bl = await client.backlinks(params.path);
          if (bl.backlinks.length === 0) {
            return ok(`No backlinks to ${params.path}.`);
          }
          const lines = bl.backlinks.map(
            (b) =>
              `- ${b.path} (${b.count} link${b.count > 1 ? "s" : ""})`
          );
          return ok(
            `Backlinks to ${params.path}:\n${lines.join("\n")}`
          );
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_graph: {
      name: "kiwi_graph",
      label: "KiwiFS Graph",
      description:
        "Get the full wiki-link knowledge graph (nodes and edges).",
      promptSnippet: "Show KiwiFS knowledge graph",
      parameters: { type: "object", properties: {} },
      async execute(
        _id: string,
        _params: Record<string, unknown>,
        _signal: AbortSignal
      ) {
        try {
          const g = await client.graph();
          const nodeLines = g.nodes.map(
            (n) => `  ${n.id} (${n.title}, group: ${n.group})`
          );
          const edgeLines = g.edges.map(
            (e) => `  ${e.source} → ${e.target}`
          );
          return ok(
            `Knowledge graph: ${g.nodes.length} nodes, ${g.edges.length} edges\n\nNodes:\n${nodeLines.join("\n")}\n\nEdges:\n${edgeLines.join("\n")}`
          );
        } catch (err) {
          return fail(err);
        }
      },
    },

    // -------------------------------------------------------------------
    // Analytics & health
    // -------------------------------------------------------------------

    kiwi_context: {
      name: "kiwi_context",
      label: "KiwiFS Context",
      description:
        "Load agent context: playbook, schema, index, rules. Call at session start to orient the LLM.",
      promptSnippet: "Load KiwiFS agent context (playbook + schema + index)",
      promptGuidelines: [
        "Call kiwi_context at the start of a session to load playbook rules and schema before writing.",
      ],
      parameters: { type: "object", properties: {} },
      async execute(
        _id: string,
        _params: Record<string, unknown>,
        _signal: AbortSignal
      ) {
        try {
          const ctx = await client.context();
          return ok(
            [
              "# KiwiFS Context",
              "",
              "## Schema",
              ctx.schema.slice(0, 2000),
              "",
              "## Index",
              ctx.index.slice(0, 2000),
              "",
              "## Playbook (summary)",
              ctx.playbook.slice(0, 3000),
              "",
              "## Rules",
              ctx.rules.slice(0, 1000),
            ].join("\n")
          );
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_analytics: {
      name: "kiwi_analytics",
      label: "KiwiFS Analytics",
      description:
        "Get workspace health overview: total pages, orphans, broken links, coverage stats.",
      promptSnippet: "Show KiwiFS workspace health stats",
      parameters: { type: "object", properties: {} },
      async execute(
        _id: string,
        _params: Record<string, unknown>,
        _signal: AbortSignal
      ) {
        try {
          const a = await client.analytics();
          const topUpdated = (a.top_updated ?? [])
            .slice(0, 5)
            .map((r) => `  - ${r.path} (${r.updated_at})`)
            .join("\n");
          return ok(
            [
              `# KiwiFS Analytics`,
              ``,
              `**Total pages:** ${a.total_pages} · **Words:** ${a.total_words.toLocaleString()}`,
              ``,
              `## Health`,
              ...Object.entries(a.health).map(
                ([key, val]) =>
                  `- ${key}: ${val.count} ${val.count > 0 ? `(${val.paths.slice(0, 3).join(", ")})` : "✅"}`
              ),
              ``,
              `## Coverage`,
              `- Pages with links: ${a.coverage.pages_with_links}`,
              `- Pages without links: ${a.coverage.pages_without_links}`,
              `- Avg links per page: ${a.coverage.avg_links_per_page.toFixed(2)}`,
              ``,
              `## Recently updated`,
              topUpdated || "  (none)",
            ].join("\n")
          );
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_health_check: {
      name: "kiwi_health_check",
      label: "KiwiFS Health Check",
      description:
        "Analyze the health of a single page — word count, links, backlinks, issues.",
      promptSnippet: "Check health of a KiwiFS page",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File to check" },
        },
        required: ["path"],
      },
      async execute(
        _id: string,
        params: { path: string },
        _signal: AbortSignal
      ) {
        try {
          const h = await client.healthCheck(params.path);
          const issues =
            h.issues.length > 0
              ? h.issues
                  .map((i) => `  - [${i.type}] ${i.message}`)
                  .join("\n")
              : "  ✅ No issues";
          return ok(
            [
              `Health check for ${h.path}:`,
              `  Words: ${h.word_count} · Links: ${h.link_count} · Backlinks: ${h.backlink_count}`,
              `  Days since update: ${h.days_since_update.toFixed(1)}`,
              ``,
              `Issues:`,
              issues,
            ].join("\n")
          );
        } catch (err) {
          return fail(err);
        }
      },
    },

    // -------------------------------------------------------------------
    // High-level helpers
    // -------------------------------------------------------------------

    kiwi_write_page: {
      name: "kiwi_write_page",
      label: "KiwiFS Write Page",
      description:
        "Create/update a knowledge page with auto frontmatter and logging. Writes to pages/<slug>.md.",
      promptSnippet: "Create a KiwiFS knowledge page with frontmatter",
      promptGuidelines: [
        "Use kiwi_write_page instead of kiwi_write when creating knowledge pages — it handles frontmatter and logging automatically.",
      ],
      parameters: {
        type: "object",
        properties: {
          slug: {
            type: "string",
            description: "Page slug → pages/<slug>.md",
          },
          content: { type: "string", description: "Markdown body" },
          title: { type: "string", description: "Page title" },
          tags: {
            type: "array",
            items: { type: "string" },
            description: "Tags",
          },
          status: {
            type: "string",
            description: "active, draft, review, deprecated",
          },
          description: { type: "string", description: "One-line summary" },
        },
        required: ["slug", "content", "title"],
      },
      async execute(
        _id: string,
        params: {
          slug: string;
          content: string;
          title: string;
          tags?: string[];
          status?: string;
          description?: string;
        },
        _signal: AbortSignal
      ) {
        try {
          const result = await client.writePage(params.slug, params.content, {
            title: params.title,
            tags: params.tags,
            status: params.status,
            description: params.description,
          });
          return ok(
            `Page written to pages/${params.slug}.md (etag: ${result.etag}). Logged to log.md.`
          );
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_remember: {
      name: "kiwi_remember",
      label: "KiwiFS Remember",
      description:
        "Save an episodic session note to episodes/<id>.md for later consolidation.",
      promptSnippet: "Save an episodic note to KiwiFS",
      parameters: {
        type: "object",
        properties: {
          episode_id: {
            type: "string",
            description: "Unique episode ID",
          },
          content: { type: "string", description: "Markdown body" },
          session_id: { type: "string", description: "Session grouping" },
          tags: { type: "array", items: { type: "string" } },
          confidence: { type: "number", description: "0.0–1.0" },
        },
        required: ["episode_id", "content"],
      },
      async execute(
        _id: string,
        params: {
          episode_id: string;
          content: string;
          session_id?: string;
          tags?: string[];
          confidence?: number;
        },
        _signal: AbortSignal
      ) {
        try {
          const result = await client.writeEpisode(
            params.episode_id,
            params.content,
            {
              sessionId: params.session_id,
              tags: params.tags,
              confidence: params.confidence,
            }
          );
          return ok(
            `Episode saved to episodes/${params.episode_id}.md (etag: ${result.etag}). Logged.`
          );
        } catch (err) {
          return fail(err);
        }
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function ok(text: string) {
  return { content: [{ type: "text" as const, text }], details: {} };
}

function fail(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    content: [
      { type: "text" as const, text: `❌ KiwiFS error: ${message}` },
    ],
    details: { isError: true },
  };
}

function stripMarks(s: string): string {
  return s.replace(/<\/?mark>/g, "");
}

// Tree: single root node with children
function formatTree(
  node: {
    name: string;
    isDir: boolean;
    size?: number;
    children?: Array<{
      name: string;
      isDir: boolean;
      size?: number;
      children?: unknown[];
    }>;
  },
  depth: number
): string {
  const indent = "  ".repeat(depth);
  const suffix = node.isDir ? "/" : "";
  const size =
    !node.isDir && node.size ? ` (${formatBytes(node.size)})` : "";
  let out = `${indent}${node.name}${suffix}${size}\n`;
  for (const child of node.children ?? []) {
    out += formatTree(
      child as Parameters<typeof formatTree>[0],
      depth + 1
    );
  }
  return out;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
