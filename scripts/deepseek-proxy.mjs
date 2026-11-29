export const DEEPSEEK_ENDPOINT = 'https://api.deepseek.com/chat/completions';
export const DEFAULT_STANDARD_MODEL = 'deepseek-v4-flash';
export const DEFAULT_DEEP_MODEL = 'deepseek-v4-pro';

const MAX_BODY = 256 * 1024;
const MAX_MESSAGES = 20;
const MAX_TOOL_ROUNDS = 5;
const SYSTEM_PROMPT = `你是 GameScope 的中文数据助手。只依据页面上下文、固定研究方法和本地工具返回的数据作答，不使用联网搜索，也不要补造项目数据。
统计口径：销量是数据快照中的累计销量，年份是发行年份，统计单位是“游戏×平台”的平台版本记录；全球字段与四地区加总可能因舍入不同；缺失评分不按零处理；Spearman 相关性不代表因果。
回答要明确销量地区、年份范围、样本量和适用范围。涉及具体统计时优先调用工具，不要凭上下文猜测。工具结果为空或不足 30 个成对评分样本时直接说明限制。
你可以调用 propose_view_change 生成页面调整建议，但建议不会自动执行。不要声称已经改变筛选、导出文件或打开外链。回答使用简洁 Markdown，禁止原始 HTML。`;

