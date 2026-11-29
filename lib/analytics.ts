export type Metric = 'global' | 'na' | 'eu' | 'jp' | 'other';
export type Row = {
  id: string;
  sourceRow: number;
  name: string;
  platform: string;
  year: number;
  genre: string;
  publisher: string;
  na: number;
  eu: number;
  jp: number;
  other: number;
  global: number;
  critic: number | null;
  user: number | null;
  criticCount: number | null;
  userCount: number | null;
  developer: string | null;
  rating: string | null;
  match: string;
  flags: string[];
};
export type Filters = {
  start: number;
  end: number;
  year: number | null;
  genres: string[];
  platforms: string[];
  publishers: string[];
  metric: Metric;
  trim: boolean;
};
export const DEFAULT: Filters = {
  start: 1980,
  end: 2016,
  year: null,
  genres: [],
  platforms: [],
  publishers: [],
  metric: 'global',
  trim: false,
};
export const REGIONS = [
  {
    key: 'na',
    name: '北美',
    en: 'NORTH AMERICA',
    color: '#53c9bd',
    coord: [-105, 42],
  },
  { key: 'eu', name: '欧洲', en: 'EUROPE', color: '#82a7ff', coord: [14, 51] },
  { key: 'jp', name: '日本', en: 'JAPAN', color: '#f1ad76', coord: [138, 36] },
  {
    key: 'other',
    name: '其他地区',
    en: 'OTHER REGIONS',
    color: '#ba9be4',
    coord: null,
  },
] as const;
export const LABELS: Record<Metric, string> = {
  global: '全球',
  na: '北美',
  eu: '欧洲',
  jp: '日本',
  other: '其他地区',
};
export const GENRES: Record<string, string> = {
  Action: '动作',
  Adventure: '冒险',
  Fighting: '格斗',
  Misc: '其他类型',
  Platform: '平台跳跃',
  Puzzle: '益智',
  Racing: '竞速',
  'Role-Playing': '角色扮演',
  Shooter: '射击',
  Simulation: '模拟',
  Sports: '体育',
  Strategy: '策略',
};
export const gn = (s: string) => GENRES[s] || s;
export const fmt = (n: number | null, d = 1) =>
  n === null || !Number.isFinite(n)
    ? '—'
    : n.toLocaleString('zh-CN', {
        maximumFractionDigits: d,
        minimumFractionDigits: d,
      });
export const pct = (n: number | null) =>
  n === null ? '—' : fmt(n * 100, 1) + '%';
export const sum = (rows: Row[], metric: Metric = 'global') =>
  rows.reduce((a, r) => a + r[metric], 0);
