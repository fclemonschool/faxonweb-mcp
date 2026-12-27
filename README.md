# FaxOnWeb MCP Server (Read-Only)

Zero-dependency stdio **Model Context Protocol (MCP)** server backed by [FaxOnWeb](https://www.faxonweb.com/)'s signed public catalog (`catalog/public-catalog.json`, mirrored at `https://www.faxonweb.com/.well-known/ai-catalog.json`).

It lets AI assistants check public pay-per-fax pricing, verify supported destinations and page limits, and generate a safe browser checkout handoff link—**without ever handling documents, recipient fax numbers, email addresses, or payment details**.

- **Website:** https://www.faxonweb.com/
- **US fax pricing guide:** https://www.faxonweb.com/us-fax-pricing
- **Browser handoff page:** https://www.faxonweb.com/ai-fax
- **Repository:** https://github.com/fclemonschool/faxonweb-mcp
- **Glama listing:** https://glama.ai/mcp/servers/fclemonschool/faxonweb-mcp

[![fclemonschool/faxonweb-mcp MCP server](https://glama.ai/mcp/servers/fclemonschool/faxonweb-mcp/badges/score.svg)](https://glama.ai/mcp/servers/fclemonschool/faxonweb-mcp)

## Try It Online

You can view the [FaxOnWeb MCP Server listing on Glama](https://glama.ai/mcp/servers/fclemonschool/faxonweb-mcp) to browse its tools, check its quality score, and test it online with [MCP Inspector](https://glama.ai/mcp/inspector) before installing.

## Tools

| Tool | Read-Only | Purpose |
|---|---|---|
| `get_fax_service_info` | Yes | Public pricing (USD 2.89 up to 5 pages, USD 0.39/extra page, tax included), supported formats, policy, unsupported features, and official URLs. |
| `list_supported_destinations` | Yes | All 29 supported outbound fax destinations with dial codes, per-country page limits, and localized guide URLs. |
| `estimate_fax_price` | Yes | Exact USD price estimate for a destination and page count (enforces Brazil ≤ 5 pages, China ≤ 3 pages, others ≤ 200). Creates no order. |
| `create_browser_handoff_link` | Yes | Builds a safe `https://www.faxonweb.com/ai-fax` URL containing only whitelisted query params (`lang`, `country`, `pages`, `utm_source=ai-agent`). |

## Privacy & Safety Boundaries

- **No sending / no payments / no uploads:** FaxOnWeb does not expose a public sending API. Users review their document, fax number, live price, and PayPal approval directly in their browser.
- **Pay after confirmed delivery:** PayPal authorizes before sending and is captured only after confirmed delivery. Final failure starts a void or refund attempt.
- **Strict allowlist:** Unexpected extra arguments (such as fax numbers, filenames, or email addresses) are ignored and never placed into URLs or responses.
- **Zero runtime dependencies:** Uses only Node.js built-ins (`node:fs`, `node:readline`, `node:url`). Requires Node.js ≥ 22.

## Client Configuration

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "faxonweb": {
      "command": "node",
      "args": ["/absolute/path/to/faxonweb-mcp/index.mjs"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "faxonweb": {
      "command": "node",
      "args": ["/absolute/path/to/faxonweb-mcp/index.mjs"]
    }
  }
}
```

## Verification

```bash
node --test ./server.test.mjs
```

## License

MIT — see [LICENSE](./LICENSE).
