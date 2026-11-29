import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import {
  consumeDeepSeekSSE,
  executeAssistantTool,
  filterSignature,
} from '../lib/assistant.ts';
import { filterRows, stats, DEFAULT } from '../lib/analytics.ts';
import {
  createDeepSeekHandler,
  DEEPSEEK_ENDPOINT,
} from '../scripts/deepseek-proxy.mjs';

const rows = JSON.parse(
  readFileSync(new URL('../public/data/games.json', import.meta.url), 'utf8'),
).rows;
const options = {
  genres: [...new Set(rows.map((row) => row.genre))],
  platforms: [...new Set(rows.map((row) => row.platform))],
  publishers: [...new Set(rows.map((row) => row.publisher))],
};
function context(patch = {}, topic = 'overview') {
  const filters = { ...DEFAULT, ...patch };
  return {
    data: rows,
    rows: filterRows(rows, { ...filters, year: topic === 'years' ? filters.year : null }),
    filters,
    topic,
    selectedIds: [],
    options,
  };
}

test('assistant summary, grouping and rankings match page analytics and stay bounded', () => {
  const ctx = context({ start: 2000, end: 2010, metric: 'eu' });
  const summary = executeAssistantTool('summarize_current_view', {}, ctx);
  const expected = stats(ctx.rows, 'eu');
  assert.equal(summary.platformVersionRecords, expected.n);
  assert.equal(summary.totalSalesMillion, Number(expected.total.toFixed(3)));
  assert.equal(summary.medianSalesMillion, Number(expected.median.toFixed(4)));
  const grouped = executeAssistantTool('group_sales', { dimension: 'genre', limit: 12 }, ctx);
  assert.ok(grouped.groups.length <= 12);
  assert.ok(Math.abs(grouped.groups.reduce((n, item) => n + (item.share ?? 0), 0) - 1) < 0.001);
  const ranking = executeAssistantTool('rank_games', { metric: 'eu', limit: 10 }, ctx);
  assert.equal(ranking.games.length, 10);
  assert.ok(ranking.games.every((game, index) => index === 0 || ranking.games[index - 1].sales >= game.sales));
});

test('regional, period and rating tools cover composite filters and small samples', () => {
  const ctx = context({ genres: ['Role-Playing'], platforms: ['PS2', 'PS3'], trim: true });
  const region = executeAssistantTool('regional_profile', { region: 'jp' }, ctx);
  assert.equal(region.sampleN, ctx.rows.length);
  assert.ok(region.genreDeviation.length <= 12);
  assert.ok(region.topPlatforms.length <= 8);
  const periods = executeAssistantTool(
    'compare_periods',
    { startA: 2000, endA: 2005, startB: 2006, endB: 2010, dimension: 'platform' },
    ctx,
  );
  assert.deepEqual(periods.periodA.range, [2000, 2005]);
  assert.ok(periods.structureChange.length <= 10);
  const tiny = { ...ctx, rows: ctx.rows.slice(0, 5) };
  const rating = executeAssistantTool('rating_relationship', { score: 'critic' }, tiny);
  assert.equal(rating.spearmanRho, null);
});

test('tool whitelist rejects invalid values and proposals never mutate page state', () => {
  const ctx = context();
  assert.throws(() => executeAssistantTool('group_sales', { dimension: 'country' }, ctx));
  assert.throws(() => executeAssistantTool('rank_games', { limit: 11 }, ctx));
  assert.throws(() => executeAssistantTool('regional_profile', { region: 'cn' }, ctx));
  assert.throws(() => executeAssistantTool('propose_view_change', { platforms: ['NOT_A_PLATFORM'] }, ctx));
  const before = structuredClone(ctx.filters);
  const result = executeAssistantTool(
    'propose_view_change',
    { topic: 'regions', start: 2000, end: 2010, metric: 'jp' },
    ctx,
  );
  assert.deepEqual(ctx.filters, before);
  assert.equal(result.proposal.topic, 'regions');
  assert.equal(result.proposal.baseSignature, filterSignature(before, 'overview'));
  assert.notEqual(result.proposal.baseSignature, filterSignature({ ...before, end: 2015 }, 'overview'));
});

