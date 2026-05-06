#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE_URL = process.env.BUGZILLA_URL || "https://bz.apache.org/bugzilla";
const API_KEY = process.env.BUGZILLA_API_KEY || "";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function apiFetch(path, params = {}) {
  const url = new URL(`${BASE_URL}/rest.cgi${path}`);

  // Always attach API key if available
  if (API_KEY) {
    url.searchParams.set("api_key", API_KEY);
  }

  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      // Handle arrays (e.g. multiple statuses)
      if (Array.isArray(v)) {
        for (const item of v) {
          url.searchParams.append(k, String(item));
        }
      } else {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  const resp = await fetch(url.toString(), { headers });

  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    throw new Error(`Bugzilla API error ${resp.status}: ${body}`);
  }

  return await resp.json();
}

async function apiPost(path, body = {}) {
  const url = new URL(`${BASE_URL}/rest.cgi${path}`);

  const payload = { ...body };
  if (API_KEY) {
    payload.api_key = API_KEY;
  }

  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  const resp = await fetch(url.toString(), {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`Bugzilla API error ${resp.status}: ${text}`);
  }

  return await resp.json();
}

async function apiPut(path, body = {}) {
  const url = new URL(`${BASE_URL}/rest.cgi${path}`);

  const payload = { ...body };
  if (API_KEY) {
    payload.api_key = API_KEY;
  }

  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  const resp = await fetch(url.toString(), {
    method: "PUT",
    headers,
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`Bugzilla API error ${resp.status}: ${text}`);
  }

  return await resp.json();
}

function truncate(text, max = 4000) {
  if (!text || text.length <= max) return text;
  return text.slice(0, max) + `\n... [truncated, ${text.length - max} more chars]`;
}