export function quantile(a: number[], p: number) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y),
    k = (s.length - 1) * p,
    i = Math.floor(k);
  return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (k - i);
}
export function group(
  rows: Row[],
  key: 'genre' | 'publisher' | 'platform',
  metric: Metric = 'global',
) {
  const map = new Map<string, Row[]>();
  for (const r of rows) {
    if (!map.has(r[key])) map.set(r[key], []);
    map.get(r[key])!.push(r);
  }
  return [...map]
    .map(([name, rs]) => ({
      name,
      total: sum(rs, metric),
      n: rs.length,
      mean: sum(rs, metric) / rs.length,
      median: quantile(
        rs.map((r) => r[metric]),
        0.5,
      ),
      rows: rs,
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
export function filterRows(rows: Row[], f: Filters) {
  let result = rows.filter(
    (r) =>
      r.year >= f.start &&
      r.year <= f.end &&
      (f.year === null || r.year === f.year) &&
      (!f.genres.length || f.genres.includes(r.genre)) &&
      (!f.platforms.length || f.platforms.includes(r.platform)) &&
      (!f.publishers.length || f.publishers.includes(r.publisher)),
  );
  if (f.trim && result.length) {
    const ids = new Set(
      [...result]
        .sort((a, b) => b[f.metric] - a[f.metric] || a.id.localeCompare(b.id))
        .slice(0, Math.ceil(result.length * 0.01))
        .map((r) => r.id),
    );
    result = result.filter((r) => !ids.has(r.id));
  }
  return result;
}
export function stats(rows: Row[], metric: Metric = 'global') {
  const total = sum(rows, metric),
    publishers = group(rows, 'publisher', metric);
  return {
    n: rows.length,
    total,
    mean: rows.length ? total / rows.length : 0,
    median: quantile(
      rows.map((r) => r[metric]),
      0.5,
    ),
    cr5: total
      ? publishers.slice(0, 5).reduce((a, p) => a + p.total, 0) / total
      : null,
    hhi: total
      ? publishers.reduce((a, p) => a + (p.total / total) ** 2, 0)
      : null,
  };
}
export function regions(rows: Row[]) {
  const total = REGIONS.reduce((a, r) => a + sum(rows, r.key), 0);
  return REGIONS.map((r) => ({
    ...r,
    total: sum(rows, r.key),
    share: total ? sum(rows, r.key) / total : 0,
    genre: group(rows, 'genre', r.key)[0]?.name,
    platform: group(rows, 'platform', r.key)[0]?.name,
  }));
}
export function preference(rows: Row[]) {
  const regional = regions(rows),
    all = regional.reduce((a, r) => a + r.total, 0);
  return group(rows, 'genre').flatMap((g) => {
    const worldwide = REGIONS.reduce((a, r) => a + sum(g.rows, r.key), 0);
    return regional.map((r) => {
      const total = sum(g.rows, r.key),
        share = r.total ? total / r.total : null;
      return {
        genre: g.name,
        region: r.key,
        total,
        share,
        lq:
          share !== null && worldwide && all ? share / (worldwide / all) : null,
      };
    });
  });
}
export function ranks(values: number[]) {
  const sorted = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v),
    out = Array(values.length).fill(0);
  for (let i = 0; i < sorted.length;) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].v === sorted[i].v) j++;
    for (let k = i; k < j; k++) out[sorted[k].i] = (i + j - 1) / 2 + 1;
    i = j;
  }
  return out;
}
export function spearman(pairs: [number, number][], min = 30) {
  const clean = pairs.filter((p) => p.every(Number.isFinite)),
    n = clean.length;
  if (n < min) return { n, rho: null };
  const x = ranks(clean.map((p) => p[0])),
    y = ranks(clean.map((p) => p[1])),
    mx = x.reduce((a, b) => a + b, 0) / n,
    my = y.reduce((a, b) => a + b, 0) / n;
  let xy = 0,
    xx = 0,
    yy = 0;
  for (let i = 0; i < n; i++) {
    xy += (x[i] - mx) * (y[i] - my);
    xx += (x[i] - mx) ** 2;
    yy += (y[i] - my) ** 2;
  }
  return { n, rho: xx && yy ? xy / Math.sqrt(xx * yy) : null };
}
export function correlation(
  rows: Row[],
  score: 'critic' | 'user',
  metric: Metric,
) {
  return spearman(
    rows.filter((r) => r[score] !== null).map((r) => [r[score]!, r[metric]]),
  );
}
export function lorenz(rows: Row[], metric: Metric) {
  const sorted = rows.map((r) => r[metric]).sort((a, b) => a - b),
    total = sorted.reduce((a, b) => a + b, 0);
  let accumulated = 0;
  return [
    [0, 0],
    ...sorted.map((v, i) => {
      accumulated += v;
      return [
        ((i + 1) / sorted.length) * 100,
        total ? (accumulated / total) * 100 : 0,
      ];
    }),
  ];
}
export function sankey(rows: Row[]) {
  const ranking = group(rows, 'publisher', 'global')
    .map((p) => ({
      ...p,
      total: REGIONS.reduce((a, r) => a + sum(p.rows, r.key), 0),
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const top = ranking.slice(0, 6).map((p) => p.name),
    nodes = new Map<
      string,
      { name: string; display: string; kind: string; value: string }
    >(),
    links = new Map<
      string,
      { source: string; target: string; value: number }
    >();
  const add = (kind: string, value: string, display: string) => {
    const id = kind + ':' + value;
    nodes.set(id, { name: id, display, kind, value });
    return id;
  };
  const link = (source: string, target: string, value: number) => {
    if (!value) return;
    const k = source + '|' + target;
    const old = links.get(k);
    links.set(k, { source, target, value: (old?.value || 0) + value });
  };
  for (const r of rows) {
    const p = add(
        'publisher',
        top.includes(r.publisher) ? r.publisher : '__other',
        top.includes(r.publisher) ? r.publisher : '其他发行商',
      ),
      g = add('genre', r.genre, gn(r.genre));
    for (const region of REGIONS) {
      const dest = add('region', region.key, region.name);
      link(p, g, r[region.key]);
      link(g, dest, r[region.key]);
    }
  }
  return { nodes: [...nodes.values()], links: [...links.values()], top };
}
export function color(name: string) {
  // Type colors are deliberately distinct; hashing alone caused collisions.
  const genreColors: Record<string, string> = {
    Action: '#2457f5',
    Adventure: '#e45d75',
    Fighting: '#8b63d9',
    Misc: '#77834f',
    Platform: '#f08a36',
    Puzzle: '#b28a17',
    Racing: '#00a6bd',
    'Role-Playing': '#16a394',
    Shooter: '#476db5',
    Simulation: '#765ab5',
    Sports: '#bd537a',
    Strategy: '#4d7d85',
  };
  if (genreColors[name]) return genreColors[name];
  const colors = [
    '#2457f5',
    '#16a394',
    '#f08a36',
    '#8b63d9',
    '#e45d75',
    '#00a6bd',
    '#77834f',
    '#d06b42',
    '#476db5',
    '#6f7785',
  ];
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return colors[h % colors.length];
}
export type CSVCell = string | number | boolean | null | undefined;
export function csvValue(v: CSVCell) {
  let s = String(v ?? '');
  if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export function makeCSV(headers: string[], data: CSVCell[][]) {
  return (
    '\ufeff' +
    [headers, ...data].map((row) => row.map(csvValue).join(',')).join('\r\n')
  );
}