test('fragmented DeepSeek SSE joins content, tool arguments and private reasoning', async () => {
  const encoder = new TextEncoder();
  const first = `data: ${JSON.stringify({
    model: 'deepseek-v4-pro',
    choices: [{
      delta: {
        reasoning_content: '内部思考',
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'group_', arguments: '{"dime' } }],
      },
      finish_reason: null,
    }],
  })}\n\n`;
  const second = `data: ${JSON.stringify({
    choices: [{
      delta: { tool_calls: [{ index: 0, function: { name: 'sales', arguments: 'nsion":"genre"}' } }] },
      finish_reason: 'tool_calls',
    }],
  })}\n\n`;
  const chunks = [first.slice(0, 37), first.slice(37), second, 'data: [DONE]\n\n'];
  const response = new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  }));
  const shown = [];
  const result = await consumeDeepSeekSSE(response, (text) => shown.push(text));
  assert.equal(result.reasoningContent, '内部思考');
  assert.equal(shown.join(''), '');
  assert.equal(result.toolCalls[0].function.name, 'group_sales');
  assert.deepEqual(JSON.parse(result.toolCalls[0].function.arguments), { dimension: 'genre' });
});

async function withServer(handler, run) {
  const server = http.createServer(async (request, response) => {
    if (!(await handler(request, response))) {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

test('proxy status and unconfigured errors never expose a key', async () => {
  const secret = 'should-never-appear';
  await withServer(createDeepSeekHandler({ apiKey: '' }), async (base) => {
    const status = await fetch(`${base}/api/assistant/status`).then((response) => response.json());
    assert.deepEqual(status, { configured: false, standardModel: 'deepseek-v4-flash', deepModel: 'deepseek-v4-pro' });
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'standard', toolRound: 0, messages: [{ role: 'user', content: secret }] }),
    });
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), new RegExp(secret));
  });
});

test('proxy uses fixed upstream, server authorization and streams SSE', async () => {
  let captured;
  const mockFetch = async (url, init) => {
    captured = { url, init, body: JSON.parse(init.body) };
    return new Response('data: {"model":"deepseek-v4-flash","choices":[{"delta":{"content":"回答"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  };
  await withServer(createDeepSeekHandler({ apiKey: 'local-secret', fetchImpl: mockFetch }), async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ mode: 'standard', toolRound: 0, messages: [{ role: 'user', content: '问题' }], context: { topic: 'overview' } }),
    });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /回答/);
  });
  assert.equal(captured.url, DEEPSEEK_ENDPOINT);
  assert.equal(captured.init.headers.Authorization, 'Bearer local-secret');
  assert.equal(captured.body.model, 'deepseek-v4-flash');
  assert.equal(captured.body.thinking.type, 'disabled');
});

test('proxy rejects cross-origin, oversized, excess-message and rate-limit cases safely', async () => {
  const rateLimited = createDeepSeekHandler({ apiKey: 'secret', fetchImpl: async () => new Response('', { status: 429 }) });
  await withServer(rateLimited, async (base) => {
    const cross = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.com' },
      body: JSON.stringify({ mode: 'standard', toolRound: 0, messages: [{ role: 'user', content: 'x' }] }),
    });
    assert.equal(cross.status, 403);
    await cross.text();
    const many = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'standard', toolRound: 0, messages: Array.from({ length: 21 }, () => ({ role: 'user', content: 'x' })) }),
    });
    assert.equal(many.status, 400);
    await many.text();
    const large = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(257 * 1024),
    });
    assert.equal(large.status, 413);
    await large.text();
    const limited = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'deep', toolRound: 1, messages: [{ role: 'user', content: 'x' }] }),
    });
    assert.equal(limited.status, 429);
    assert.doesNotMatch(await limited.text(), /secret/);
  });
});

test('proxy cancels timed-out upstream requests without exposing credentials', async () => {
  let aborted = false;
  const handler = createDeepSeekHandler({
    apiKey: 'timeout-secret',
    connectTimeoutMs: 15,
    totalTimeoutMs: 30,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          aborted = true;
          reject(new DOMException('aborted', 'AbortError'));
        });
      }),
  });
  await withServer(handler, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'standard', toolRound: 0, messages: [{ role: 'user', content: 'x' }] }),
    });
    assert.equal(response.status, 504);
    assert.doesNotMatch(await response.text(), /timeout-secret/);
  });
  assert.equal(aborted, true);
});
