import {
  LABELS,
  correlation,
  filterRows,
  group,
  quantile,
  stats,
  sum,
  type Filters,
  type Metric,
  type Row,
} from './analytics.ts';
import { regionalProfile, type Region } from './research.ts';

export const TOPICS = [
  'overview',
  'years',
  'regions',
  'platforms',
  'publishers',
  'ratings',
  'quality',
] as const;
export type Topic = (typeof TOPICS)[number];
export type AssistantOptions = {
  genres: string[];
  platforms: string[];
  publishers: string[];
};
export type AssistantToolContext = {
  data: Row[];
  rows: Row[];
  filters: Filters;
  topic: Topic;
  selectedIds: string[];
  options: AssistantOptions;
};
export type ViewProposal = {
  topic: Topic;
  patch: Partial<Filters>;
  summary: string;
  baseSignature: string;
};

const METRICS: Metric[] = ['global', 'na', 'eu', 'jp', 'other'];
const REGIONS: Region[] = ['na', 'eu', 'jp', 'other'];
const DIMENSIONS = ['genre', 'platform', 'publisher'] as const;

function object(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw Error('参数必须是对象');
  return input as Record<string, unknown>;
}
function only(input: Record<string, unknown>, fields: string[]) {
  if (Object.keys(input).some((key) => !fields.includes(key)))
    throw Error('包含未允许的参数');
}
function enumValue<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback?: T,
): T {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || !allowed.includes(value as T))
    throw Error('参数不在允许范围内');
  return value as T;
}
function limit(value: unknown, maximum: number, fallback: number) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > maximum)
    throw Error(`数量必须在 1—${maximum} 之间`);
  return Number(value);
}
function year(value: unknown) {
  if (!Number.isInteger(value) || Number(value) < 1980 || Number(value) > 2016)
    throw Error('年份必须是 1980—2016 的整数');
  return Number(value);
}
function round(value: number | null, digits = 4) {
  return value === null || !Number.isFinite(value)
    ? null
    : Number(value.toFixed(digits));
}
function compactRow(row: Row, metric: Metric) {
  return {
    id: row.id,
    name: row.name,
    platform: row.platform,
    year: row.year,
    genre: row.genre,
    publisher: row.publisher,
    sales: round(row[metric], 3),
    salesMetric: metric,
    globalSales: round(row.global, 3),
    criticScore: row.critic,
    userScore: row.user,
  };
}

export function filterSignature(filters: Filters, topic: string) {
  return JSON.stringify({ topic, ...filters });
}

function viewSummary(context: AssistantToolContext) {
  const { rows, filters, selectedIds } = context;
  const selected = new Set(selectedIds);
  const selection = rows.filter((row) => selected.has(row.id));
  const s = stats(rows, filters.metric);
  const criticN = rows.filter((row) => row.critic !== null).length;
  const userN = rows.filter((row) => row.user !== null).length;
  return {
    topic: context.topic,
    salesMetric: filters.metric,
    salesMetricLabel: LABELS[filters.metric],
    releaseYearRange: [filters.start, filters.end],
    playbackYear: context.topic === 'years' ? filters.year : null,
    platformVersionRecords: s.n,
    distinctGameNames: new Set(rows.map((row) => row.name)).size,
    totalSalesMillion: round(s.total, 3),
    meanSalesMillion: round(s.mean, 4),
    medianSalesMillion: round(s.median, 4),
    publisherCr5: round(s.cr5),
    publisherHhi: round(s.hhi),
    criticCoverage: rows.length ? round(criticN / rows.length) : null,
    criticN,
    userCoverage: rows.length ? round(userN / rows.length) : null,
    userN,
    selectedRecords: selection.length,
    selectedSalesMillion: round(sum(selection, filters.metric), 3),
    sensitivity: filters.trim ? '已排除当前样本销量最高 1%' : '保留全部记录',
  };
}

function groupSales(input: Record<string, unknown>, context: AssistantToolContext) {
  only(input, ['dimension', 'metric', 'limit']);
  const dimension = enumValue(input.dimension, DIMENSIONS);
  const metric = enumValue(input.metric, METRICS, context.filters.metric);
  const take = limit(input.limit, 12, 10);
  const total = sum(context.rows, metric);
  return {
    dimension,
    metric,
    metricLabel: LABELS[metric],
    sampleN: context.rows.length,
    groups: group(context.rows, dimension, metric)
      .slice(0, take)
      .map((item) => ({
        name: item.name,
        records: item.n,
        salesMillion: round(item.total, 3),
        share: total ? round(item.total / total) : null,
        meanMillion: round(item.mean, 4),
        medianMillion: round(item.median, 4),
      })),
  };
}