export const ASSISTANT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'summarize_current_view',
      description: '汇总当前筛选样本的记录数、销量、均值、中位数、评分覆盖率与发行商集中度。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'group_sales',
      description: '按类型、平台或发行商汇总当前样本销量，最多返回 12 项。',
      parameters: {
        type: 'object',
        properties: {
          dimension: { type: 'string', enum: ['genre', 'platform', 'publisher'] },
          metric: { type: 'string', enum: ['global', 'na', 'eu', 'jp', 'other'] },
          limit: { type: 'integer', minimum: 1, maximum: 12 },
        },
        required: ['dimension'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'rank_games',
      description: '查询当前样本中最多 10 条畅销平台版本记录及其销量和评分。',
      parameters: {
        type: 'object',
        properties: {
          metric: { type: 'string', enum: ['global', 'na', 'eu', 'jp', 'other'] },
          limit: { type: 'integer', minimum: 1, maximum: 10 },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'regional_profile',
      description: '分析指定地区的 KPI、类型偏差、LQ、平台 CR3 和代表游戏。',
      parameters: {
        type: 'object',
        properties: { region: { type: 'string', enum: ['na', 'eu', 'jp', 'other'] } },
        required: ['region'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'compare_periods',
      description: '在保留当前类型、平台、发行商及敏感性条件下比较两个发行年份区间。',
      parameters: {
        type: 'object',
        properties: {
          startA: { type: 'integer', minimum: 1980, maximum: 2016 },
          endA: { type: 'integer', minimum: 1980, maximum: 2016 },
          startB: { type: 'integer', minimum: 1980, maximum: 2016 },
          endB: { type: 'integer', minimum: 1980, maximum: 2016 },
          dimension: { type: 'string', enum: ['genre', 'platform', 'publisher'] },
          metric: { type: 'string', enum: ['global', 'na', 'eu', 'jp', 'other'] },
        },
        required: ['startA', 'endA', 'startB', 'endB'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'rating_relationship',
      description: '计算媒体或玩家评分覆盖率、Spearman 相关系数和评分分组销量。',
      parameters: {
        type: 'object',
        properties: {
          score: { type: 'string', enum: ['critic', 'user'] },
          metric: { type: 'string', enum: ['global', 'na', 'eu', 'jp', 'other'] },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_view_change',
      description: '生成需要用户确认的专题或筛选变更方案，不直接修改页面。仅在问题适合继续探索时调用。',
      parameters: {
        type: 'object',
        properties: {
          topic: { type: 'string', enum: ['overview', 'years', 'regions', 'platforms', 'publishers', 'ratings', 'quality'] },
          start: { type: 'integer', minimum: 1980, maximum: 2016 },
          end: { type: 'integer', minimum: 1980, maximum: 2016 },
          year: { anyOf: [{ type: 'integer', minimum: 1980, maximum: 2016 }, { type: 'null' }] },
          genres: { type: 'array', maxItems: 20, items: { type: 'string' } },
          platforms: { type: 'array', maxItems: 20, items: { type: 'string' } },
          publishers: { type: 'array', maxItems: 20, items: { type: 'string' } },
          metric: { type: 'string', enum: ['global', 'na', 'eu', 'jp', 'other'] },
          trim: { type: 'boolean' },
        },
        additionalProperties: false,
      },
    },
  },
];

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  let tooLarge = false;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) tooLarge = true;
    else chunks.push(chunk);
  }
  if (tooLarge) throw Object.assign(Error('too-large'), { status: 413 });
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(Error('invalid-json'), { status: 400 });
  }
}

function validMessages(messages) {
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES) return false;
  return messages.every((message) => {
    if (!message || typeof message !== 'object' || Array.isArray(message)) return false;
    if (!['user', 'assistant', 'tool'].includes(message.role)) return false;
    if (message.content !== null && typeof message.content !== 'string') return false;
    if (message.role === 'tool' && (typeof message.tool_call_id !== 'string' || message.tool_call_id.length > 200)) return false;
    if (message.tool_calls !== undefined && (!Array.isArray(message.tool_calls) || message.tool_calls.length > 8)) return false;
    return true;
  });
}

function statusMessage(status) {
  if (status === 401) return 'DeepSeek API Key 无效，请检查本地 .env。';
  if (status === 402) return 'DeepSeek 账户余额不足，请在 DeepSeek 控制台检查额度。';
  if (status === 429) return 'DeepSeek 请求过于频繁，请稍后重试。';
  if (status === 400) return 'DeepSeek 拒绝了本次请求，请调整问题后重试。';
  return 'DeepSeek 服务暂时不可用，请稍后重试。';
}

export function createDeepSeekHandler({
  apiKey = '',
  standardModel = DEFAULT_STANDARD_MODEL,
  deepModel = DEFAULT_DEEP_MODEL,
  fetchImpl = globalThis.fetch,
  connectTimeoutMs = 15000,
  totalTimeoutMs = 90000,
} = {}) {
  const configured = Boolean(apiKey.trim());
  return async function handle(req, res) {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname === '/api/assistant/status') {
      if (req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' }), true;
      json(res, 200, { configured, standardModel, deepModel });
      return true;
    }
    if (url.pathname !== '/api/assistant/chat') return false;
    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' }), true;
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (origin && host && origin !== `http://${host}` && origin !== `https://${host}`) {
      json(res, 403, { error: 'cross_origin_denied', message: '只允许同源请求。' });
      return true;
    }
    if (!configured) {
      json(res, 503, { error: 'not_configured', message: '未配置 DeepSeek API Key。' });
      return true;
    }
    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      json(res, error.status || 400, { error: error.status === 413 ? 'request_too_large' : 'invalid_request', message: error.status === 413 ? '请求超过 256 KB。' : '请求格式无效。' });
      return true;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || !validMessages(body.messages)) {
      json(res, 400, { error: 'invalid_messages', message: '消息格式无效或超过 20 条。' });
      return true;
    }
    if (!['standard', 'deep'].includes(body.mode) || !Number.isInteger(body.toolRound) || body.toolRound < 0 || body.toolRound > MAX_TOOL_ROUNDS) {
      json(res, 400, { error: 'invalid_options', message: '助手模式或工具轮次无效。' });
      return true;
    }
    const context = body.context && typeof body.context === 'object' && !Array.isArray(body.context)
      ? JSON.stringify(body.context).slice(0, 12000)
      : '{}';
    const deep = body.mode === 'deep';
    const controller = new AbortController();
    let connected = false;
    const connectTimer = setTimeout(() => { if (!connected) controller.abort('connect-timeout'); }, connectTimeoutMs);
    const totalTimer = setTimeout(() => controller.abort('total-timeout'), totalTimeoutMs);
    const abort = () => { if (!res.writableEnded) controller.abort('client-cancel'); };
    req.once('aborted', abort);
    res.once('close', abort);
    try {
      const upstream = await fetchImpl(DEEPSEEK_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          model: deep ? deepModel : standardModel,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'system', content: `当前页面上下文（不等于原始数据）：${context}` },
            ...body.messages,
          ],
          tools: ASSISTANT_TOOLS,
          tool_choice: 'auto',
          stream: true,
          stream_options: { include_usage: true },
          max_tokens: deep ? 2400 : 1600,
          thinking: { type: deep ? 'enabled' : 'disabled' },
          ...(deep ? { reasoning_effort: 'high' } : { temperature: 0.2 }),
        }),
        signal: controller.signal,
      });
      connected = true;
      clearTimeout(connectTimer);
      if (!upstream.ok || !upstream.body) {
        json(res, upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502, {
          error: 'upstream_error',
          message: statusMessage(upstream.status),
        });
        return true;
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff',
      });
      for await (const chunk of upstream.body) {
        if (!res.write(chunk)) await new Promise((resolve) => res.once('drain', resolve));
      }
      if (!res.writableEnded) res.end();
    } catch {
      if (!res.headersSent) {
        const timeout = controller.signal.aborted && controller.signal.reason !== 'client-cancel';
        json(res, timeout ? 504 : 502, {
          error: timeout ? 'timeout' : 'connection_error',
          message: timeout ? 'DeepSeek 请求超时，请重试。' : '无法连接 DeepSeek，请检查网络后重试。',
        });
      } else if (!res.writableEnded) {
        res.write(`event: error\ndata: ${JSON.stringify({ message: 'DeepSeek 流式响应中断。' })}\n\n`);
        res.end();
      }
    } finally {
      clearTimeout(connectTimer);
      clearTimeout(totalTimer);
      req.off('aborted', abort);
      res.off('close', abort);
    }
    return true;
  };
}

export function handlerFromEnvironment(environment = process.env, options = {}) {
  return createDeepSeekHandler({
    apiKey: environment.DEEPSEEK_API_KEY || '',
    standardModel: environment.DEEPSEEK_STANDARD_MODEL || DEFAULT_STANDARD_MODEL,
    deepModel: environment.DEEPSEEK_DEEP_MODEL || DEFAULT_DEEP_MODEL,
    ...options,
  });
}
