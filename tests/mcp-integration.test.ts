import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { getDb, seedDatasetIfEmpty } from '../server/db.ts';
import { createEvalUserAndToken } from '../server/auth.ts';
import { handleMcpRequest } from '../server/mcp.ts';

const db = getDb();
seedDatasetIfEmpty(db);

const EXPECTED_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

async function startTestMcpServer(): Promise<{ url: string; close: () => Promise<void> }> {
  const app = express();
  app.use(express.json());
  app.all('/mcp', (req, res) => {
    void handleMcpRequest(req, res);
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral MCP test port');
  }
  return {
    url: `http://127.0.0.1:${address.port}/mcp`,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

function parseSseOrJson(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
  const dataLine = trimmed
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('data:'));
  if (!dataLine) {
    throw new Error(`Unexpected MCP response format: ${trimmed.slice(0, 200)}`);
  }
  return JSON.parse(dataLine.slice(5).trim()) as Record<string, unknown>;
}

async function mcpRpc(url: string, token: string | null, body: Record<string, unknown>) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, payload: parseSseOrJson(text) };
}

test('MCP endpoint rejects missing or invalid bearer tokens with 401', async () => {
  const srv = await startTestMcpServer();
  try {
    const missing = await mcpRpc(srv.url, null, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    assert.equal(missing.status, 401);

    const invalid = await mcpRpc(srv.url, 'twg_invalid_token_value', {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
    });
    assert.equal(invalid.status, 401);
  } finally {
    await srv.close();
  }
});

test('MCP Streamable HTTP initializes, exposes all 8 tools with outputSchema, and enforces guardrails', async () => {
  const prevHours = process.env.ENFORCE_OPENING_HOURS;
  process.env.ENFORCE_OPENING_HOURS = 'false';
  const srv = await startTestMcpServer();
  try {
    const { token } = createEvalUserAndToken({
      diet: 'veg',
      allergens: ['peanuts'],
      city: 'Bengaluru',
      budget: 500,
    });

    // 1. Initialize handshake
    const init = await mcpRpc(srv.url, token, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'twiggy-mcp-test', version: '1.0.0' },
      },
    });
    assert.equal(init.status, 200);
    assert.ok(init.payload.result);

    // 2. Verify all 8 tools exist and include outputSchema
    const list = await mcpRpc(srv.url, token, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
    });
    assert.equal(list.status, 200);
    const tools = ((list.payload.result as { tools?: Array<{ name: string; outputSchema?: unknown }> })?.tools) ?? [];
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, [...EXPECTED_TOOLS].sort());
    for (const tool of tools) {
      assert.ok(tool.outputSchema, `Tool ${tool.name} is missing outputSchema`);
    }

    // 3. Call search_restaurants and verify structuredContent + diet/allergen safety
    const search = await mcpRpc(srv.url, token, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'search_restaurants',
        arguments: { city: 'Bengaluru', max_price: 350 },
      },
    });
    assert.equal(search.status, 200);
    const searchResult = search.payload.result as {
      isError?: boolean;
      structuredContent?: {
        success: boolean;
        data: {
          results: Array<{
            restaurant: { is_open: boolean };
            matching_dishes: Array<{ veg_type: string; allergens: string[] | null }>;
          }>;
        };
      };
    };
    assert.notEqual(searchResult.isError, true);
    assert.equal(searchResult.structuredContent?.success, true);
    const restaurants = searchResult.structuredContent?.data.results ?? [];
    assert.ok(restaurants.length > 0);
    for (const r of restaurants) {
      assert.equal(r.restaurant.is_open, true);
      for (const d of r.matching_dishes) {
        assert.equal(d.veg_type, 'veg');
        assert.ok(!(d.allergens ?? []).includes('peanut'));
      }
    }

    // 4. Call add_to_cart with a peanut-containing veg dish — must return error
    const peanutDish = db
      .prepare("SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.is_open = 1 AND d.veg_type = 'veg' AND d.allergens_json LIKE '%peanut%' LIMIT 1")
      .get() as { id: string };
    const blocked = await mcpRpc(srv.url, token, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'add_to_cart',
        arguments: { dish_id: peanutDish.id, quantity: 1 },
      },
    });
    assert.equal(blocked.status, 200);
    const blockedResult = blocked.payload.result as {
      isError?: boolean;
      content?: Array<{ text: string }>;
    };
    assert.equal(blockedResult.isError, true);
    assert.match(blockedResult.content?.[0]?.text ?? '', /ALLERGEN_VIOLATION/);
  } finally {
    await srv.close();
    if (prevHours === undefined) delete process.env.ENFORCE_OPENING_HOURS;
    else process.env.ENFORCE_OPENING_HOURS = prevHours;
  }
});