function rankGames(input: Record<string, unknown>, context: AssistantToolContext) {
  only(input, ['metric', 'limit']);
  const metric = enumValue(input.metric, METRICS, context.filters.metric);
  const take = limit(input.limit, 10, 6);
  return {
    metric,
    metricLabel: LABELS[metric],
    sampleN: context.rows.length,
    games: [...context.rows]
      .filter((row) => row[metric] > 0)
      .sort((a, b) => b[metric] - a[metric] || a.id.localeCompare(b.id))
      .slice(0, take)
      .map((row, index) => ({ rank: index + 1, ...compactRow(row, metric) })),
  };
}

function regionAnalysis(input: Record<string, unknown>, context: AssistantToolContext) {
  only(input, ['region']);
  const region = enumValue(input.region, REGIONS);
  const profile = regionalProfile(context.rows, region);
  return {
    region,
    regionLabel: LABELS[region],
    sampleN: context.rows.length,
    kpi: {
      totalSalesMillion: round(profile.total, 3),
      fourRegionShare: round(profile.share),
      positiveSalesRecords: profile.records,
      medianMillion: round(profile.median, 4),
      criticCoverage: round(profile.criticCoverage),
      platformCr3: round(profile.platformCr3),
    },
    genreDeviation: profile.genres.slice(0, 12).map((item) => ({
      genre: item.genre,
      salesMillion: round(item.sales, 3),
      regionShare: round(item.regionShare),
      fourRegionBenchmarkShare: round(item.benchmarkShare),
      percentagePointDifference: round(item.delta, 2),
      locationQuotient: round(item.lq, 3),
    })),
    topPlatforms: profile.platforms.slice(0, 8).map((item) => ({
      platform: item.name,
      records: item.n,
      salesMillion: round(item.total, 3),
      share: profile.total ? round(item.total / profile.total) : null,
    })),
    representativeGames: profile.games.slice(0, 8).map((item) => ({
      regionRank: item.regionRank,
      globalRank: item.globalRank,
      regionContribution: round(item.regionContribution),
      ...compactRow(item.row, region),
    })),
  };
}

function comparePeriods(input: Record<string, unknown>, context: AssistantToolContext) {
  only(input, ['startA', 'endA', 'startB', 'endB', 'dimension', 'metric']);
  const startA = year(input.startA),
    endA = year(input.endA),
    startB = year(input.startB),
    endB = year(input.endB);
  if (startA > endA || startB > endB) throw Error('年份区间起点不能晚于终点');
  const dimension = enumValue(input.dimension, DIMENSIONS, 'genre');
  const metric = enumValue(input.metric, METRICS, context.filters.metric);
  const base = { ...context.filters, year: null, metric };
  const a = filterRows(context.data, { ...base, start: startA, end: endA });
  const b = filterRows(context.data, { ...base, start: startB, end: endB });
  const totalA = sum(a, metric),
    totalB = sum(b, metric);
  const shares = (rows: Row[], total: number) =>
    new Map(group(rows, dimension, metric).map((g) => [g.name, total ? g.total / total : 0]));
  const ga = shares(a, totalA),
    gb = shares(b, totalB);
  const names = new Set([...ga.keys(), ...gb.keys()]);
  const describe = (rows: Row[]) => {
    const s = stats(rows, metric);
    return {
      records: s.n,
      distinctGames: new Set(rows.map((row) => row.name)).size,
      salesMillion: round(s.total, 3),
      meanMillion: round(s.mean, 4),
      medianMillion: round(s.median, 4),
    };
  };
  return {
    metric,
    dimension,
    periodA: { range: [startA, endA], ...describe(a) },
    periodB: { range: [startB, endB], ...describe(b) },
    salesChange:
      totalA > 0 ? round((totalB - totalA) / totalA) : totalB === 0 ? 0 : null,
    structureChange: [...names]
      .map((name) => ({
        name,
        shareA: round(ga.get(name) ?? 0),
        shareB: round(gb.get(name) ?? 0),
        percentagePointChange: round(((gb.get(name) ?? 0) - (ga.get(name) ?? 0)) * 100, 2),
      }))
      .sort((x, y) => Math.abs(y.percentagePointChange ?? 0) - Math.abs(x.percentagePointChange ?? 0))
      .slice(0, 10),
  };
}

