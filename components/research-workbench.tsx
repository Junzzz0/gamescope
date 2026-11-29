/* oxlint-disable typescript/no-explicit-any */
'use client';
import { useState } from 'react';
import { Chart, base } from './chart';
import { Ranking } from './panels';
import { Button } from './ui/button';
import { NativeSelect } from './ui/native-select';
import {
  REGIONS,
  GENRES,
  LABELS,
  gn,
  fmt,
  pct,
  sum,
  group,
  stats,
  quantile,
  color,
  type Row,
  type Filters,
} from '@/lib/analytics';
import {
  regionalContrast,
  regionalGames,
  ratingCases,
  type Region,
} from '@/lib/research';
type Props = {
  tab: string;
  rows: Row[];
  frameRows: Row[];
  f: Filters;
  reduce: boolean;
  scope: string;
  change: (p: Partial<Filters>) => void;
  detail: (r: Row) => void;
  brush: (ids: string[]) => void;
  stop: () => void;
  compares: string[];
  setCompares: (v: string[]) => void;
  manifest: any;
  children: React.ReactNode;
};
function Heading({
  index,
  title,
  description,
}: {
  index: string;
  title: string;
  description: string;
}) {
  return (
    <div className="chapter-heading">
      <div>
        <p className="eyebrow">{index}</p>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </div>
  );
}
function RegionLab(p: Props) {
  const [a, setA] = useState<Region>('na'),
    [z, setZ] = useState<Region>('jp'),
    [order, setOrder] = useState<'difference' | 'a'>('difference'),
    b = base(),
    comparison = regionalContrast(p.rows, a, z),
    items =
      order === 'difference'
        ? comparison
        : [...comparison].sort((x, y) => (y.left ?? 0) - (x.left ?? 0)),
    games = regionalGames(p.rows, a, z),
    accent = REGIONS.find((r) => r.key === a)!.color,
    other = REGIONS.find((r) => r.key === z)!.color;
  const option: any = {
    ...b,
    grid: { left: 85, right: 45, top: 52, bottom: 48 },
    legend: {
      ...b.legend,
      data: [LABELS[a], LABELS[z]],
      top: 0,
      bottom: undefined,
      left: 'center',
    },
    tooltip: {
      trigger: 'axis',
      confine: true,
      renderMode: 'richText',
      formatter: (ds: any[]) => {
        const g = items[ds[0]?.dataIndex];
        return g
          ? gn(g.genre) +
              '\n' +
              LABELS[a] +
              ' ' +
              pct(g.left) +
              '\n' +
              LABELS[z] +
              ' ' +
              pct(g.right) +
              '\n份额差 ' +
              fmt(g.delta, 1) +
              ' 个百分点'
          : '';
      },
    },
    xAxis: {
      ...b.yAxis,
      axisLabel: { formatter: (n: number) => Math.abs(n) + '%' },
      name: '地区内类型份额',
      nameLocation: 'middle',
      nameGap: 32,
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: items.map((g) => gn(g.genre)),
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        name: LABELS[a],
        type: 'bar',
        stack: 'mirror',
        itemStyle: { color: accent },
        data: items.map((g) => (g.left === null ? null : -g.left * 100)),
        barMaxWidth: 18,
      },
      {
        name: LABELS[z],
        type: 'bar',
        stack: 'mirror',
        itemStyle: { color: other },
        data: items.map((g) => (g.right === null ? null : g.right * 100)),
        barMaxWidth: 18,
      },
    ],
  };
  return (
    <>
      <Heading
        index="01 / REGIONAL CONTRAST"
        title="谁喜欢什么？把两个市场放在一起"
        description="选择地区组合，用各自市场内的份额比较偏好，避免市场规模掩盖结构差异。"
      />
      <div className="lab-controls">
        <NativeSelect
          aria-label="对比地区 A"
          value={a}
          onChange={(e) => {
            const v = e.target.value as Region;
            if (v === z) setZ(a);
            setA(v);
          }}
        >
          {REGIONS.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </NativeSelect>
        <span>VS</span>
        <NativeSelect
          aria-label="对比地区 B"
          value={z}
          onChange={(e) => {
            const v = e.target.value as Region;
            if (v === a) setA(z);
            setZ(v);
          }}
        >
          {REGIONS.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="地区差异排序"
          value={order}
          onChange={(e) => setOrder(e.target.value as 'difference' | 'a')}
        >
          <option value="difference">按结构差异排序</option>
          <option value="a">按左侧地区份额排序</option>
        </NativeSelect>
        <span>
          n={fmt(p.rows.length, 0)} · {p.scope}
        </span>
      </div>
      <div className="contrast-layout">
        <Chart
          title={LABELS[a] + '与' + LABELS[z] + '：类型偏好镜像'}
          subtitle="左右分别使用各地区销量作分母；点击类型下钻"
          option={option}
          height={410}
          reduce={p.reduce}
          onExport={p.stop}
          onEvent={(e, d) => {
            if (e === 'click' && items[d.dataIndex])
              p.change({ genres: [items[d.dataIndex].genre] });
          }}
        />
        <aside className="contrast-story">
          <span className="eyebrow">THE BIGGEST GAP</span>
          {comparison[0]?.delta !== null && comparison[0] ? (
            <>
              <h3>{gn(comparison[0].genre)}</h3>
              <strong>
                {fmt(Math.abs(comparison[0].delta!), 1)}
                <small>个百分点</small>
              </strong>
              <p>
                {Math.abs(comparison[0].delta!) < 0.05
                  ? '两地区的类型份额没有明显差异；当前筛选可能只保留了单一类型。'
                  : '在' +
                    (comparison[0].delta! > 0 ? LABELS[a] : LABELS[z]) +
                    '的份额更高。这是当前样本中两地区差异最大的类型。'}
              </p>
            </>
          ) : (
            <p>至少一个地区销量为零，暂不计算份额差。</p>
          )}
          <div className="contrast-totals">
            <p>
              {LABELS[a]}
              <b>{fmt(sum(p.rows, a), 1)} M</b>
            </p>
            <p>
              {LABELS[z]}
              <b>{fmt(sum(p.rows, z), 1)} M</b>
            </p>
          </div>
          <p className="method-note">
            份额差描述样本构成，不等于消费者个人偏好。零地区销量不删除游戏记录。
          </p>
        </aside>
      </div>
      <Heading
        index="02 / SAME GAME, DIFFERENT RECEPTION"
        title="哪些游戏最能说明这种差异？"
        description="按游戏在两地区各自总销量中的份额差排序；排名仅在该地区有销量的记录中计算。"
      />
      <div className="regional-case-grid">
        {games.slice(0, 6).map(({ row, a: ra, b: rz, delta }) => (
          <button
            className="regional-case"
            key={row.id}
            onClick={() => p.detail(row)}
          >
            <span>
              {row.platform} / {row.year}
            </span>
            <h3>{row.name}</h3>
            <div>
              <b style={{ color: accent }}>
                {LABELS[a]} #{ra ?? '—'}
              </b>
              <b style={{ color: other }}>
                {LABELS[z]} #{rz ?? '—'}
              </b>
            </div>
            <p>
              {fmt(row[a], 2)} M ↔ {fmt(row[z], 2)} M · 份额差 {fmt(delta, 2)}{' '}
              pp
            </p>
          </button>
        ))}
      </div>
    </>
  );
}
function YearsLab(p: Props) {
  const current = p.f.year,
    frame = p.frameRows,
    s = stats(frame, p.f.metric),
    mid = Math.floor((p.f.start + p.f.end) / 2),
    left = p.rows.filter((r) => r.year <= mid),
    right = p.rows.filter((r) => r.year > mid),
    l = sum(left, p.f.metric),
    r = sum(right, p.f.metric),
    deltas = Object.keys(GENRES)
      .map((g) => ({
        g,
        delta:
          l && r
            ? (sum(
                right.filter((x) => x.genre === g),
                p.f.metric,
              ) /
                r -
                sum(
                  left.filter((x) => x.genre === g),
                  p.f.metric,
                ) /
                  l) *
              100
            : null,
      }))
      .sort((a, b) => Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0)),
    hits = [...frame].sort((a, b) => b[p.f.metric] - a[p.f.metric]).slice(0, 3);
  return (
    <>
      <div className="era-presets">
        <span>快速观察年代</span>
        {[
          [1980, 1989],
          [1990, 1999],
          [2000, 2009],
          [2010, 2016],
        ].map(([start, end]) => (
          <Button
            key={start}
            size="sm"
            variant={
              p.f.start === start && p.f.end === end ? 'default' : 'outline'
            }
            onClick={() => p.change({ start, end, year: null })}
          >
            {start}s
          </Button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => p.change({ start: 1980, end: 2016, year: null })}
        >
          完整年代
        </Button>
      </div>
      <div className="era-stage">
        <div className="era-story">
          <p className="eyebrow">RELEASE COHORT / 发行年切片</p>
          <div className="era-number">
            {current ?? p.f.start + '—' + p.f.end}
          </div>
          <h2>
            {current === null
              ? '选择一个年代，或播放年度切片'
              : '这一年发行的游戏，留下了什么？'}
          </h2>
          <p>
            {current === null ? p.scope : current + ' 年发行'} ·
            累计销量，非该年实际销售额
          </p>
          <div className="era-stats">
            <div>
              <b>{fmt(frame.length, 0)}</b>
              <span>平台版本记录</span>
            </div>
            <div>
              <b>{fmt(s.total, 1)} M</b>
              <span>{LABELS[p.f.metric]}累计销量</span>
            </div>
          </div>
          <div className="era-hits">
            {hits.map((g, i) => (
              <button key={g.id} onClick={() => p.detail(g)}>
                <span>0{i + 1}</span>
                <div>
                  <b>{g.name}</b>
                  <small>
                    {g.platform} · {gn(g.genre)}
                  </small>
                </div>
                <em>{fmt(g[p.f.metric], 2)} M</em>
              </button>
            ))}
          </div>
        </div>
        <Ranking
          rows={frame}
          metric={p.f.metric}
          reduce={p.reduce}
          scope={current === null ? p.scope : current + ' 年发行'}
          stop={p.stop}
          change={p.change}
        />
      </div>
      <div className="epoch-shifts">
        <div>
          <p className="eyebrow">STRUCTURAL CHANGE</p>
          <h3>区间前后，类型结构如何改变？</h3>
          {p.f.start === p.f.end ? (
            <p>当前只选择了一年。扩大年份区间后，可比较前后时期的类型份额。</p>
          ) : (
            <p>
              {p.f.start}—{mid}：{fmt(left.length, 0)} 条<br />
              {mid + 1}—{p.f.end}：{fmt(right.length, 0)} 条
            </p>
          )}
        </div>
        {p.f.start !== p.f.end &&
          deltas.slice(0, 3).map((d) => (
            <div key={d.g}>
              <span>{gn(d.g)}</span>
              <strong
                className={
                  d.delta !== null && d.delta >= 0 ? 'positive' : 'negative'
                }
              >
                {d.delta !== null && d.delta > 0 ? '+' : ''}
                {fmt(d.delta, 1)}
                <small> pp</small>
              </strong>
              <p>后半区间份额 − 前半区间份额</p>
            </div>
          ))}
      </div>
      <p className="section-caption">
        下方历史曲线始终保留整个年份区间；播放只改变上方年度切片，避免把趋势图缩成一个点。
      </p>
    </>
  );
}
function PlatformLab(p: Props) {
  const top = group(p.rows, 'platform', p.f.metric),
    chosen = p.compares.length
      ? p.compares
      : top.slice(0, 3).map((g) => g.name),
    groups = chosen.map((n) => ({
      name: n,
      rows: p.rows.filter((r) => r.platform === n),
    })),
    b = base(),
    option: any = {
      ...b,
      grid: { ...b.grid, bottom: 65 },
      xAxis: { ...b.xAxis, data: chosen },
      yAxis: { ...b.yAxis, max: 100, name: '类型销量份额 %' },
      series: Object.keys(GENRES).map((g) => ({
        name: gn(g),
        type: 'bar',
        stack: 'mix',
        itemStyle: { color: color(g) },
        barMaxWidth: 95,
        data: groups.map((t) => {
          const total = sum(t.rows, p.f.metric);
          return total
            ? (sum(
                t.rows.filter((r) => r.genre === g),
                p.f.metric,
              ) /
                total) *
                100
            : 0;
        }),
      })),
    };
  return (
    <>
      <Heading
        index="01 / PLATFORM FACE-OFF"
        title="平台竞争，也是一场内容竞争"
        description="最多选择三个平台，比较作品构成、评分覆盖与发行窗口。选择平台不会丢失其他平台的对照基准。"
      />
      <div className="platform-picks">
        {top.map((t) => (
          <Button
            key={t.name}
            size="sm"
            variant={chosen.includes(t.name) ? 'default' : 'outline'}
            onClick={() => {
              p.stop();
              p.setCompares(
                chosen.includes(t.name)
                  ? chosen.filter((n) => n !== t.name)
                  : [...chosen, t.name].slice(-3),
              );
            }}
          >
            {t.name}
          </Button>
        ))}
      </div>
      <div className="platform-profiles">
        {groups.map((g) => {
          const s = stats(g.rows, p.f.metric),
            rated = g.rows.filter((r) => r.critic !== null),
            mix = group(g.rows, 'genre', p.f.metric);
          return (
            <article key={g.name} style={{ borderTopColor: color(g.name) }}>
              <h2 style={{ color: color(g.name) }}>{g.name}</h2>
              <strong>
                {fmt(s.total, 1)} <small>M</small>
              </strong>
              <p>
                {fmt(s.n, 0)} 条 · 单条中位数 {fmt(s.median, 2)} M
              </p>
              <div className="mix-band">
                {mix.map((t) => (
                  <i
                    key={t.name}
                    title={gn(t.name)}
                    style={{
                      width: (t.total / (s.total || 1)) * 100 + '%',
                      background: color(t.name),
                    }}
                  />
                ))}
              </div>
              <dl>
                <dt>主导类型</dt>
                <dd>{mix[0] && s.total ? gn(mix[0].name) : '—'}</dd>
                <dt>媒体均分</dt>
                <dd>
                  {rated.length
                    ? fmt(
                        rated.reduce((n, r) => n + r.critic!, 0) / rated.length,
                        1,
                      )
                    : '—'}{' '}
                  / 100
                </dd>
                <dt>评分覆盖率</dt>
                <dd>
                  {pct(g.rows.length ? rated.length / g.rows.length : 0)} · n=
                  {rated.length}
                </dd>
                <dt>主要发行窗口</dt>
                <dd>
                  {g.rows.length
                    ? `${quantile(
                        g.rows.map((r) => r.year),
                        0.05,
                      )?.toFixed(0)}—${quantile(
                        g.rows.map((r) => r.year),
                        0.95,
                      )?.toFixed(0)}`
                    : '—'}
                </dd>
              </dl>
            </article>
          );
        })}
      </div>
      <Chart
        title="所选平台靠哪些游戏类型形成差异？"
        subtitle={
          p.scope + ' · ' + LABELS[p.f.metric] + ' · 每个平台分别归一化至 100%'
        }
        option={option}
        height={300}
        reduce={p.reduce}
        onExport={p.stop}
      />
    </>
  );
}
function PublisherLab(p: Props) {
  const g = group(p.rows, 'publisher', p.f.metric),
    total = sum(p.rows, p.f.metric),
    top = g.slice(0, 12),
    rest = g.slice(12),
    s = stats(p.rows, p.f.metric),
    head = [...p.rows]
      .sort((a, b) => b[p.f.metric] - a[p.f.metric])
      .slice(0, Math.ceil(p.rows.length * 0.01)),
    headShare = total ? sum(head, p.f.metric) / total : null;
  const option: any = {
    tooltip: {
      trigger: 'item',
      renderMode: 'richText',
      confine: true,
      formatter: (d: any) =>
        d.name +
        '\n' +
        fmt(d.value, 2) +
        ' 百万份\n' +
        pct(total ? d.value / total : 0),
    },
    series: [
      {
        type: 'treemap',
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        label: {
          show: true,
          formatter: (d: any) =>
            d.name + '\n' + pct(total ? d.value / total : 0),
          fontSize: 13,
        },
        upperLabel: { show: false },
        itemStyle: { gapWidth: 3, borderColor: '#fff', borderWidth: 3 },
        data: [
          ...top.map((t) => ({
            name: t.name,
            value: t.total,
            itemStyle: { color: color(t.name) },
          })),
          ...(rest.length
            ? [
                {
                  name: '其他发行商',
                  value: rest.reduce((n, r) => n + r.total, 0),
                  itemStyle: { color: '#a7b3c7' },
                },
              ]
            : []),
        ],
      },
    ],
  };
  return (
    <>
      <Heading
        index="01 / WHO HOLDS THE MARKET?"
        title="从发行商版图，拆开头部优势"
        description="面积编码当前销量口径；点击一家公司下钻。“其他发行商”保留所有剩余公司的销量。"
      />
      <div className="publisher-layout">
        <Chart
          title="发行商销量矩形树图"
          subtitle={
            p.scope +
            ' · ' +
            LABELS[p.f.metric] +
            ' · n=' +
            fmt(p.rows.length, 0)
          }
          option={option}
          height={400}
          reduce={p.reduce}
          onExport={p.stop}
          onEvent={(e, d) => {
            if (e === 'click' && d.name)
              p.change({
                publishers:
                  d.name === '其他发行商' ? rest.map((g) => g.name) : [d.name],
              });
          }}
        />
        <aside className="publisher-diagnostics">
          <p className="eyebrow">CONCENTRATION ≠ HIT DEPENDENCE</p>
          <h2>集中度与爆款依赖</h2>
          <div>
            <span>前五家发行商份额</span>
            <b>{pct(s.cr5)}</b>
            <p>观察销量集中在多少家公司。</p>
          </div>
          <div>
            <span>最高 1% 游戏的销量贡献</span>
            <b>{pct(headShare)}</b>
            <p>{head.length} 条记录，观察销量是否依赖少数爆款。</p>
          </div>
          <div>
            <span>HHI 份额平方和</span>
            <b>{fmt(s.hhi, 3)}</b>
            <p>取值 0—1，越接近 1 越集中。</p>
          </div>
          <Button
            variant={p.f.trim ? 'default' : 'outline'}
            onClick={() => p.change({ trim: !p.f.trim })}
          >
            {p.f.trim ? '恢复全部记录' : '排除头部 1%，检验稳健性'}
          </Button>
        </aside>
      </div>
    </>
  );
}
function RatingCaseLab(p: Props) {
  const cases = ratingCases(p.rows, p.f.metric),
    [active, setActive] = useState('hidden'),
    selected = cases.groups.find((g) => g.key === active)!,
    examples = [...selected.rows]
      .sort((a, b) => b.critic! - a.critic! || b[p.f.metric] - a[p.f.metric])
      .slice(0, 6);
  return (
    <>
      <Heading
        index="CASE STUDIES / 从关联走向例外"
        title="相关性之外，哪些作品值得单独看？"
        description={
          '媒体评分以 80 分划界，销量以有效媒体评分样本的第 75 百分位（' +
          fmt(cases.cutoff, 2) +
          ' M）划界；当前有效样本 n=' +
          cases.n +
          '。'
        }
      />
      <div className="rating-quadrants">
        {cases.groups.map((g) => (
          <button
            key={g.key}
            aria-pressed={active === g.key}
            className={active === g.key ? 'active' : ''}
            onClick={() => {
              setActive(g.key);
              p.stop();
            }}
          >
            <span>{g.name}</span>
            <strong>{fmt(g.rows.length, 0)}</strong>
            <small>{g.description}</small>
          </button>
        ))}
      </div>
      <div className="case-heading">
        <p>{selected.name} · 展示媒体评分领先的 6 条记录</p>
        <Button
          variant="outline"
          disabled={!selected.rows.length}
          onClick={() => p.brush(selected.rows.map((r) => r.id))}
        >
          查看这组样本（{selected.rows.length}）
        </Button>
      </div>
      <div className="rating-case-grid">
        {examples.map((g) => (
          <button key={g.id} onClick={() => p.detail(g)}>
            <span>
              {g.platform} · {g.year}
            </span>
            <h3>{g.name}</h3>
            <p>
              <b>{g.critic}</b> 媒体分 <b>{fmt(g[p.f.metric], 2)} M</b>{' '}
              {LABELS[p.f.metric]}销量
            </p>
            <small>
              {g.user === null ? '玩家未收录' : `玩家 ${g.user} / 10`} ·{' '}
              {gn(g.genre)}
            </small>
          </button>
        ))}
      </div>
      {!examples.length && (
        <p className="table-empty">当前条件下，这一组没有记录。</p>
      )}
    </>
  );
}
function Pipeline(p: Props) {
  const a = p.manifest.audit;
  return (
    <section className="quality-pipeline">
      <Heading
        index="FROM RAW TO RESEARCH"
        title="每一个数字，都能回到来源"
        description="下面是完整快照的处理过程，不随页面筛选改变。"
      />
      <div className="pipeline-stages">
        {[
          ['原始销量', a.rawRows, '移除完全重复 ' + a.exactDuplicates + ' 行'],
          [
            '有效年份与字段',
            a.validRows,
            '排除缺年或范围外等 ' + a.excludedRows + ' 行',
          ],
          [
            '严格键匹配',
            a.matched,
            '歧义 ' + a.ambiguous + '，未匹配 ' + a.unmatched,
          ],
          [
            '媒体评分可用',
            a.criticAvailable,
            '玩家评分可用 ' + a.userAvailable,
          ],
        ].map(([label, n, note], i) => (
          <div key={label}>
            <span>
              0{i + 1} / {label}
            </span>
            <strong>{fmt(Number(n), 0)}</strong>
            <p>{note}</p>
          </div>
        ))}
      </div>
      <div className="source-separation">
        <div>
          <b>研究数据</b>
          <p>
            VGChartz 销量与严格匹配的 Metacritic
            评分，用于全部统计与真实数据导出。
          </p>
        </div>
        <div>
          <b>辅助素材</b>
          <p>
            Natural Earth 本地底图与 16
            张带来源记录的本地封面，只辅助地理定位和作品识别，不进入统计计算。
          </p>
        </div>
        <div>
          <b>AI 数据助手</b>
          <p>
            DeepSeek 只接收用户问题、当前筛选摘要和按需生成的有限聚合结果；完整数据集、底图与封面不发送。AI
            回答不写回研究数据。
          </p>
        </div>
      </div>
    </section>
  );
}
export default function ResearchWorkbench(p: Props) {
  const [expanded, setExpanded] = useState(p.tab === 'years');
  const leads: Record<string, React.ReactNode> = {
    regions: <RegionLab {...p} />,
    years: <YearsLab {...p} />,
    platforms: <PlatformLab {...p} />,
    publishers: <PublisherLab {...p} />,
    quality: <Pipeline {...p} />,
  };
  const titles: Record<string, string> = {
    regions: '四地区基准与发行商—类型—地区构成',
    years: '完整区间证据：规模、长尾与类型更替',
    platforms: '历史证据：年度图谱、份额与主要窗口',
    publishers: '深入检查：发行规模、集中度变化与洛伦兹曲线',
  };
  return (
    <div className={'research-chapter chapter-' + p.tab}>
      {leads[p.tab]}
      {p.tab === 'ratings' || p.tab === 'quality' ? (
        p.children
      ) : (
        <details
          className="chapter-evidence"
          open={expanded}
          onToggle={(e) => setExpanded(e.currentTarget.open)}
        >
          <summary>
            <span>继续研究</span>
            {titles[p.tab]}
            <small>展开图表与方法 ↓</small>
          </summary>
          {expanded && p.children}
        </details>
      )}
      {p.tab === 'ratings' && <RatingCaseLab {...p} />}
    </div>
  );
}
