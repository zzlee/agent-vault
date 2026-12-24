import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { VaultDB } from '../src/core/db.js';
import { startMcpHttpServer } from '../src/mcp/server.js';

describe('MCP Server (Streamable HTTP & SSE)', () => {
  let server: http.Server;
  let tmpDir: string;
  const port = 3987;
  const host = '127.0.0.1';

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-mcp-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    new VaultDB(dbPath).close();
    server = await startMcpHttpServer({ port, host, dbPath });
  });

  after(() => {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('responds to health check endpoint', async () => {
    const res = await fetch(`http://${host}:${port}/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.name, 'agent-vault');
    assert.ok(data.endpoints.streamableHttp);
    assert.ok(data.endpoints.sse);
  });

  it('rejects foreign origins before dispatching REST, MCP, or legacy SSE requests', async () => {
    for (const [method, route] of [['GET', '/api/stats'], ['OPTIONS', '/mcp'], ['POST', '/mcp'], ['GET', '/sse'], ['POST', '/messages']]) {
      const res = await fetch(`http://${host}:${port}${route}`, {
        method,
        headers: { Origin: 'https://other.example', ...(method === 'OPTIONS' && { 'Access-Control-Request-Method': 'POST' }) },
      });
      assert.equal(res.status, 403, `${method} ${route}`);
      assert.equal(res.headers.get('access-control-allow-origin'), null);
    }
  });

  it('supports modern Streamable HTTP client (/mcp) with tools listing and execution', async () => {
    const client = new Client({ name: 'test-streamable-client', version: '1.0.0' }, { capabilities: {} });
    const transport = new StreamableHTTPClientTransport(new URL(`http://${host}:${port}/mcp`));

    await client.connect(transport);

    // List tools
    const tools = await client.listTools();
    const toolNames = tools.tools.map((t) => t.name);
    assert.ok(toolNames.includes('vault_search'));
    assert.ok(toolNames.includes('vault_get_stats'));
    assert.ok(toolNames.includes('vault_list_sessions'));
    assert.ok(toolNames.includes('vault_list_workspaces'));
    assert.ok(toolNames.includes('vault_get_session'));
    assert.ok(toolNames.includes('vault_sync'));

    // Execute vault_get_stats
    const statsResult = await client.callTool({ name: 'vault_get_stats', arguments: {} });
    assert.ok(statsResult.content && statsResult.content.length > 0);
    assert.equal(statsResult.content[0].type, 'text');
    const stats = JSON.parse(statsResult.content[0].text);
    assert.ok(typeof stats.totalSessions === 'number');
    assert.ok(stats.agentDescriptions && typeof stats.agentDescriptions === 'object');

    // Execute vault_list_workspaces
    const wsResult = await client.callTool({ name: 'vault_list_workspaces', arguments: { limit: 5 } });
    assert.ok(wsResult.content && wsResult.content.length > 0);
    const workspaces = JSON.parse(wsResult.content[0].text);
    assert.ok(Array.isArray(workspaces));

    // Execute vault_list_sessions
    const listResult = await client.callTool({ name: 'vault_list_sessions', arguments: { limit: 5 } });
    assert.ok(listResult.content && listResult.content.length > 0);
    const sessions = JSON.parse(listResult.content[0].text);
    assert.ok(Array.isArray(sessions));

    await client.close();
  });

  it('supports multiple concurrent Streamable HTTP clients without collision', async () => {
    const client1 = new Client({ name: 'client-1', version: '1.0.0' }, { capabilities: {} });
    const client2 = new Client({ name: 'client-2', version: '1.0.0' }, { capabilities: {} });

    const transport1 = new StreamableHTTPClientTransport(new URL(`http://${host}:${port}/mcp`));
    const transport2 = new StreamableHTTPClientTransport(new URL(`http://${host}:${port}/mcp`));

    await client1.connect(transport1);
    await client2.connect(transport2);

    const res1 = await client1.callTool({ name: 'vault_get_stats', arguments: {} });
    const res2 = await client2.callTool({ name: 'vault_get_stats', arguments: {} });

    assert.equal(res1.content[0].type, 'text');
    assert.equal(res2.content[0].type, 'text');

    await client1.close();
    await client2.close();
  });

  it('supports legacy SSE client (/sse) and /messages endpoint', async () => {
    const client = new Client({ name: 'test-sse-client', version: '1.0.0' }, { capabilities: {} });
    const transport = new SSEClientTransport(new URL(`http://${host}:${port}/sse`));

    await client.connect(transport);

    const tools = await client.listTools();
    assert.ok(tools.tools.length >= 5);

    const res = await client.callTool({ name: 'vault_get_stats', arguments: {} });
    assert.equal(res.content[0].type, 'text');

    await client.close();
  });
});