function formatBugSummary(bug) {
  const lines = [];
  lines.push(`- **#${bug.id}** [${bug.status}${bug.resolution ? "/" + bug.resolution : ""}] ${bug.summary}`);
  lines.push(`  Component: ${bug.component} | Severity: ${bug.severity} | Priority: ${bug.priority}`);
  lines.push(`  Assigned: ${bug.assigned_to} | Created: ${bug.creation_time} | Updated: ${bug.last_change_time}`);
  if (bug.keywords && bug.keywords.length > 0) {
    lines.push(`  Keywords: ${bug.keywords.join(", ")}`);
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

const server = new McpServer({
  name: "bugzilla",
  version: "1.0.0",
});

// --- Tool: search_bugs ------------------------------------------------------
server.tool(
  "search_bugs",
  "Search for bugs in Apache Bugzilla. Returns a summary list. " +
    "Supports filtering by product, component, status, assignee, and free text. " +
    "Default product is 'Apache httpd-2' if not specified.",
  {
    product: z.string().optional().describe("Product name (default: 'Apache httpd-2'). Examples: 'Apache httpd-2', 'Apache httpd-1.3', 'Tomcat 11'"),
    component: z.string().optional().describe("Component name, e.g. 'mod_rewrite', 'mod_proxy', 'All', 'Documentation'"),
    status: z
      .string()
      .optional()
      .describe(
        "Bug status filter. Use '__open__' for all open bugs, '__closed__' for closed, " +
          "or specific: NEW, ASSIGNED, REOPENED, NEEDINFO, RESOLVED, VERIFIED, CLOSED"
      ),
    resolution: z.string().optional().describe("Resolution filter: FIXED, INVALID, WONTFIX, DUPLICATE, WORKSFORME, LATER, REMIND, NOTABUG"),
    severity: z.string().optional().describe("Severity: blocker, critical, major, normal, minor, trivial, enhancement, regression"),
    priority: z.string().optional().describe("Priority: P1, P2, P3"),
    assigned_to: z.string().optional().describe("Filter by assignee email"),
    reporter: z.string().optional().describe("Filter by reporter email"),
    query: z.string().optional().describe("Free text search across summary and comments"),
    changed_after: z.string().optional().describe("Only bugs changed after this date (YYYY-MM-DD)"),
    changed_before: z.string().optional().describe("Only bugs changed before this date (YYYY-MM-DD)"),
    limit: z.number().optional().describe("Max results (default: 50)"),
    offset: z.number().optional().describe("Offset for pagination"),
  },
  async ({ product, component, status, resolution, severity, priority, assigned_to, reporter, query, changed_after, changed_before, limit, offset }) => {
    const params = {
      product: product || "Apache httpd-2",
      limit: limit || 50,
      offset: offset || 0,
      order: "changeddate DESC",
      include_fields: "id,summary,status,resolution,component,severity,priority,assigned_to,creation_time,last_change_time,keywords",
    };

    if (component) params.component = component;
    if (status) params.bug_status = status;
    if (resolution) params.resolution = resolution;
    if (severity) params.bug_severity = severity;
    if (priority) params.priority = priority;
    if (assigned_to) params.assigned_to = assigned_to;
    if (reporter) params.reporter = reporter;
    if (changed_after) params.chfieldfrom = changed_after;
    if (changed_before) params.chfieldto = changed_before;

    // Free text search
    if (query) {
      params.quicksearch = query;
      // When using quicksearch, remove product default since quicksearch
      // has its own syntax for product
      if (!product) delete params.product;
    }

    const data = await apiFetch("/bug", params);
    const bugs = data.bugs || [];

    const lines = [];
    lines.push(`# Bugzilla Search Results`);
    lines.push(`Found: ${bugs.length} bugs (limit: ${params.limit}, offset: ${params.offset})`);
    lines.push("");

    for (const bug of bugs) {
      lines.push(formatBugSummary(bug));
    }

    if (bugs.length === 0) {
      lines.push("No bugs found matching the criteria.");
    }

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  }
);

// --- Tool: get_bug ----------------------------------------------------------
server.tool(
  "get_bug",
  "Get full details of a specific bug by ID. Returns all fields including " +
    "description, CC list, flags, attachments metadata, and more.",
  {
    id: z.number().describe("The bug ID number"),
  },
  async ({ id }) => {
    const data = await apiFetch(`/bug/${id}`);
    const bug = data.bugs[0];

    const lines = [];
    lines.push(`# Bug #${bug.id}: ${bug.summary}`);
    lines.push("");
    lines.push(`| Field | Value |`);
    lines.push(`|-------|-------|`);
    lines.push(`| Status | ${bug.status}${bug.resolution ? " / " + bug.resolution : ""} |`);
    lines.push(`| Product | ${bug.product} |`);
    lines.push(`| Component | ${bug.component} |`);
    lines.push(`| Version | ${bug.version} |`);
    lines.push(`| Severity | ${bug.severity} |`);
    lines.push(`| Priority | ${bug.priority} |`);
    lines.push(`| Platform | ${bug.platform} / ${bug.op_sys} |`);
    lines.push(`| Assigned to | ${bug.assigned_to} |`);
    lines.push(`| Reporter | ${bug.creator} |`);
    lines.push(`| Created | ${bug.creation_time} |`);
    lines.push(`| Updated | ${bug.last_change_time} |`);

    if (bug.keywords && bug.keywords.length > 0) {
      lines.push(`| Keywords | ${bug.keywords.join(", ")} |`);
    }
    if (bug.target_milestone) {
      lines.push(`| Target Milestone | ${bug.target_milestone} |`);
    }
    if (bug.cc && bug.cc.length > 0) {
      lines.push(`| CC | ${bug.cc.join(", ")} |`);
    }
    if (bug.see_also && bug.see_also.length > 0) {
      lines.push(`| See Also | ${bug.see_also.join(", ")} |`);
    }
    if (bug.depends_on && bug.depends_on.length > 0) {
      lines.push(`| Depends On | ${bug.depends_on.join(", ")} |`);
    }
    if (bug.blocks && bug.blocks.length > 0) {
      lines.push(`| Blocks | ${bug.blocks.join(", ")} |`);
    }

    lines.push("");
    lines.push(`URL: ${BASE_URL}/show_bug.cgi?id=${bug.id}`);

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  }
);

// --- Tool: get_bug_comments -------------------------------------------------
server.tool(
  "get_bug_comments",
  "Get all comments on a specific bug. The first comment is typically the " +
    "original bug description.",
  {
    id: z.number().describe("The bug ID number"),
    include_private: z.boolean().optional().describe("Include private comments (default: false)"),
  },
  async ({ id, include_private }) => {
    const data = await apiFetch(`/bug/${id}/comment`);
    let comments = data.bugs[String(id)].comments || [];

    if (!include_private) {
      comments = comments.filter((c) => !c.is_private);
    }

    const lines = [];
    lines.push(`# Comments on Bug #${id}`);
    lines.push(`Total: ${comments.length} comments`);
    lines.push("");

    for (let i = 0; i < comments.length; i++) {
      const c = comments[i];
      const label = i === 0 ? "Description" : `Comment #${c.count || i}`;
      lines.push(`## ${label}`);
      lines.push(`By: ${c.creator} | Date: ${c.creation_time}`);
      lines.push("");
      lines.push(truncate(c.text, 4000));
      lines.push("");
    }

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  }
);

// --- Tool: add_comment ------------------------------------------------------
server.tool(
  "add_comment",
  "Add a comment to an existing bug. Requires authentication (API key).",
  {
    id: z.number().describe("The bug ID number"),
    comment: z.string().describe("The comment text to add"),
    is_private: z.boolean().optional().describe("If true, make this a private comment (default: false)"),
  },
  async ({ id, comment, is_private }) => {
    if (!API_KEY) {
      return {
        content: [{ type: "text", text: "❌ Cannot add comments without an API key. Set BUGZILLA_API_KEY environment variable." }],
      };
    }

    const body = { comment };
    if (is_private) body.is_private = true;

    const data = await apiPost(`/bug/${id}/comment`, body);

    return {
      content: [
        {
          type: "text",
          text: `✅ Comment added to bug #${id} (comment ID: ${data.id})`,
        },
      ],
    };
  }
);

// --- Tool: update_bug -------------------------------------------------------
server.tool(
  "update_bug",
  "Update fields on an existing bug. Can change status, resolution, assignee, " +
    "severity, priority, etc. Requires authentication.",
  {
    id: z.number().describe("The bug ID number"),
    status: z.string().optional().describe("New status: NEW, ASSIGNED, REOPENED, NEEDINFO, RESOLVED, VERIFIED, CLOSED"),
    resolution: z.string().optional().describe("Resolution (required when status=RESOLVED): FIXED, INVALID, WONTFIX, DUPLICATE, WORKSFORME, LATER, REMIND, NOTABUG"),
    assigned_to: z.string().optional().describe("New assignee email"),
    severity: z.string().optional().describe("New severity"),
    component: z.string().optional().describe("New component name (e.g. 'Documentation', 'mod_rewrite')"),
    product: z.string().optional().describe("New product name"),
    version: z.string().optional().describe("New version"),
    priority: z.string().optional().describe("New priority"),
    summary: z.string().optional().describe("New summary/title"),
    comment: z.string().optional().describe("Comment to add along with the update"),
  },
  async ({ id, status, resolution, assigned_to, severity, component, product, version, priority, summary, comment }) => {
    if (!API_KEY) {
      return {
        content: [{ type: "text", text: "❌ Cannot update bugs without an API key. Set BUGZILLA_API_KEY environment variable." }],
      };
    }

    const body = {};
    if (status) body.status = status;
    if (resolution) body.resolution = resolution;
    if (assigned_to) body.assigned_to = assigned_to;
    if (severity) body.severity = severity;
    if (component) body.component = component;
    if (product) body.product = product;
    if (version) body.version = version;
    if (priority) body.priority = priority;
    if (summary) body.summary = summary;
    if (comment) body.comment = { body: comment };

    const data = await apiPut(`/bug/${id}`, body);
    const changes = data.bugs?.[0]?.changes || {};
    const changeLines = Object.entries(changes).map(
      ([field, vals]) => `  ${field}: ${vals.removed} → ${vals.added}`
    );

    const lines = [`✅ Bug #${id} updated.`];
    if (changeLines.length > 0) {
      lines.push("Changes:");
      lines.push(...changeLines);
    }

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  }
);

// --- Tool: list_components --------------------------------------------------
server.tool(
  "list_components",
  "List available components for a product. Useful for knowing valid component " +
    "values when searching or filing bugs.",
  {
    product: z.string().optional().describe("Product name (default: 'Apache httpd-2')"),
  },
  async ({ product }) => {
    const prod = product || "Apache httpd-2";
    const data = await apiFetch("/product", {
      names: prod,
      include_fields: "name,components.name,components.description,components.is_active",
    });

    const products = data.products || [];
    if (products.length === 0) {
      return {
        content: [{ type: "text", text: `Product '${prod}' not found.` }],
      };
    }

    const p = products[0];
    const lines = [];
    lines.push(`# Components for ${p.name}`);
    lines.push("");

    const components = p.components || [];
    const active = components.filter((c) => c.is_active);
    const inactive = components.filter((c) => !c.is_active);

    lines.push(`## Active Components (${active.length})`);
    for (const c of active) {
      lines.push(`- **${c.name}**${c.description ? ": " + c.description : ""}`);
    }

    if (inactive.length > 0) {
      lines.push("");
      lines.push(`## Inactive Components (${inactive.length})`);
      for (const c of inactive) {
        lines.push(`- ~~${c.name}~~${c.description ? ": " + c.description : ""}`);
      }
    }

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  }
);

// --- Tool: quicksearch ------------------------------------------------------
server.tool(
  "quicksearch",
  "Search bugs using Bugzilla's quicksearch syntax. This is the same search " +
    "you'd type into the Bugzilla search bar. Examples: 'mod_rewrite', " +
    "'ALL component:mod_proxy status:NEW', 'product:\"Apache httpd-2\" severity:critical'.",
  {
    query: z.string().describe("Quicksearch query string"),
    limit: z.number().optional().describe("Max results (default: 50)"),
  },
  async ({ query, limit }) => {
    const params = {
      quicksearch: query,
      limit: limit || 50,
      include_fields: "id,summary,status,resolution,component,severity,priority,assigned_to,creation_time,last_change_time,keywords",
    };

    const data = await apiFetch("/bug", params);
    const bugs = data.bugs || [];

    const lines = [];
    lines.push(`# Quicksearch: ${query}`);
    lines.push(`Found: ${bugs.length} bugs`);
    lines.push("");

    for (const bug of bugs) {
      lines.push(formatBugSummary(bug));
    }

    if (bugs.length === 0) {
      lines.push("No bugs found.");
    }

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  }
);

// --- Tool: bug_history ------------------------------------------------------
server.tool(
  "bug_history",
  "Get the change history of a specific bug — who changed what and when.",
  {
    id: z.number().describe("The bug ID number"),
  },
  async ({ id }) => {
    const data = await apiFetch(`/bug/${id}/history`);
    const history = data.bugs?.[0]?.history || [];

    const lines = [];
    lines.push(`# History for Bug #${id}`);
    lines.push(`Total changes: ${history.length}`);
    lines.push("");

    for (const entry of history) {
      lines.push(`## ${entry.when} by ${entry.who}`);
      for (const change of entry.changes || []) {
        lines.push(`  ${change.field_name}: "${change.removed}" → "${change.added}"`);
      }
      lines.push("");
    }

    if (history.length === 0) {
      lines.push("No change history found.");
    }

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  }
);

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

const transport = new StdioServerTransport();
await server.connect(transport);
