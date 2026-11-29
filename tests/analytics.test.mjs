import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT,
  REGIONS,
  filterRows,
  stats,
  regions,
  preference,
  spearman,
  correlation,
  sankey,
  lorenz,
  makeCSV,
  quantile,
} from '../lib/analytics.ts';
const read = (p) =>
  JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const rows = read('../public/data/games.json').rows;
const near = (a, b, epsilon = 1e-7) =>
  assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);
test('Python reference results agree with browser aggregation across four samples', () => {
  for (const fixture of read('./golden.json')) {
    const f = {
      ...DEFAULT,
      ...(fixture.name === 'jp-2000-2010'
        ? { start: 2000, end: 2010 }
        : fixture.name === 'PS3'
          ? { platforms: ['PS3'] }
          : fixture.name === 'empty'
            ? { platforms: ['DOES NOT EXIST'] }
            : {}),
      metric: fixture.metric,
    };
    const actual = stats(filterRows(rows, f), f.metric);
    for (const [key, value] of Object.entries(fixture.expected)) {
      if (value === null) assert.equal(actual[key], null);
      else near(actual[key], value);
    }
  }
});
test('selection uses region as a metric, never as a row filter', () =>
  assert.equal(
    filterRows(rows, { ...DEFAULT, metric: 'jp' }).length,
    rows.length,
  ));
test('combined year, genre, platform and publisher filters', () => {
  const r = filterRows(rows, {
    ...DEFAULT,
    start: 2006,
    end: 2008,
    year: 2006,
    genres: ['Sports'],
    platforms: ['Wii'],
    publishers: ['Nintendo'],
  });
  assert.ok(r.length);
  assert.ok(
    r.every(
      (x) =>
        x.year === 2006 &&
        x.platform === 'Wii' &&
        x.genre === 'Sports' &&
        x.publisher === 'Nintendo',
    ),
  );
});
test('top 1% trimming removes ceil(n/100), deterministically for each metric', () => {
  const subset = rows.slice(0, 101);
  for (const metric of ['global', 'jp']) {
    const got = filterRows(subset, { ...DEFAULT, trim: true, metric });
    assert.equal(got.length, 99);
    const expected = [...subset]
      .sort((a, b) => b[metric] - a[metric] || a.id.localeCompare(b.id))
      .slice(0, 2);
    assert.ok(expected.every((e) => !got.some((r) => r.id === e.id)));
  }
  assert.equal(
    filterRows(rows.slice(0, 1), { ...DEFAULT, trim: true }).length,
    0,
  );
});
test('regional share and type share use regional-sum denominators', () => {
  const rs = regions(rows);
  near(
    rs.reduce((a, r) => a + r.share, 0),
    1,
  );
  const pref = preference(rows);
  for (const r of REGIONS)
    near(
      pref.filter((p) => p.region === r.key).reduce((a, p) => a + p.share, 0),
      1,
    );
  const japan = pref.find(
    (p) => p.genre === 'Role-Playing' && p.region === 'jp',
  );
  assert.ok(japan.lq > 1);
});
test('Sankey conserves regional sales at publishers, genre nodes, and destinations', () => {
  for (const sample of [
    rows,
    rows.filter((r) => r.year === 2008),
    rows.filter((r) => r.platform === 'Wii'),
  ]) {
    const { nodes, links } = sankey(sample),
      total = sample.reduce((a, r) => a + r.na + r.eu + r.jp + r.other, 0);
    near(
      links
        .filter((l) => l.source.startsWith('publisher:'))
        .reduce((a, l) => a + l.value, 0),
      total,
    );
    near(
      links
        .filter((l) => l.target.startsWith('region:'))
        .reduce((a, l) => a + l.value, 0),
      total,
    );
    for (const n of nodes.filter((n) => n.kind === 'genre'))
      near(
        links
          .filter((l) => l.target === n.name)
          .reduce((a, l) => a + l.value, 0),
        links
          .filter((l) => l.source === n.name)
          .reduce((a, l) => a + l.value, 0),
      );
  }
});
test('Spearman uses average tied ranks and handles missing, tiny and constant data', () => {
  near(
    spearman(
      [
        [1, 1],
        [2, 2],
        [3, 3],
      ],
      3,
    ).rho,
    1,
  );
  near(
    spearman(
      [
        [1, 3],
        [2, 2],
        [3, 1],
      ],
      3,
    ).rho,
    -1,
  );
  near(
    spearman(
      [
        [1, 1],
        [1, 2],
        [3, 3],
      ],
      3,
    ).rho,
    Math.sqrt(3) / 2,
  );
  assert.equal(
    spearman([
      [1, 2],
      [2, 4],
    ]).rho,
    null,
  );
  assert.equal(spearman(Array.from({ length: 30 }, () => [1, 3])).rho, null);
  const rr = rows
    .slice(0, 35)
    .map((r, i) => ({ ...r, critic: i < 30 ? i : null, global: 35 - i }));
  near(correlation(rr, 'critic', 'global').rho, -1);
  assert.equal(correlation(rr, 'critic', 'global').n, 30);
});
test('Lorenz endpoints, monotonicity and quantiles', () => {
  const curve = lorenz(rows, 'global');
  assert.deepEqual(curve[0], [0, 0]);
  near(curve.at(-1)[0], 100);
  near(curve.at(-1)[1], 100);
  assert.ok(
    curve.every(
      (v, i) => i === 0 || (v[0] >= curve[i - 1][0] && v[1] >= curve[i - 1][1]),
    ),
  );
  near(quantile([0, 10], 0.05), 0.5);
});
test('empty/zero-valued samples do not produce Infinity or NaN', () => {
  assert.equal(stats([]).hhi, null);
  assert.deepEqual(sankey([]).links, []);
  const zero = [{ ...rows[0], na: 0, eu: 0, jp: 0, other: 0, global: 0 }];
  assert.equal(stats(zero).cr5, null);
  assert.ok(regions(zero).every((r) => r.share === 0));
  assert.ok(preference(zero).every((p) => p.lq === null));
});
test('CSV escapes quotes, newlines and spreadsheet formulas; includes BOM', () => {
  const csv = makeCSV(['name'], [['=1+1'], ['a"b'], ['line\nbreak']]);
  assert.ok(csv.startsWith('\ufeff'));
  assert.ok(csv.includes('"\'=1+1"'));
  assert.ok(csv.includes('"a""b"'));
  assert.ok(csv.includes('"line\nbreak"'));
});
test('fixed snapshot row identities, score bounds and audit consistency', () => {
  const a = read('../public/data/manifest.json').audit;
  assert.equal(a.validRows, rows.length);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  assert.equal(a.rawRows - a.exactDuplicates - a.excludedRows, rows.length);
  assert.equal(a.matched + a.ambiguous + a.unmatched, rows.length);
  for (const r of rows) {
    assert.ok(r.year >= 1980 && r.year <= 2016);
    assert.ok(r.critic === null || (r.critic >= 0 && r.critic <= 100));
    assert.ok(r.user === null || (r.user >= 0 && r.user <= 10));
    if (r.match === 'ambiguous') {
      assert.equal(r.critic, null);
      assert.equal(r.user, null);
    }
  }
});
