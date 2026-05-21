/**
 * Pi tool definitions for KiwiFS.
 *
 * Every tool wraps a KiwiFS REST API call and returns a result the Pi LLM
 * can reason about. Uses loose typing to avoid tight coupling with Pi's
 * internal type signatures.
 */
import type { KiwiFSClient } from "./api.js";

// ---------------------------------------------------------------------------
// Tool definitions — plain objects for maximum compatibility
// ---------------------------------------------------------------------------

export function createTools(client: KiwiFSClient) {
  return {
    kiwi_read: {
      name: "kiwi_read",
      label: "KiwiFS Read",
      description:
        "Read the full content of a file from the KiwiFS knowledge base.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "File path relative to workspace root (e.g. 'pages/auth.md')",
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
          return ok(typeof result === "string" ? result : result.content ?? JSON.stringify(result, null, 2));
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_write: {
      name: "kiwi_write",
      label: "KiwiFS Write",
      description:
        "Write (create or overwrite) a file in the KiwiFS knowledge base.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Destination path" },
          content: { type: "string", description: "Full markdown content" },
          provenance: { type: "string", description: "Provenance marker" },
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
        "Search the KiwiFS knowledge base. Always search before creating pages.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query" },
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
          const result = await client.search(params.query, { limit: params.limit ?? 10 });
          if (result.results.length === 0) {
            return ok(`No results for "${params.query}".`);
          }
          const lines = result.results.map(
            (r, i) =>
              `${i + 1}. **${r.path}** (score: ${r.score.toFixed(2)})` +
              (r.snippet ? `\n   > ${r.snippet}` : "")
          );
          return ok(`Found ${result.results.length} results for "${params.query}":\n\n${lines.join("\n\n")}`);
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_append: {
      name: "kiwi_append",
      label: "KiwiFS Append",
      description: "Append text to an existing file. Primarily for log.md.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File to append to" },
          content: { type: "string", description: "Text to append" },
        },
        required: ["path", "content"],
      },
      async execute(
        _id: string,
        params: { path: string; content: string },
        _signal: AbortSignal
      ) {
        try {
          const result = await client.append(params.path, params.content);
          return ok(`Appended to ${result.path}`);
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_tree: {
      name: "kiwi_tree",
      label: "KiwiFS Tree",
      description: "List the file tree of the KiwiFS workspace.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Subdirectory (default: root)" },
        },
      },
      async execute(
        _id: string,
        params: { path?: string },
        _signal: AbortSignal
      ) {
        try {
          const tree = await client.tree(params.path);
          return ok(formatTree(tree, 0));
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_peek: {
      name: "kiwi_peek",
      label: "KiwiFS Peek",
      description:
        "Peek at a file without full content. Returns title, snippet, headings, links.",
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
          return ok([
            `**${p.title}** (${p.word_count} words)`,
            `> ${p.snippet}`,
            ``,
            `Headings: ${p.headings.join(" → ")}`,
            `Links in: ${p.links_in.length} · Links out: ${p.links_out.length}`,
            `Tags: ${tags.join(", ") || "none"}`,
            `Status: ${status}`,
          ].join("\n"));
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_section: {
      name: "kiwi_section",
      label: "KiwiFS Section",
      description: "Read a specific section of a file by heading.",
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
          return ok(`## ${s.heading} (lines ${s.line_start}–${s.line_end})\n\n${s.content}`);
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_backlinks: {
      name: "kiwi_backlinks",
      label: "KiwiFS Backlinks",
      description: "Get pages that link to a given file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File to check backlinks for" },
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
            (b) => `- ${b.path} (${b.count} link${b.count > 1 ? "s" : ""})`
          );
          return ok(`Backlinks to ${params.path}:\n${lines.join("\n")}`);
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_context: {
      name: "kiwi_context",
      label: "KiwiFS Context",
      description:
        "Load full agent context: playbook, schema, index, rules. Call at session start.",
      parameters: { type: "object", properties: {} },
      async execute(_id: string, _params: Record<string, never>, _signal: AbortSignal) {
        try {
          const ctx = await client.context();
          return ok([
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
          ].join("\n"));
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_analytics: {
      name: "kiwi_analytics",
      label: "KiwiFS Analytics",
      description: "Get workspace health: total pages, orphans, broken links, coverage.",
      parameters: { type: "object", properties: {} },
      async execute(_id: string, _params: Record<string, never>, _signal: AbortSignal) {
        try {
          const a = await client.analytics();
          return ok([
            `# KiwiFS Analytics`,
            ``,
            `**Total pages:** ${a.total_pages} · **Words:** ${a.total_words.toLocaleString()}`,
            ``,
            `## Health`,
            ...Object.entries(a.health).map(
              ([key, val]) =>
                `- ${key}: ${val.count} ${val.count > 0 ? `(${val.paths.slice(0, 5).join(", ")})` : "✅"}`
            ),
            ``,
            `## Coverage`,
            `- Pages with links: ${a.coverage.pages_with_links}`,
            `- Pages without links: ${a.coverage.pages_without_links}`,
            `- Avg links per page: ${a.coverage.avg_links_per_page.toFixed(2)}`,
          ].join("\n"));
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_write_page: {
      name: "kiwi_write_page",
      label: "KiwiFS Write Page",
      description:
        "Create/update a knowledge page with auto frontmatter and logging.",
      parameters: {
        type: "object",
        properties: {
          slug: { type: "string", description: "Page slug → pages/<slug>.md" },
          content: { type: "string", description: "Markdown body" },
          title: { type: "string", description: "Page title" },
          tags: { type: "array", items: { type: "string" }, description: "Tags" },
          status: { type: "string", description: "active, draft, review, deprecated" },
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
          return ok(`Page written to pages/${params.slug}.md (etag: ${result.etag}). Logged to log.md.`);
        } catch (err) {
          return fail(err);
        }
      },
    },

    kiwi_remember: {
      name: "kiwi_remember",
      label: "KiwiFS Remember",
      description: "Save an episodic session note for later consolidation.",
      parameters: {
        type: "object",
        properties: {
          episode_id: { type: "string", description: "Unique episode ID" },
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
          const result = await client.writeEpisode(params.episode_id, params.content, {
            sessionId: params.session_id,
            tags: params.tags,
            confidence: params.confidence,
          });
          return ok(`Episode saved to episodes/${params.episode_id}.md (etag: ${result.etag}). Logged.`);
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
  return { content: [{ type: "text" as const, text: `❌ KiwiFS error: ${message}` }], details: { isError: true } };
}

interface TreeNodeLike {
  name: string;
  isDir: boolean;
  size?: number;
  children?: TreeNodeLike[];
}

function formatTree(node: TreeNodeLike, depth: number): string {
  const indent = "  ".repeat(depth);
  const suffix = node.isDir ? "/" : "";
  const size = !node.isDir && node.size ? ` (${formatBytes(node.size)})` : "";
  let out = `${indent}${node.name}${suffix}${size}\n`;
  for (const child of node.children ?? []) {
    out += formatTree(child, depth + 1);
  }
  return out;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
