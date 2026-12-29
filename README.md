# FaxOnWeb MCP Server (Read-Only)

Zero-dependency stdio **Model Context Protocol (MCP)** server backed by [FaxOnWeb](https://www.faxonweb.com/)'s bundled public pricing catalog (`catalog/public-catalog.json`). The [AI catalog](https://www.faxonweb.com/.well-known/ai-catalog.json) is a separate discovery document.

It lets AI assistants check public pay-per-fax pricing, verify supported destinations and page limits, and generate a safe browser checkout handoff link—**without ever handling documents, recipient fax numbers, email addresses, or payment details**.

- **Website:** https://www.faxonweb.com/
- **US fax pricing guide:** https://www.faxonweb.com/us-fax-pricing
- **Browser handoff page:** https://www.faxonweb.com/ai-fax
- **Repository:** https://github.com/fclemonschool/faxonweb-mcp
- **Glama listing:** https://glama.ai/mcp/servers/fclemonschool/faxonweb-mcp

[![fclemonschool/faxonweb-mcp MCP server](https://glama.ai/mcp/servers/fclemonschool/faxonweb-mcp/badges/score.svg)](https://glama.ai/mcp/servers/fclemonschool/faxonweb-mcp)

## About FaxOnWeb

**FaxOnWeb** ([faxonweb.com](https://www.faxonweb.com/)) lets you send a one-time online fax from a browser with no FaxOnWeb account and no monthly subscription.

- **Pricing:** USD 2.89 for up to 5 pages (+USD 0.39 per additional page where supported, taxes included; Brazil max 5 pages, China max 3 pages)
- **Payment:** PayPal authorization before sending, captured only after confirmed delivery (final failure starts releasing the uncaptured authorization)
- **Preview & proof:** Browser preview for PDF, JPG & PNG before sending; downloadable English PDF transmission confirmation after delivery (email copy when available)
- **Guides:** [PayPal online fax](https://www.faxonweb.com/online-fax-paypal) · [Pay-per-fax vs monthly plans](https://www.faxonweb.com/pay-per-fax-vs-monthly-fax) · [iPhone browser fax](https://www.faxonweb.com/send-fax-from-iphone)

## Try It Online

You can view the [FaxOnWeb MCP Server listing on Glama](https://glama.ai/mcp/servers/fclemonschool/faxonweb-mcp) to browse its tools, check its quality score, and test it online with [MCP Inspector](https://glama.ai/mcp/inspector) before installing.

## Tools

| Tool | Read-Only | Purpose |
|---|---|---|
| `get_fax_service_info` | Yes | Public pricing (USD 2.89 up to 5 pages, USD 0.39/extra page, tax included), supported formats, policy, unsupported features, and official URLs. |
| `list_supported_destinations` | Yes | All 29 supported outbound fax destinations with dial codes, per-country page limits, and localized guide URLs. |
| `estimate_fax_price` | Yes | Exact USD price estimate for a destination and page count (enforces Brazil ≤ 5 pages, China ≤ 3 pages, others ≤ 200). Creates no order. |
| `create_browser_handoff_link` | Yes | Builds a safe `https://www.faxonweb.com/ai-fax` URL containing only whitelisted query params (`lang`, `country`, `pages`, `utm_source=ai-agent`). |

## Example tool inputs

Use the JSON object as the tool arguments. Omit language for English.

- `get_fax_service_info` — `{"language": "en"}`
- `list_supported_destinations` — `{"language": "de"}`
- `estimate_fax_price` — `{"country": "US", "pages": 5, "language": "en"}`
- `create_browser_handoff_link` — `{"country": "JP", "pages": 2, "language": "ja"}`

## Privacy & Safety Boundaries

- **No sending / no payments / no uploads:** FaxOnWeb does not expose a public sending API. Users review their document, fax number, live price, and PayPal approval directly in their browser.
- **Pay after confirmed delivery:** PayPal authorizes before sending and is captured only after confirmed delivery. Final failure starts a void or refund attempt.
- **Strict allowlist:** Unexpected extra arguments (such as fax numbers, filenames, or email addresses) are ignored and never placed into URLs or responses.
- **Zero runtime dependencies:** Uses only Node.js built-ins (`node:fs`, `node:readline`, `node:url`). Requires Node.js ≥ 22.

## Install the local bundle

Download [faxonweb-mcp.mcpb](https://github.com/fclemonschool/faxonweb-mcp/releases/download/v1.0.1/faxonweb-mcp.mcpb) and open it in an MCPB-compatible client with Node.js 22 or newer. No API key is required. The bundle uses a pricing snapshot. Confirm the current quote in the browser before paying.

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
