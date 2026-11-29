/* oxlint-disable typescript/no-explicit-any, next/no-img-element */
'use client';
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Gamepad2 } from 'lucide-react';
import WorldMap from './world-map';
import { Chart, base } from './chart';
import { Button } from './ui/button';
import { NativeSelect } from './ui/native-select';
import {
  REGIONS,
  GENRES,
  gn,
  fmt,
  pct,
  regions,
  type Row,
  type Metric,
  type Filters,
} from '@/lib/analytics';
import { regionalProfile, type Region } from '@/lib/research';
import {
  REGION_REFERENCES,
  mediaForRow,
  validMedia,
  type GameMedia,
} from '@/lib/media';

function Cover({ media }: { media: GameMedia }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <div className="cover-fallback">
        <Gamepad2 aria-hidden="true" />
        <span>封面暂不可用</span>
      </div>
    );
  return (
    <img
      src={media.image}
      alt={media.alt}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export default function MarketAtlas({
  rows,
  metric,
  reduce,
  scope,
  change,
  detail,
  stop,
}: {
  rows: Row[];
  metric: Metric;
  reduce: boolean;
  scope: string;
  change: (f: Partial<Filters>) => void;
  detail: (r: Row) => void;
  stop: () => void;
}) {
  const [layer, setLayer] = useState<'volume' | 'specialization'>('volume');
  const [genre, setGenre] = useState('Role-Playing');
  const [media, setMedia] = useState<GameMedia[]>([]);
  const [mediaFailed, setMediaFailed] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    setMediaFailed(false);
    fetch('/data/game-media.json', { signal: ctrl.signal })
      .then((response) => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then((value) => {
        if (!validMedia(value)) throw Error();
        setMedia(value);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setMediaFailed(true);
      });
    return () => ctrl.abort();
  }, []);

  const region: Region = metric === 'global' ? 'na' : metric;
  const selected = REGIONS.find((item) => item.key === region)!;
  const profile = useMemo(() => regionalProfile(rows, region), [rows, region]);
  const regionSummary = regions(rows);
  const coveredGames = profile.games
    .map((game) => ({ ...game, media: mediaForRow(media, game.row) }))
    .filter((game): game is typeof game & { media: GameMedia } => !!game.media)
    .slice(0, 6);
  const featured = coveredGames[0] ?? null;
  const topTypes = [...profile.genres]
    .filter((item) => item.sales > 0)
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 3);
  const deviations = profile.genres
    .filter((item) => item.delta !== null && item.sales > 0)
    .slice(0, 8);
  const leaders = [...rows]
    .sort(
      (a, z) => z.na + z.eu + z.jp + z.other - (a.na + a.eu + a.jp + a.other),
    )
    .slice(0, 8);
  const selectedLeader = profile.games[0]?.row;
  const b = base();

  const deviationOption: any = {
    ...b,
    grid: { left: 12, right: 48, top: 22, bottom: 30, containLabel: true },
    tooltip: {
      ...b.tooltip,
      trigger: 'axis',
      renderMode: 'richText',
      formatter: (params: any[]) => {
        const item = deviations[params[0]?.dataIndex];
        if (!item) return '';
        return [
          gn(item.genre),
          `${selected.name}份额  ${pct(item.regionShare)}`,
          `四地区基准  ${pct(item.benchmarkShare)}`,
          `百分点差  ${item.delta! > 0 ? '+' : ''}${fmt(item.delta, 2)} pp`,
          `LQ  ${fmt(item.lq, 2)}`,
        ].join('\n');
      },
    },
    xAxis: {
      ...b.xAxis,
      name: '相对四地区基准（百分点）',
      axisLabel: {
        formatter: (value: number) => `${value > 0 ? '+' : ''}${value}`,
      },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: deviations.map((item) => gn(item.genre)),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#667b97', fontSize: 12 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 20,
        data: deviations.map((item) => ({
          value: item.delta,
          genre: item.genre,
          itemStyle: {
            color: item.delta! >= 0 ? selected.color : '#bdc8d7',
            borderRadius: item.delta! >= 0 ? [0, 3, 3, 0] : [3, 0, 0, 3],
          },
        })),
        label: {
          show: true,
          position: 'right',
          color: '#69809e',
          fontSize: 12,
          formatter: (params: any) =>
            `${params.value > 0 ? '+' : ''}${fmt(params.value, 1)} pp`,
        },
      },
    ],
  };

  const composition: any = {
    ...b,
    grid: { left: 10, right: 30, top: 50, bottom: 48, containLabel: true },
    tooltip: { ...b.tooltip, trigger: 'axis', renderMode: 'richText' },
    legend: {
      top: 0,
      data: REGIONS.map((item) => item.name),
      textStyle: { color: '#7387a2', fontSize: 12 },
    },
    xAxis: { ...b.yAxis, name: '百万份' },
    yAxis: {
      type: 'category',
      inverse: true,
      data: leaders.map((row) => `${row.name} · ${row.platform}`),
      axisLabel: { width: 180, overflow: 'truncate', fontSize: 12 },
      axisTick: { show: false },
      axisLine: { show: false },
    },
    graphic: selectedLeader
      ? [
          {
            type: 'text',
            right: 10,
            top: 4,
            style: {
              text: `${selected.name}贡献最高：${selectedLeader.name} · ${fmt(selectedLeader[region], 2)} M`,
              fill: selected.color,
              font: '11px sans-serif',
            },
          },
        ]
      : [],
    series: REGIONS.map((item) => ({
      name: item.name,
      type: 'bar',
      stack: 'regions',
      barMaxWidth: 20,
      itemStyle: { color: item.color, opacity: item.key === region ? 1 : 0.28 },
      emphasis: { focus: 'series', itemStyle: { opacity: 1 } },
      data: leaders.map((row) => ({ value: row[item.key], recordId: row.id })),
    })),
  };

  return (
    <>
      <div className="map-layer-controls">
        <div>
          <strong>地图图层</strong>
          <Button
            size="sm"
            variant={layer === 'volume' ? 'default' : 'outline'}
            onClick={() => setLayer('volume')}
          >
            规模与份额
          </Button>
          <Button
            size="sm"
            variant={layer === 'specialization' ? 'default' : 'outline'}
            onClick={() => setLayer('specialization')}
          >
            类型主场
          </Button>
        </div>
        {layer === 'specialization' ? (
          <NativeSelect
            aria-label="地图探索类型"
            value={genre}
            onChange={(event) => setGenre(event.target.value)}
          >
            {Object.keys(GENRES).map((name) => (
              <option key={name} value={name}>
                {gn(name)}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span>
            气泡展示真实地区销量；选择地区后，全部剖面按同一口径重算。
          </span>
        )}
      </div>

      <div className="atlas-workbench">
        <WorldMap
          rows={rows}
          metric={metric}
          reduce={reduce}
          onRegion={(value) => change({ metric: value })}
          onExport={stop}
          scope={scope}
          layer={layer}
          focusGenre={genre}
        />
        <aside className="market-inspector rich-inspector">
          <div className="inspector-heading">
            <p className="eyebrow">REGION PROFILE</p>
            <NativeSelect
              aria-label="地区画像"
              value={region}
              onChange={(event) =>
                change({ metric: event.target.value as Metric })
              }
            >
              {REGIONS.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <h2>{selected.name}市场画像</h2>
          <div className="profile-kpis">
            <div className="primary-kpi">
              <strong>{fmt(profile.total, 1)}</strong>
              <span>百万份累计销量</span>
            </div>
            <dl>
              <div>
                <dt>四地区份额</dt>
                <dd>{pct(profile.share)}</dd>
              </div>
              <div>
                <dt>有销量记录</dt>
                <dd>{fmt(profile.records, 0)}</dd>
              </div>
              <div>
                <dt>单条中位数</dt>
                <dd>{fmt(profile.median, 2)} M</dd>
              </div>
              <div>
                <dt>媒体评分覆盖</dt>
                <dd>{pct(profile.criticCoverage)}</dd>
              </div>
            </dl>
          </div>

          {featured ? (
            <article className="inspector-featured">
              <button
                className="cover-main"
                onClick={() => detail(featured.row)}
              >
                <Cover media={featured.media} />
              </button>
              <div>
                <span>当前口径代表作品 · 地区第 {featured.regionRank}</span>
                <button onClick={() => detail(featured.row)}>
                  <b>{featured.row.name}</b>
                </button>
                <p>
                  {featured.row.platform} · {featured.row.year ?? '年份缺失'} ·{' '}
                  {fmt(featured.row[region], 2)} M
                </p>
                <a
                  href={featured.media.detailUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  查看游戏资料 <ArrowUpRight />
                </a>
              </div>
            </article>
          ) : (
            <div className="showcase-empty compact">
              <Gamepad2 />
              <p>
                当前筛选的畅销记录没有匹配本地封面，真实地区排名仍在下方完整保留。
              </p>
            </div>
          )}

          <div className="profile-lists">
            <section>
              <h3>类型前三</h3>
              {topTypes.map((item, index) => (
                <button
                  key={item.genre}
                  onClick={() => change({ genres: [item.genre] })}
                >
                  <span>{index + 1}</span>
                  <b>{gn(item.genre)}</b>
                  <em>{pct(item.regionShare)}</em>
                </button>
              ))}
            </section>
            <section>
              <h3>平台前三 · CR3 {pct(profile.platformCr3)}</h3>
              {profile.platforms.slice(0, 3).map((item, index) => (
                <button
                  key={item.name}
                  onClick={() => change({ platforms: [item.name] })}
                >
                  <span>{index + 1}</span>
                  <b>{item.name}</b>
                  <em>
                    {pct(profile.total ? item.total / profile.total : null)}
                  </em>
                </button>
              ))}
            </section>
          </div>
          <p className="inspector-method">
            评分覆盖率以该地区销量大于 0
            的平台版本记录为分母；图片仅辅助识别，不参与计算。
          </p>
        </aside>
      </div>

      <div className="regional-heading">
        <div>
          <p className="eyebrow">REGIONAL STRUCTURE</p>
          <h2>地区结构剖面：哪些类型高于四地区基准？</h2>
          <p>
            {selected.name} · {scope} · 地区销量口径 · n=
            {fmt(profile.records, 0)}
            ；百分点差 = 地区类型份额 − 四地区类型份额，LQ 为两者之比
          </p>
        </div>
      </div>
      <Chart
        title={`${selected.name}类型份额相对四地区基准的偏离`}
        subtitle="正值表示该类型在所选地区的构成占比更高；点击类型继续筛选"
        option={deviationOption}
        height={380}
        reduce={reduce}
        onExport={stop}
        onEvent={(event, params) => {
          if (event === 'click' && params.data?.genre)
            change({ genres: [params.data.genre] });
        }}
      />

      <div className="regional-heading showcase-heading">
        <div>
          <p className="eyebrow">LOCAL BESTSELLERS</p>
          <h2>{selected.name}地区畅销作品</h2>
          <p>
            当前筛选内按平台版本记录排名；仅展示已有本地媒体资源的前六项，排名不因封面缺失而重排。
            评分来自严格匹配的 Metacritic 快照，早期作品和部分平台版本可能未收录。
          </p>
        </div>
      </div>
      {coveredGames.length ? (
        <div className="game-showcase">
          {coveredGames.map((game) => (
            <article className="game-cover-card" key={game.row.id}>
              <button className="cover-main" onClick={() => detail(game.row)}>
                <Cover media={game.media} />
                <span className="rank-chip">地区 #{game.regionRank}</span>
              </button>
              <div className="game-card-body">
                <button className="game-title" onClick={() => detail(game.row)}>
                  {game.row.name}
                </button>
                <p>
                  {game.row.platform} · {game.row.year ?? '年份缺失'} ·{' '}
                  {game.row.publisher || '发行商缺失'}
                </p>
                <dl>
                  <div>
                    <dt>地区销量</dt>
                    <dd>{fmt(game.row[region], 2)} M</dd>
                  </div>
                  <div>
                    <dt>全球销量</dt>
                    <dd>{fmt(game.row.global, 2)} M</dd>
                  </div>
                  <div>
                    <dt>全球排名</dt>
                    <dd>{game.globalRank ? `#${game.globalRank}` : '—'}</dd>
                  </div>
                  <div>
                    <dt>地区贡献率</dt>
                    <dd>{pct(game.regionContribution)}</dd>
                  </div>
                  <div>
                    <dt>媒体评分</dt>
                    <dd className={game.row.critic === null ? 'score-missing' : ''}>
                      {game.row.critic === null
                        ? '媒体未收录'
                        : `${game.row.critic} / 100`}
                    </dd>
                  </div>
                  <div>
                    <dt>玩家评分</dt>
                    <dd className={game.row.user === null ? 'score-missing' : ''}>
                      {game.row.user === null
                        ? '玩家未收录'
                        : `${game.row.user} / 10`}
                    </dd>
                  </div>
                </dl>
                <a
                  href={game.media.detailUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  查看游戏资料 <ArrowUpRight />
                </a>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="showcase-empty">
          <Gamepad2 />
          <h3>当前筛选没有匹配的本地封面</h3>
          <p>图片缺失不会影响真实排名。当前地区前六记录如下：</p>
          <ol>
            {profile.games.slice(0, 6).map((game) => (
              <li key={game.row.id}>
                <button onClick={() => detail(game.row)}>
                  #{game.regionRank} {game.row.name} · {game.row.platform}
                </button>
                <span>{fmt(game.row[region], 2)} M</span>
              </li>
            ))}
          </ol>
          {mediaFailed && <p>媒体清单读取失败，请检查本地构建产物是否完整。</p>}
        </div>
      )}

      <aside className="regional-references">
        <div>
          <p className="eyebrow">FURTHER READING</p>
          <h2>{selected.name}延伸阅读</h2>
          <p>
            以下行业资料仅供背景阅读，不参与本项目计算，其年份与统计定义可能不同。
          </p>
        </div>
        {REGION_REFERENCES[region].length ? (
          <ul>
            {REGION_REFERENCES[region].map((item) => (
              <li key={item.url}>
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  <b>{item.label}</b>
                  <span>{item.note}</span>
                  <ArrowUpRight />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="other-reference">
            “其他地区”是数据集的汇总字段，不对应单一国家或市场，因此不附会为某份地区报告。
          </p>
        )}
      </aside>

      <div className="regional-heading">
        <div>
          <p className="eyebrow">HEAD GAME MIX</p>
          <h2>头部游戏的地区销量构成</h2>
          <p>{scope} · 四地区合计销量前 8 条记录；所选地区以不透明色突出</p>
        </div>
      </div>
      <Chart
        title={`头部作品地区组合 · 高亮${selected.name}`}
        subtitle={`n=${fmt(rows.length, 0)} · 四地区销量之和，不使用原全球字段作为分母`}
        option={composition}
        height={380}
        reduce={reduce}
        onExport={stop}
        onEvent={(event, params) => {
          if (event === 'click') {
            const row = rows.find((item) => item.id === params.data?.recordId);
            if (row) detail(row);
          }
        }}
      />
      <div className="market-footnotes">
        {regionSummary.map((item) => (
          <div key={item.key}>
            <i style={{ background: item.color }} />
            <strong>{item.name}</strong>
            <span>
              {item.total ? `领先类型 ${gn(item.genre || '')}` : '无地区销量'}
            </span>
            <b>{pct(item.share)}</b>
          </div>
        ))}
      </div>
    </>
  );
}