function ratingRelationship(input: Record<string, unknown>, context: AssistantToolContext) {
  only(input, ['score', 'metric']);
  const score = enumValue(input.score, ['critic', 'user'] as const, 'critic');
  const metric = enumValue(input.metric, METRICS, context.filters.metric);
  const rated = context.rows.filter((row) => row[score] !== null);
  const q1 = quantile(rated.map((row) => row[score]!), 0.25);
  const q2 = quantile(rated.map((row) => row[score]!), 0.5);
  const q3 = quantile(rated.map((row) => row[score]!), 0.75);
  const ranges = [
    { label: 'Q1 低分组', min: -Infinity, max: q1 },
    { label: 'Q2', min: q1, max: q2 },
    { label: 'Q3', min: q2, max: q3 },
    { label: 'Q4 高分组', min: q3, max: Infinity },
  ];
  const relation = correlation(context.rows, score, metric);
  return {
    score,
    metric,
    sampleN: context.rows.length,
    completePairN: relation.n,
    coverage: context.rows.length ? round(rated.length / context.rows.length) : null,
    spearmanRho: round(relation.rho),
    interpretation:
      relation.rho === null ? '样本不足 30 条或变量无变化，无法计算' : '相关性仅描述单调关系，不代表因果',
    scoreGroups: ranges.map((range, index) => {
      const rows = rated.filter((row) => {
        const value = row[score]!;
        return value >= range.min && (index === 3 ? value <= range.max : value < range.max);
      });
      return {
        label: range.label,
        records: rows.length,
        scoreMin: rows.length ? round(Math.min(...rows.map((row) => row[score]!)), 2) : null,
        scoreMax: rows.length ? round(Math.max(...rows.map((row) => row[score]!)), 2) : null,
        meanSalesMillion: rows.length ? round(sum(rows, metric) / rows.length, 4) : null,
        medianSalesMillion: rows.length ? round(quantile(rows.map((row) => row[metric]), 0.5), 4) : null,
      };
    }),
  };
}

function proposed(input: Record<string, unknown>, context: AssistantToolContext) {
  const fields = ['topic', 'start', 'end', 'year', 'genres', 'platforms', 'publishers', 'metric', 'trim'];
  only(input, fields);
  const topic = enumValue(input.topic, TOPICS, context.topic);
  const patch: Partial<Filters> = {};
  if (input.start !== undefined) patch.start = year(input.start);
  if (input.end !== undefined) patch.end = year(input.end);
  const start = patch.start ?? context.filters.start,
    end = patch.end ?? context.filters.end;
  if (start > end) throw Error('起始年份不能晚于结束年份');
  if (input.year === null) patch.year = null;
  else if (input.year !== undefined) {
    patch.year = year(input.year);
    if (topic !== 'years') throw Error('单年筛选只适用于发行年代专题');
    if (patch.year < start || patch.year > end) throw Error('单年必须位于年份区间内');
  }
  for (const key of ['genres', 'platforms', 'publishers'] as const) {
    if (input[key] === undefined) continue;
    if (!Array.isArray(input[key]) || input[key].length > 20 || input[key].some((v) => typeof v !== 'string'))
      throw Error(`${key} 必须是最多 20 项的字符串数组`);
    const allowed = context.options[key];
    if (input[key].some((value) => !allowed.includes(value as string)))
      throw Error(`${key} 中包含不存在的值`);
    patch[key] = [...new Set(input[key] as string[])];
  }
  if (input.metric !== undefined) patch.metric = enumValue(input.metric, METRICS);
  if (input.trim !== undefined) {
    if (typeof input.trim !== 'boolean') throw Error('trim 必须是布尔值');
    patch.trim = input.trim;
  }
  if (topic !== 'years' && patch.year === undefined) patch.year = null;
  const parts = [
    topic !== context.topic ? `切换到 ${topic}` : '',
    patch.start !== undefined || patch.end !== undefined ? `限定 ${start}—${end} 年` : '',
    patch.metric ? `使用${LABELS[patch.metric]}销量` : '',
    patch.genres ? `类型 ${patch.genres.join('、') || '全部'}` : '',
    patch.platforms ? `平台 ${patch.platforms.join('、') || '全部'}` : '',
    patch.publishers ? `发行商 ${patch.publishers.join('、') || '全部'}` : '',
    patch.trim !== undefined ? (patch.trim ? '排除头部 1%' : '保留头部记录') : '',
  ].filter(Boolean);
  return {
    proposal: {
      topic,
      patch,
      summary: parts.join('；') || '保持当前页面条件',
      baseSignature: filterSignature(context.filters, context.topic),
    } satisfies ViewProposal,
  };
}

