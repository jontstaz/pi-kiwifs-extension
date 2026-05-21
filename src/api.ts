/**
 * KiwiFS REST API client.
 *
 * All calls go over HTTP to the KiwiFS server configured in the extension
 * config (default http://192.168.0.66:3333).
 *
 * Types derived from actual API responses (not docs).
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface KiwiFSConfig {
  baseUrl: string;
  actor?: string;
  timeout?: number;
}

export interface FileResult {
  content: string;
  etag?: string;
  path: string;
}

export interface WriteResult {
  path: string;
  etag: string;
}

// Tree: single root node with nested children
export interface TreeNode {
  path: string;
  name: string;
  isDir: boolean;
  size?: number;
  children?: TreeNode[];
}

// Search: {results: [{path, matches, score, snippet}]}
export interface SearchMatch {
  line: number;
  text: string;
}

export interface SearchResult {
  path: string;
  matches: SearchMatch[];
  score: number;
  snippet: string;
}

export interface SearchResponse {
  query: string;
  limit: number;
  offset: number;
  results: SearchResult[];
}

// Peek: {path, title, snippet, word_count, frontmatter, headings, links_in, links_out}
export interface PeekResult {
  path: string;
  title: string;
  snippet: string;
  word_count: number;
  frontmatter: Record<string, unknown>;
  headings: string[];
  links_in: string[];
  links_out: string[];
}

// Section: {path, heading, level, content, line_start, line_end}
export interface SectionResult {
  path: string;
  heading: string;
  level: number;
  content: string;
  line_start: number;
  line_end: number;
}

// Backlinks: {path, backlinks: [{path, count}]}
export interface BacklinkEntry {
  path: string;
  count: number;
}

export interface BacklinksResult {
  path: string;
  backlinks: BacklinkEntry[];
}

// TOC: array of heading entries
export interface TocEntry {
  level: number;
  text: string;
  slug: string;
}

// Graph: {nodes, edges}
export interface GraphResult {
  nodes: Array<{ id: string; title: string; group: string }>;
  edges: Array<{ source: string; target: string }>;
}

// Analytics: nested health + coverage
export interface AnalyticsResult {
  total_pages: number;
  total_words: number;
  health: {
    stale: { count: number; paths: string[] };
    orphans: { count: number; paths: string[] };
    broken_links: { count: number; paths: string[] };
    empty: { count: number; paths: string[] };
    no_frontmatter: { count: number; paths: string[] };
  };
  coverage: {
    pages_with_links: number;
    pages_without_links: number;
    avg_links_per_page: number;
  };
  top_updated: Array<{ path: string; updated_at: string }>;
  engagement?: {
    total_views: number;
    top_viewed: Array<{ path: string; count: number }>;
  };
}

// Health check per page
export interface HealthCheckResult {
  path: string;
  word_count: number;
  link_count: number;
  backlink_count: number;
  days_since_update: number;
  issues: Array<{ type: string; message: string }>;
}

// Context: {playbook, schema, index, rules}
export interface ContextResult {
  index: string;
  playbook: string;
  rules: string;
  schema: string;
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export class KiwiFSClient {
  private baseUrl: string;
  private actor: string;
  private timeout: number;

  constructor(config: KiwiFSConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.actor = config.actor ?? "agent:pi";
    this.timeout = config.timeout ?? 15_000;
  }

  // -----------------------------------------------------------------------
  // Core operations
  // -----------------------------------------------------------------------

  /** Read a file — returns raw markdown content + etag from ETag header. */
  async read(path: string): Promise<FileResult> {
    const params = new URLSearchParams({ path });
    const res = await this.rawFetch(
      `${this.baseUrl}/api/kiwi/file?${params}`,
      { method: "GET" }
    );
    this.assertOk(res);
    const content = await res.text();
    const etag = res.headers.get("ETag")?.replace(/"/g, "") ?? undefined;
    return { content, etag, path };
  }

  /** Write (create or overwrite) a file. */
  async write(
    path: string,
    content: string,
    options?: { actor?: string; provenance?: string; ifMatch?: string }
  ): Promise<WriteResult> {
    const params = new URLSearchParams({ path });
    const headers: Record<string, string> = {
      "Content-Type": "text/markdown; charset=utf-8",
      "X-Actor": options?.actor ?? this.actor,
    };
    if (options?.provenance) headers["X-Provenance"] = options.provenance;
    if (options?.ifMatch) headers["If-Match"] = `"${options.ifMatch}"`;
    const res = await this.rawFetch(
      `${this.baseUrl}/api/kiwi/file?${params}`,
      { method: "PUT", body: content, headers }
    );
    return this.json<WriteResult>(res);
  }

  /** Append content to a file. */
  async append(
    path: string,
    content: string,
    options?: { separator?: string; actor?: string }
  ): Promise<WriteResult> {
    const params = new URLSearchParams({ path });
    if (options?.separator) params.set("separator", options.separator);
    const headers: Record<string, string> = {
      "Content-Type": "text/markdown; charset=utf-8",
      "X-Actor": options?.actor ?? this.actor,
    };
    const res = await this.rawFetch(
      `${this.baseUrl}/api/kiwi/file/append?${params}`,
      { method: "POST", body: content, headers }
    );
    return this.json<WriteResult>(res);
  }

  /** Search (BM25). Returns {results: [...]}. */
  async search(
    query: string,
    options?: { limit?: number; offset?: number }
  ): Promise<SearchResponse> {
    const params = new URLSearchParams({ q: query });
    if (options?.limit) params.set("limit", String(options.limit));
    if (options?.offset) params.set("offset", String(options.offset));
    return this.get<SearchResponse>(`/api/kiwi/search?${params}`);
  }

  /** Get the file tree. Single root node with nested children. */
  async tree(path?: string): Promise<TreeNode> {
    const params = path ? `?path=${encodeURIComponent(path)}` : "";
    return this.get<TreeNode>(`/api/kiwi/tree${params}`);
  }

  /** Peek at a file — metadata without full content. */
  async peek(path: string): Promise<PeekResult> {
    return this.get<PeekResult>(
      `/api/kiwi/peek?path=${encodeURIComponent(path)}`
    );
  }

  /** Read a specific section of a file by heading. */
  async section(path: string, heading: string): Promise<SectionResult> {
    const params = new URLSearchParams({ path, heading });
    return this.get<SectionResult>(`/api/kiwi/section?${params}`);
  }

  /** Get table of contents (heading outline) for a file. */
  async toc(path: string): Promise<TocEntry[]> {
    return this.get<TocEntry[]>(
      `/api/kiwi/toc?path=${encodeURIComponent(path)}`
    );
  }

  /** Get backlinks for a file. */
  async backlinks(path: string): Promise<BacklinksResult> {
    return this.get<BacklinksResult>(
      `/api/kiwi/backlinks?path=${encodeURIComponent(path)}`
    );
  }

  /** Get the full wiki-link knowledge graph. */
  async graph(): Promise<GraphResult> {
    return this.get<GraphResult>("/api/kiwi/graph");
  }

  /** Get analytics / health overview. */
  async analytics(): Promise<AnalyticsResult> {
    return this.get<AnalyticsResult>("/api/kiwi/analytics");
  }

  /** Per-page health check. */
  async healthCheck(path: string): Promise<HealthCheckResult> {
    return this.get<HealthCheckResult>(
      `/api/kiwi/health-check?path=${encodeURIComponent(path)}`
    );
  }

  /** Get full agent context (playbook + schema + index + rules). */
  async context(): Promise<ContextResult> {
    return this.get<ContextResult>("/api/kiwi/context");
  }

  // -----------------------------------------------------------------------
  // Convenience helpers
  // -----------------------------------------------------------------------

  /** Append a dated log entry to log.md. */
  async log(message: string): Promise<WriteResult> {
    const date = new Date().toISOString().slice(0, 10);
    const entry = `\n- ${date}: ${message}`;
    return this.append("log.md", entry);
  }

  /** Write a page with frontmatter, then log it. */
  async writePage(
    slug: string,
    content: string,
    options?: {
      title?: string;
      tags?: string[];
      status?: string;
      description?: string;
      actor?: string;
    }
  ): Promise<WriteResult> {
    const path = `pages/${slug}.md`;

    const fm: Record<string, unknown> = {};
    if (options?.title) fm.title = options.title;
    if (options?.description) fm.description = options.description;
    if (options?.tags?.length) fm.tags = options.tags;
    if (options?.status) fm.status = options.status;

    const fmStr =
      Object.keys(fm).length > 0
        ? "---\n" +
          Object.entries(fm)
            .map(([k, v]) => {
              if (Array.isArray(v)) return `${k}: [${v.join(", ")}]`;
              if (typeof v === "string") return `${k}: "${v}"`;
              return `${k}: ${v}`;
            })
            .join("\n") +
          "\n---\n\n"
        : "";

    const result = await this.write(path, fmStr + content, {
      actor: options?.actor,
    });

    const title = options?.title ?? slug;
    await this.log(`Wrote [[${path}|${title}]]`);

    return result;
  }

  /** Write an episodic note. */
  async writeEpisode(
    episodeId: string,
    content: string,
    options?: {
      sessionId?: string;
      tags?: string[];
      confidence?: number;
      actor?: string;
    }
  ): Promise<WriteResult> {
    const path = `episodes/${episodeId}.md`;

    const fm = ["---", `memory_kind: episodic`, `episode_id: ${episodeId}`];
    if (options?.sessionId) fm.push(`session_id: ${options.sessionId}`);
    if (options?.tags?.length)
      fm.push(`tags: [${options.tags.join(", ")}]`);
    if (options?.confidence !== undefined)
      fm.push(`confidence: ${options.confidence}`);
    fm.push("---\n");

    const result = await this.write(path, fm.join("\n") + content, {
      actor: options?.actor,
    });

    await this.log(`Remembered episode [[${path}]]`);
    return result;
  }

  // -----------------------------------------------------------------------
  // HTTP primitives
  // -----------------------------------------------------------------------

  private async get<T>(urlPath: string): Promise<T> {
    const res = await this.rawFetch(`${this.baseUrl}${urlPath}`, {
      method: "GET",
    });
    return this.json<T>(res);
  }

  private async rawFetch(
    url: string,
    init: { method: string; body?: string; headers?: Record<string, string> }
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      return await fetch(url, {
        method: init.method,
        body: init.body,
        headers: init.headers,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private assertOk(res: Response): void {
    if (!res.ok) {
      throw new Error(`KiwiFS ${res.status} ${res.statusText}`);
    }
  }

  private async json<T>(res: Response): Promise<T> {
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `KiwiFS ${res.status} ${res.statusText}: ${text.slice(0, 500)}`
      );
    }
    return res.json() as Promise<T>;
  }
}
