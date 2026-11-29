import {
  REGIONS,
  group,
  sum,
  quantile,
  stats,
  type Row,
  type Metric,
} from './analytics.ts';
export type Region = Exclude<Metric, 'global'>;
const REGION_KEYS: Region[] = ['na', 'eu', 'jp', 'other'];
export function regionalProfile(rows: Row[], region: Region) {
  const total = sum(rows, region),
    fourTotal = REGION_KEYS.reduce((n, key) => n + sum(rows, key), 0),
    positive = rows.filter((r) => r[region] > 0),
    rated = positive.filter((r) => r.critic !== null),
    genres = group(rows, 'genre')
      .map((g) => {
        const regionSales = sum(g.rows, region),
          benchmarkSales = REGION_KEYS.reduce(
            (n, key) => n + sum(g.rows, key),
            0,
          ),
          regionShare = total ? regionSales / total : null,
          benchmarkShare = fourTotal ? benchmarkSales / fourTotal : null;
        return {
          genre: g.name,
          sales: regionSales,
          regionShare,
          benchmarkShare,
          delta:
            regionShare === null || benchmarkShare === null
              ? null
              : (regionShare - benchmarkShare) * 100,
          lq:
            regionShare === null || !benchmarkShare
              ? null
              : regionShare / benchmarkShare,
        };
      })
      .sort((a, b) => Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0)),
    platforms = group(rows, 'platform', region).filter((g) => g.total > 0),
    globalRanks = new Map(
      [...rows]
        .filter((r) => r.global > 0)
        .sort((a, b) => b.global - a.global || a.id.localeCompare(b.id))
        .map((r, i) => [r.id, i + 1]),
    ),
    games = positive
      .sort((a, b) => b[region] - a[region] || a.id.localeCompare(b.id))
      .map((row, i) => {
        const gameRegions = REGION_KEYS.reduce((n, key) => n + row[key], 0);
        return {
          row,
          regionRank: i + 1,
          globalRank: globalRanks.get(row.id) ?? null,
          regionShare: total ? row[region] / total : null,
          regionContribution: gameRegions ? row[region] / gameRegions : null,
        };
      });
  return {
    region,
    total,
    fourTotal,
    share: fourTotal ? total / fourTotal : null,
    records: positive.length,
    median: positive.length ? stats(positive, region).median : null,
    criticCoverage: positive.length ? rated.length / positive.length : null,
    criticN: rated.length,
    genres,
    platforms,
    platformCr3: total
      ? platforms.slice(0, 3).reduce((n, p) => n + p.total, 0) / total
      : null,
    games,
  };
}
export function regionalContrast(rows: Row[], a: Region, b: Region) {
  const ta = sum(rows, a),
    tb = sum(rows, b);
  return group(rows, 'genre')
    .map((g) => {
      const left = ta ? sum(g.rows, a) / ta : null;
      const right = tb ? sum(g.rows, b) / tb : null;
      return {
        genre: g.name,
        left,
        right,
        delta: left === null || right === null ? null : (left - right) * 100,
      };
    })
    .sort((x, y) => Math.abs(y.delta ?? 0) - Math.abs(x.delta ?? 0));
}
export function regionalGames(rows: Row[], a: Region, b: Region) {
  const rank = (m: Region) =>
    new Map(
      [...rows]
        .filter((r) => r[m] > 0)
        .sort((x, y) => y[m] - x[m] || x.id.localeCompare(y.id))
        .map((r, i) => [r.id, i + 1]),
    );
  const ra = rank(a),
    rb = rank(b),
    ta = sum(rows, a),
    tb = sum(rows, b);
  return rows
    .filter((r) => r[a] + r[b] > 0)
    .map((r) => ({
      row: r,
      a: ra.get(r.id) ?? null,
      b: rb.get(r.id) ?? null,
      delta: ta && tb ? (r[a] / ta - r[b] / tb) * 100 : null,
    }))
    .sort((x, y) => Math.abs(y.delta ?? 0) - Math.abs(x.delta ?? 0))
    .slice(0, 8);
}
export function ratingCases(rows: Row[], metric: Metric) {
  const rated = rows.filter((r) => r.critic !== null),
    cutoff = quantile(
      rated.map((r) => r[metric]),
      0.75,
    );
  return {
    cutoff,
    n: rated.length,
    groups: [
      {
        key: 'acclaimed',
        name: '高分且畅销',
        description: '媒体 ≥ 80 · 销量 ≥ Q75',
        rows: rated.filter((r) => r.critic! >= 80 && r[metric] >= cutoff),
      },
      {
        key: 'hidden',
        name: '高分长尾',
        description: '媒体 ≥ 80 · 销量 < Q75',
        rows: rated.filter((r) => r.critic! >= 80 && r[metric] < cutoff),
      },
      {
        key: 'popular',
        name: '中低分畅销',
        description: '媒体 < 80 · 销量 ≥ Q75',
        rows: rated.filter((r) => r.critic! < 80 && r[metric] >= cutoff),
      },
      {
        key: 'longtail',
        name: '中低分长尾',
        description: '媒体 < 80 · 销量 < Q75',
        rows: rated.filter((r) => r.critic! < 80 && r[metric] < cutoff),
      },
    ],
  };
}
export function geographicMix(
  rows: Row[],
  key: 'genre' | 'platform' | 'publisher',
  metric: Metric,
) {
  return group(rows, key, metric).map((g) => ({
    name: g.name,
    total: g.total,
    regions: REGIONS.map((r) => ({ key: r.key, value: sum(g.rows, r.key) })),
  }));
}