export function executeAssistantTool(name: string, rawInput: unknown, context: AssistantToolContext) {
  const input = object(rawInput);
  switch (name) {
    case 'summarize_current_view':
      only(input, []);
      return viewSummary(context);
    case 'group_sales':
      return groupSales(input, context);
    case 'rank_games':
      return rankGames(input, context);
    case 'regional_profile':
      return regionAnalysis(input, context);
    case 'compare_periods':
      return comparePeriods(input, context);
    case 'rating_relationship':
      return ratingRelationship(input, context);
    case 'propose_view_change':
      return proposed(input, context);
    default:
      throw Error('未知的数据工具');
  }
}

export type StreamToolCall = {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
};
export type StreamResult = {
  content: string;
  reasoningContent: string;
  toolCalls: StreamToolCall[];
  finishReason: string | null;
  model: string;
  usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null;
};

export async function consumeDeepSeekSSE(
  response: Response,
  onText: (text: string) => void = () => {},
): Promise<StreamResult> {
  if (!response.ok || !response.body) throw Error(`请求失败（${response.status}）`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', content = '', reasoningContent = '', finishReason: string | null = null, model = '';
  let usage: StreamResult['usage'] = null;
  const calls = new Map<number, StreamToolCall>();
  const consume = (event: string) => {
    const errorEvent = /^event:\s*error\s*$/m.test(event);
    for (const line of event.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;
      const packet = JSON.parse(raw) as Record<string, unknown>;
      if (errorEvent)
        throw Error(
          typeof packet.message === 'string'
            ? packet.message
            : 'DeepSeek 流式响应中断。',
        );
      model = typeof packet.model === 'string' ? packet.model : model;
      if (packet.usage && typeof packet.usage === 'object') usage = packet.usage as StreamResult['usage'];
      const choice = Array.isArray(packet.choices) ? packet.choices[0] as Record<string, unknown> | undefined : undefined;
      if (!choice) continue;
      if (typeof choice.finish_reason === 'string') finishReason = choice.finish_reason;
      const delta = choice.delta as Record<string, unknown> | undefined;
      if (!delta) continue;
      if (typeof delta.content === 'string') {
        content += delta.content;
        onText(delta.content);
      }
      if (typeof delta.reasoning_content === 'string') reasoningContent += delta.reasoning_content;
      if (Array.isArray(delta.tool_calls)) for (const rawCall of delta.tool_calls) {
        const part = rawCall as Record<string, unknown>;
        const index = Number(part.index ?? 0);
        const current = calls.get(index) ?? { id: '', type: 'function' as const, function: { name: '', arguments: '' } };
        if (typeof part.id === 'string') current.id += part.id;
        const fn = part.function as Record<string, unknown> | undefined;
        if (typeof fn?.name === 'string') current.function.name += fn.name;
        if (typeof fn?.arguments === 'string') current.function.arguments += fn.arguments;
        calls.set(index, current);
      }
    }
  };
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() ?? '';
    for (const event of events) consume(event);
    if (done) break;
  }
  if (buffer.trim()) consume(buffer);
  return { content, reasoningContent, toolCalls: [...calls].sort(([a], [b]) => a - b).map(([, call]) => call), finishReason, model, usage };
}

export function trimMessages<T extends { content?: unknown }>(messages: T[], maxMessages = 20, maxChars = 30000) {
  const kept: T[] = [];
  let characters = 0;
  for (let index = messages.length - 1; index >= 0 && kept.length < maxMessages; index--) {
    const message = messages[index];
    const size = typeof message.content === 'string' ? message.content.length : JSON.stringify(message.content ?? '').length;
    if (kept.length && characters + size > maxChars) break;
    kept.unshift(message);
    characters += size;
  }
  return kept;
}
