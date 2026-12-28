import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmdirSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { handleRequest, loadCatalog } from './index.mjs';

const SERVER_PATH = fileURLToPath(new URL('./index.mjs', import.meta.url));
const catalog = loadCatalog();

function sendStdio(messages) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_PATH], { stdio: ['pipe', 'pipe', 'pipe'] });
    const responses = [];
    let stderr = '';
    const rl = createInterface({ input: child.stdout });
    rl.on('line', (line) => responses.push(JSON.parse(line)));
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`Server exited ${code}: ${stderr}`));
      else resolve(responses);
    });
    for (const msg of messages) {
      child.stdin.write(`${typeof msg === 'string' ? msg : JSON.stringify(msg)}\n`);
    }
    child.stdin.end();
  });
}

describe('faxonweb-mcp read-only server', () => {
  it('completes MCP initialize, ping, tools/list, and handles invalid JSON without crashing', async () => {
    const responses = await sendStdio([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      '{not-valid-json',
      { jsonrpc: '2.0', id: 2, method: 'ping' },
      { jsonrpc: '2.0', id: 3, method: 'tools/list' },
    ]);
    assert.equal(responses.length, 4);
    assert.equal(responses[0].result.protocolVersion, '2024-11-05');
    assert.equal(responses[0].result.serverInfo.name, 'faxonweb-mcp');
    assert.equal(responses[1].error.code, -32700);
    assert.deepEqual(responses[2].result, {});
    assert.deepEqual(
      responses[3].result.tools.map((tool) => tool.name),
      [
        'get_fax_service_info',
        'list_supported_destinations',
        'estimate_fax_price',
        'create_browser_handoff_link',
      ],
    );
  });

  it('returns localized service info and falls back to English for unknown language', () => {
    const ja = handleRequest(
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_fax_service_info', arguments: { language: 'ja' } } },
      catalog,
    );
    const jaData = JSON.parse(ja.result.content[0].text);
    assert.equal(jaData.language, 'ja');
    assert.equal(jaData.pricing.basePriceUsd, '2.89');
    assert.equal(jaData.destinationCount, 29);

    const fallback = handleRequest(
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_fax_service_info', arguments: { language: 'xx' } } },
      catalog,
    );
    assert.equal(JSON.parse(fallback.result.content[0].text).language, 'en');
  });

  it('lists all 29 supported destinations with localized names', () => {
    const res = handleRequest(
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_supported_destinations', arguments: { language: 'de' } } },
      catalog,
    );
    const data = JSON.parse(res.result.content[0].text);
    assert.equal(data.count, 29);
    const de = data.destinations.find((item) => item.code === 'DE');
    assert.equal(de.name, 'Deutschland');
    assert.equal(de.dialCode, '+49');
    assert.equal(de.guideUrl, 'https://www.faxonweb.com/send-fax-to-germany?lang=de');
  });

  it('calculates exact USD prices and enforces BR/CN/global page caps and input validation', () => {
    const cases = [
      [{ country: 'us', pages: 1 }, '2.89'],
      [{ country: 'US', pages: 5 }, '2.89'],
      [{ country: 'US', pages: 6 }, '3.28'],
      [{ country: 'US', pages: 10 }, '4.84'],
      [{ country: 'BR', pages: 5 }, '2.89'],
      [{ country: 'CN', pages: 3 }, '2.89'],
    ];
    for (const [args, expectedTotal] of cases) {
      const res = handleRequest(
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'estimate_fax_price', arguments: args } },
        catalog,
      );
      assert.equal(res.result.isError, undefined);
      assert.equal(JSON.parse(res.result.content[0].text).totalPriceUsd, expectedTotal);
    }

    const errors = [
      { country: 'BR', pages: 6 },
      { country: 'CN', pages: 4 },
      { country: 'ZZ', pages: 2 },
      { country: 'US', pages: 0 },
      { country: 'US', pages: 2.5 },
      { country: 'US', pages: 201 },
    ];
    for (const args of errors) {
      const res = handleRequest(
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'estimate_fax_price', arguments: args } },
        catalog,
      );
      assert.equal(res.result.isError, true, `Expected error for ${JSON.stringify(args)}`);
    }
  });

  it('builds safe handoff links and ignores unexpected private caller fields', () => {
    const res = handleRequest(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'create_browser_handoff_link',
          arguments: {
            language: 'de',
            country: 'jp',
            pages: 7,
            faxNumber: '+81312345678',
            email: 'private@example.com',
          },
        },
      },
      catalog,
    );
    const data = JSON.parse(res.result.content[0].text);
    assert.equal(data.createsOrder, false);
    assert.equal(data.url, 'https://www.faxonweb.com/ai-fax?lang=de&country=JP&pages=7&utm_source=ai-agent');
    assert.equal(data.url.includes('private@example.com'), false);
    assert.equal(data.url.includes('12345678'), false);

    const invalid = handleRequest(
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'create_browser_handoff_link', arguments: { country: 'CN', pages: 5 } } },
      catalog,
    );
    assert.equal(invalid.result.isError, true);
  });

  it('starts stdio server when invoked through a symlink', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'faxonweb-mcp-link-'));
    const linkPath = join(dir, 'faxonweb-mcp');
    symlinkSync(SERVER_PATH, linkPath);
    try {
      const responses = await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [linkPath], { stdio: ['pipe', 'pipe', 'pipe'] });
        const out = [];
        let stderr = '';
        createInterface({ input: child.stdout }).on('line', (line) => out.push(JSON.parse(line)));
        child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
        child.on('error', reject);
        child.on('close', (code) => {
          if (code !== 0) reject(new Error(`Symlink server exited ${code}: ${stderr}`));
          else resolve(out);
        });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' })}\n`);
        child.stdin.end();
      });
      assert.deepEqual(responses, [{ jsonrpc: '2.0', id: 9, result: {} }]);
    } finally {
      unlinkSync(linkPath);
      rmdirSync(dir);
    }
  });
});

it('executes every advertised example locally with consistent release versions', async () => {
  const { readFileSync } = await import('node:fs');
  const call = (method, params = {}) => handleRequest({ jsonrpc: '2.0', id: 1, method, params }, catalog).result;
  const version = call('initialize').serverInfo.version;
  for (const file of ['package.json', 'manifest.json', 'server.json']) {
    assert.equal(JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')).version, version);
  }
  const tools = call('tools/list').tools;
  assert.equal(tools.length, 4);
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.ok(tool.inputSchema.examples.length);
    for (const args of tool.inputSchema.examples) {
      const result = call('tools/call', { name: tool.name, arguments: args });
      assert.ok(!result.isError);
      const data = JSON.parse(result.content[0].text);
      assert.equal(data.language, args.language);
      if (tool.name === 'estimate_fax_price') assert.equal(data.totalPriceUsd, '2.89');
      if (tool.name === 'create_browser_handoff_link') assert.equal(data.createsOrder, false);
      if (tool.name === 'list_supported_destinations') assert.equal(data.count, data.destinations.length);
      if (tool.name === 'get_fax_service_info') assert.ok(data.paymentDeliveryPolicy);
    }
  }
});
