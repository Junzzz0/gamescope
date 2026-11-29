import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { extname, join } from 'node:path';
import {
  regionalContrast,
  regionalGames,
  regionalProfile,
  ratingCases,
} from '../lib/research.ts';
import { mediaKey } from '../lib/media.ts';
const read = (p) =>
  JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const rows = read('../public/data/games.json').rows;
test('regional mirror uses independent denominators, swap reverses percentage-point differences', () => {
  const a = regionalContrast(rows, 'na', 'jp'),
    b = regionalContrast(rows, 'jp', 'na');
  assert.ok(Math.abs(a.reduce((n, g) => n + g.left, 0) - 1) < 1e-10);
  assert.ok(Math.abs(a.reduce((n, g) => n + g.right, 0) - 1) < 1e-10);
  for (const g of a)
    assert.ok(
      Math.abs(g.delta + b.find((x) => x.genre === g.genre).delta) < 1e-10,
    );
  assert.ok(
    regionalContrast(
      rows.filter((r) => r.year === 1980),
      'na',
      'jp',
    ).every((g) => g.delta === null),
  );
});
test('game contrasts preserve platform-record identity and never rank zero regional sales', () => {
  const pairs = regionalGames(rows, 'na', 'jp');
  assert.equal(new Set(pairs.map((p) => p.row.id)).size, pairs.length);
  for (const p of pairs) {
    assert.equal(p.a === null, p.row.na === 0);
    assert.equal(p.b === null, p.row.jp === 0);
  }
});
test('rating quadrants partition only complete critic samples, including threshold ties', () => {
  const result = ratingCases(rows, 'global');
  const ids = result.groups.flatMap((g) => g.rows.map((r) => r.id));
  assert.equal(ids.length, result.n);
  assert.equal(new Set(ids).size, result.n);
  assert.ok(
    result.groups
      .find((g) => g.key === 'hidden')
      .rows.every((r) => r.critic >= 80 && r.global < result.cutoff),
  );
  assert.equal(ratingCases([], 'global').n, 0);
});
test('regional profile shares, deltas, LQ, CR3 and rankings use one consistent denominator', () => {
  for (const region of ['na', 'eu', 'jp', 'other']) {
    const profile = regionalProfile(rows, region);
    const total = rows.reduce((n, row) => n + row[region], 0);
    const fourTotal = rows.reduce(
      (n, row) => n + row.na + row.eu + row.jp + row.other,
      0,
    );
    assert.ok(Math.abs(profile.total - total) < 1e-8);
    assert.ok(Math.abs(profile.share - total / fourTotal) < 1e-12);
    assert.ok(
      Math.abs(
        profile.genres.reduce((n, item) => n + item.regionShare, 0) - 1,
      ) < 1e-10,
    );
    assert.ok(
      Math.abs(
        profile.genres.reduce((n, item) => n + item.benchmarkShare, 0) - 1,
      ) < 1e-10,
    );
    for (const item of profile.genres) {
      assert.ok(
        Math.abs(item.delta - (item.regionShare - item.benchmarkShare) * 100) <
          1e-10,
      );
      if (item.benchmarkShare)
        assert.ok(
          Math.abs(item.lq - item.regionShare / item.benchmarkShare) < 1e-10,
        );
    }
    const cr3 =
      profile.platforms.slice(0, 3).reduce((n, item) => n + item.total, 0) /
      total;
    assert.ok(Math.abs(profile.platformCr3 - cr3) < 1e-12);
    assert.ok(
      profile.games.every((game, index) => game.regionRank === index + 1),
    );
    assert.ok(profile.games.every((game) => game.row[region] > 0));
    assert.ok(
      profile.games.every(
        (game, index, list) =>
          !index || list[index - 1].row[region] >= game.row[region],
      ),
    );
  }
});

test('local media manifest lists unique traceable WebP assets with matching checksums when present', () => {
  const media = read('../public/data/game-media.json');
  assert.ok(Array.isArray(media));
  assert.equal(
    new Set(media.map((item) => mediaKey(item.name, item.platform))).size,
    media.length,
  );
  for (const item of media) {
    assert.match(item.image, /^\/media\/games\/[a-z0-9-]+\.webp$/);
    assert.match(item.imageSourceUrl, /^https:\/\//);
    assert.match(item.detailUrl, /^https:\/\//);
    assert.ok(item.sourceName);
    assert.ok(!Number.isNaN(Date.parse(item.retrievedAt)));
    const asset = readFileSync(
      fileURLToPath(new URL(`../public${item.image}`, import.meta.url)),
    );
    assert.equal(asset.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(asset.subarray(8, 12).toString('ascii'), 'WEBP');
    assert.equal(createHash('sha256').update(asset).digest('hex'), item.sha256);
  }
});

test('removed geographic demo has no source, data, documentation or build residue', () => {
  const project = fileURLToPath(new URL('..', import.meta.url));
  const forbiddenPaths = [
    join(project, 'components', ['country', 'scenario.tsx'].join('-')),
    join(project, 'lib', ['scenario', '.ts'].join('')),
    join(project, 'scripts', ['build', 'scenario.py'].join('_')),
    join(project, 'public', ['scen', 'arios'].join('')),
    join(project, 'dist', 'client', ['scen', 'arios'].join('')),
  ];
  assert.ok(forbiddenPaths.every((path) => !existsSync(path)));
  const roots = [
    'app',
    'components',
    'lib',
    'scripts',
    'public',
    'dist/client',
  ];
  const files = [
    join(project, 'README.md'),
    join(project, 'DATA_DICTIONARY.md'),
  ];
  const visit = (path) => {
    if (!existsSync(path)) return;
    for (const name of readdirSync(path)) {
      const item = join(path, name);
      if (statSync(item).isDirectory()) visit(item);
      else if (
        [
          '.ts',
          '.tsx',
          '.js',
          '.mjs',
          '.md',
          '.json',
          '.css',
          '.html',
        ].includes(extname(item))
      )
        files.push(item);
    }
  };
  roots.forEach((root) => visit(join(project, root)));
  const forbiddenText = [
    ['country', 'scenario'].join('-'),
    ['scenario', 'Values'].join(''),
    ['国家级', '情景'].join(''),
    ['人工合成', '情景'].join(''),
  ];
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    assert.ok(
      forbiddenText.every((value) => !content.includes(value)),
      `removed content found in ${file}`,
    );
  }
});
