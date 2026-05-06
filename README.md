# bugzilla-mcp

A Model Context Protocol (MCP) server for querying [Apache Bugzilla](https://bz.apache.org/bugzilla/) via the REST API. Uses stdio transport.

## Tools

| Tool | Description |
|------|-------------|
| `search_bugs` | Structured search with filters (product, component, status, severity, etc.) |
| `get_bug` | Full details on a single bug by ID |
| `get_bug_comments` | All comments on a bug |
| `add_comment` | Post a comment to a bug |
| `update_bug` | Change status, resolution, assignee, etc. |
| `list_components` | List valid components for a product |
| `quicksearch` | Bugzilla native quicksearch syntax |
| `bug_history` | Change history for a bug |

## Setup

```bash
cd ~/devel/bugzilla-mcp
npm install
```

### Environment Variables

| Variable | Required | Default |
|----------|----------|---------|
| `BUGZILLA_API_KEY` | Yes (for writes) | — |
| `BUGZILLA_URL` | No | `https://bz.apache.org/bugzilla` |

To generate an API key, log in to your Bugzilla instance and go to
**Preferences → API Keys**. Enter an optional description and click
**Submit**. The key is displayed once — copy it immediately.

### MCP Client Configuration

Add this server to your MCP client as a local stdio process. Example configuration:

```json
{
  "command": "node",
  "args": ["/path/to/bugzilla-mcp/index.js"],
  "env": {
    "BUGZILLA_API_KEY": "your_key_here"
  }
}
```

## License

Apache-2.0
