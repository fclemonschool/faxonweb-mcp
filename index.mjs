#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SITE_ORIGIN = 'https://www.faxonweb.com';
const SUPPORTED_LANGUAGES = ['en', 'de', 'fr', 'es', 'it', 'ja'];
const PROTOCOL_VERSION = '2024-11-05';
const SERVER_INFO = { name: 'faxonweb-mcp', version: '1.0.1' };

export function loadCatalog(catalogPath) {
  const source = catalogPath ?? process.env.FAXONWEB_CATALOG_PATH ?? new URL('./catalog/public-catalog.json', import.meta.url);
  const parsed = JSON.parse(readFileSync(source, 'utf8'));
  if (!parsed || parsed.format !== 'FAXONWEB-A2A-CATALOG-V1' || !parsed.catalog) {
    throw new Error('Invalid FaxOnWeb public catalog format');
  }
  return parsed;
}

function resolveLanguage(value) {
  if (typeof value !== 'string') return 'en';
  const normalized = value.trim().toLowerCase();
  return SUPPORTED_LANGUAGES.includes(normalized) ? normalized : 'en';
}

function normalizeCountryCode(value) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

function formatCents(cents) {
  return (cents / 100).toFixed(2);
}

function toolResult(payload, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

function findDestination(catalogData, countryInput) {
  const code = normalizeCountryCode(countryInput);
  if (!code) return { error: 'Country must be a 2-letter ISO code (for example: US, DE, JP).' };
  const dest = catalogData.destinations.find((item) => item.code === code);
  if (!dest) {
    return {
      error: `Destination "${code}" is not currently supported. Supported codes: ${catalogData.destinations.map((d) => d.code).join(', ')}.`,
    };
  }
  return { dest };
}

function getGuideUrl(catalogData, lang, code) {
  const localePages = catalogData.canonicalPages[lang] ?? catalogData.canonicalPages.en;
  return localePages.destinations[code] ?? localePages.topics['international-fax'] ?? `${SITE_ORIGIN}/international-fax`;
}

export const TOOL_DEFINITIONS = [
  {
    name: 'get_fax_service_info',
    title: 'Fax service and payment policy',
    description: 'Check file formats, base pricing and PayPal authorization and capture rules before preparing a fax. Returns the catalog summary and official links. For a page-specific estimate use estimate_fax_price. Example: {"language": "en"}',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      examples: [{"language": "en"}],
      type: 'object',
      properties: {
        language: {
          type: 'string',
          enum: SUPPORTED_LANGUAGES,
          description: 'Optional response language (defaults to en).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_supported_destinations',
    title: 'Supported fax destinations',
    description: 'Find supported outbound fax countries before quoting. Returns localized names, two-letter codes, dialing prefixes, page limits and guide URLs. Use the country code, not the dialing prefix, for estimates. Example: {"language": "de"}',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      examples: [{"language": "de"}],
      type: 'object',
      properties: {
        language: {
          type: 'string',
          enum: SUPPORTED_LANGUAGES,
          description: 'Optional language for country names and guide URLs (defaults to en).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'estimate_fax_price',
    title: 'Estimate a one-time fax price',
    description: 'Calculate the tax-inclusive USD total and extra-page charges from the bundled catalog. Count the cover sheet. Unsupported destinations or excess pages return an error. Verify the live quote at checkout. No order is created. Example: {"country": "US", "pages": 5, "language": "en"}',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      examples: [{"country": "US", "pages": 5, "language": "en"}],
      type: 'object',
      required: ['country', 'pages'],
      properties: {
        country: {
          type: 'string',
          description: '2-letter ISO destination country code (e.g. US, DE, JP, GB, CA, BR, CN).',
        },
        pages: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'Estimated total page count including any cover sheet.',
        },
        language: {
          type: 'string',
          enum: SUPPORTED_LANGUAGES,
          description: 'Optional language for localized messages and guide URL (defaults to en).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_browser_handoff_link',
    title: 'Prepare a browser checkout link',
    description: 'Return a FaxOnWeb URL for the user to open manually. Only include country, page count and language. Never supply a fax number, file or payment data. Does not open the browser, create an order, charge or send. Example: {"country": "JP", "pages": 2, "language": "ja"}',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      examples: [{"country": "JP", "pages": 2, "language": "ja"}],
      type: 'object',
      properties: {
        country: {
          type: 'string',
          description: 'Optional 2-letter ISO destination country code.',
        },
        pages: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'Optional estimated total page count (enforces destination limit if country is provided).',
        },
        language: {
          type: 'string',
          enum: SUPPORTED_LANGUAGES,
          description: 'Optional UI language (defaults to en).',
        },
      },
      additionalProperties: false,
    },
  },
];

function callTool(name, rawArgs, catalogDoc) {
  const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {};
  const data = catalogDoc.catalog;
  const lang = resolveLanguage(args.language);
  const localized = data.localizations[lang] ?? data.localizations.en;

  if (name === 'get_fax_service_info') {
    const officialUrls = Object.fromEntries(
      Object.entries(data.officialPaths).map(([key, path]) => [key, `${SITE_ORIGIN}${path}`]),
    );
    return toolResult({
      catalogVersion: catalogDoc.catalogVersion,
      language: lang,
      summary: localized.messages.serviceSummary,
      paymentDeliveryPolicy: localized.messages.paymentDeliveryPolicy,
      pricing: {
        currency: data.pricing.currency,
        basePriceUsd: formatCents(data.pricing.baseCents),
        basePages: data.pricing.basePages,
        additionalPagePriceUsd: formatCents(data.pricing.additionalPageCents),
        taxIncluded: data.pricing.taxIncluded,
      },
      limits: data.limits,
      destinationCount: data.destinations.length,
      policy: data.policy,
      unsupportedCapabilities: data.unsupportedCapabilities,
      officialUrls,
      privacyBoundary:
        'Read-only catalog server. Documents, recipient fax numbers, email addresses, and payment details are never accepted or transmitted by this MCP server.',
    });
  }

  if (name === 'list_supported_destinations') {
    const destinations = data.destinations.map((dest) => ({
      code: dest.code,
      name: localized.countryNames[dest.code] ?? data.localizations.en.countryNames[dest.code] ?? dest.code,
      dialCode: dest.dialCode,
      maxPages: dest.maxPages,
      guideUrl: getGuideUrl(data, lang, dest.code),
    }));
    return toolResult({
      catalogVersion: catalogDoc.catalogVersion,
      language: lang,
      count: destinations.length,
      destinations,
    });
  }

  if (name === 'estimate_fax_price') {
    const { dest, error } = findDestination(data, args.country);
    if (error) return toolResult({ error }, true);

    const pages = args.pages;
    if (typeof pages !== 'number' || !Number.isInteger(pages) || pages < 1) {
      return toolResult({ error: 'Pages must be an integer greater than or equal to 1.' }, true);
    }
    if (pages > dest.maxPages) {
      return toolResult(
        { error: `Maximum supported page count for ${dest.code} is ${dest.maxPages} pages (received ${pages}).` },
        true,
      );
    }

    const extraPages = Math.max(0, pages - data.pricing.basePages);
    const additionalCents = extraPages * data.pricing.additionalPageCents;
    const totalCents = data.pricing.baseCents + additionalCents;
    return toolResult({
      catalogVersion: catalogDoc.catalogVersion,
      language: lang,
      country: dest.code,
      countryName: localized.countryNames[dest.code] ?? dest.code,
      dialCode: dest.dialCode,
      pages,
      maxPages: dest.maxPages,
      currency: data.pricing.currency,
      basePages: data.pricing.basePages,
      basePriceUsd: formatCents(data.pricing.baseCents),
      additionalPages: extraPages,
      additionalPagePriceUsd: formatCents(data.pricing.additionalPageCents),
      additionalTotalUsd: formatCents(additionalCents),
      totalPriceUsd: formatCents(totalCents),
      taxIncluded: data.pricing.taxIncluded,
      captureCondition: data.policy.captureCondition,
      guideUrl: getGuideUrl(data, lang, dest.code),
      note: `${localized.messages.priceEstimate} Final page count and live price are verified by the FaxOnWeb server after you upload your document in the browser.`,
    });
  }

  if (name === 'create_browser_handoff_link') {
    let dest = null;
    if (args.country !== undefined) {
      const found = findDestination(data, args.country);
      if (found.error) return toolResult({ error: found.error }, true);
      dest = found.dest;
    }

    let pages = null;
    if (args.pages !== undefined) {
      if (typeof args.pages !== 'number' || !Number.isInteger(args.pages) || args.pages < 1) {
        return toolResult({ error: 'Pages must be an integer greater than or equal to 1.' }, true);
      }
      const limit = dest ? dest.maxPages : data.limits.maxPages;
      if (args.pages > limit) {
        return toolResult(
          { error: `Maximum supported page count${dest ? ` for ${dest.code}` : ''} is ${limit} pages (received ${args.pages}).` },
          true,
        );
      }
      pages = args.pages;
    }

    // Strict allowlist: never forward any extra caller fields (fax numbers, emails, filenames, etc.).
    const url = new URL('/ai-fax', SITE_ORIGIN);
    if (lang !== 'en') url.searchParams.set('lang', lang);
    if (dest) url.searchParams.set('country', dest.code);
    if (pages !== null) url.searchParams.set('pages', String(pages));
    url.searchParams.set('utm_source', 'ai-agent');

    return toolResult({
      url: url.toString(),
      language: lang,
      country: dest?.code ?? null,
      pages,
      createsOrder: false,
      message: localized.messages.browserHandoff,
    });
  }

  return null;
}

export function handleRequest(message, catalogDoc) {
  if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0') {
    return {
      jsonrpc: '2.0',
      id: message?.id ?? null,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const hasId = Object.hasOwn(message, 'id');
  const id = message.id;
  const method = message.method;
  const params = message.params;

  if (typeof method !== 'string') {
    if (!hasId) return null;
    return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid Request: missing method' } };
  }

  if (method === 'notifications/initialized' || (!hasId && method.startsWith('notifications/'))) {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOL_DEFINITIONS } };
  }

  if (method === 'tools/call') {
    if (!params || typeof params !== 'object' || typeof params.name !== 'string') {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid params: tool name is required' } };
    }
    const result = callTool(params.name, params.arguments, catalogDoc);
    if (!result) {
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${params.name}` } };
    }
    return { jsonrpc: '2.0', id, result };
  }

  if (!hasId) return null;
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}

function startStdioServer() {
  const catalogDoc = loadCatalog();
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
      return;
    }
    const response = handleRequest(parsed, catalogDoc);
    if (response !== null) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  });
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return import.meta.url === pathToFileURL(process.argv[1]).href;
  }
}

if (isMainModule()) {
  startStdioServer();
}
