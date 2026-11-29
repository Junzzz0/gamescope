/* ECharts and optional WebMCP provide heterogeneous option/event payloads.
 * Keep permissive types at these UI integration boundaries; the data model
 * and every statistical function are strictly typed in lib/analytics.ts. */
/* oxlint-disable typescript/no-explicit-any */
'use client';
import { useMemo, useState, useRef } from 'react';
import { Chart, base } from './chart';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import {
  REGIONS,
  LABELS,
  GENRES,
  gn,
  fmt,
  pct,
  sum,
  group,
  stats,
  preference,
  correlation,
  lorenz,
  sankey,
  quantile,
  color,
  type Row,
  type Filters,
  type Metric,
} from '@/lib/analytics';

type Props = {
  tab: string;
  rows: Row[];
  f: Filters;
  reduce: boolean;
  scope: string;
  change: (p: Partial<Filters>) => void;
  detail: (r: Row) => void;
  brush: (ids: string[]) => void;
  stop: () => void;
  manifest: any;
  compares: string[];
  setCompares: (v: string[]) => void;
};
const years = (f: Filters) =>
  Array.from({ length: f.end - f.start + 1 }, (_, i) => i + f.start);
function bars(
  items: { name: string; value: number; color?: string; raw?: string }[],
  dark = false,
): any {
  const b = base(dark);
  return {
    ...b,
    grid: { ...b.grid, left: 12, right: 55, top: 12, bottom: 12 },
    tooltip: { ...b.tooltip, trigger: 'item' },
    xAxis: { ...b.yAxis, type: 'value' },
    yAxis: {
      ...b.xAxis,
      type: 'category',
      inverse: true,
      data: items.map((d) => d.name),
      axisLabel: { ...b.xAxis.axisLabel, width: 130, overflow: 'truncate' },
      axisLine: { show: false },
    },
    series: [
      {
        id: 'rank',
        type: 'bar',
        realtimeSort: true,
        barMaxWidth: 17,
        showBackground: true,
        backgroundStyle: {
          color: dark ? '#243552' : '#f3f5fa',
          borderRadius: 3,
        },
        label: {
          valueAnimation: true,
          show: true,
          position: 'right',
          fontSize: 12,
          color: dark ? '#afc6e6' : '#6b7b91',
          formatter: (p: any) => fmt(p.value, 1),
        },
        itemStyle: { borderRadius: [0, 4, 4, 0] },
        data: items.map((d) => ({
          name: d.name,
          value: d.value,
          raw: d.raw || d.name,
          itemStyle: { color: d.color || '#6488e1' },
        })),
      },
    ],
  };
}
export function Ranking({
  rows,
  metric,
  reduce,
  scope,
  stop,
  change,
}: {
  rows: Row[];
  metric: Metric;
  reduce: boolean;
  scope: string;
  stop: () => void;
  change: (p: Partial<Filters>) => void;
}) {
  const g = group(rows, 'platform', metric)
    .filter((p) => p.total > 0)
    .slice(0, 10);
  const option = bars(
    g.map((p) => ({ name: p.name, value: p.total, color: color(p.name) })),
    true,
  );
  option.graphic = [
    {
      type: 'text',
      right: 12,
      bottom: 0,
      style: {
        text: '累计销量 · 百万份',
        fill: '#839abb',
        font: '10px Segoe UI',
      },
    },
  ];
  return (
    <Chart
      dark
      title="平台 Top 10"
      subtitle={scope + ' · ' + LABELS[metric] + '销量'}
      option={option}
      height={408}
      reduce={reduce}
      onExport={stop}
      onEvent={(e, p) => {
        if (e === 'click' && p.name) change({ platforms: [p.name] });
      }}
      footer="点击平台，联动筛选全部专题"
    />
  );
}
export default function Panels(p: Props) {
  const platformChart = useRef<any>(null);
  const {
      rows,
      f,
      reduce,
      scope,
      change,
      detail,
      stop,
      tab,
      manifest,
      compares,
    } = p,
    m = f.metric,
    b = base(),
    ys = years(f),
    metric = LABELS[m] + '累计销量 / 百万份';
  const chart = (
    title: string,
    subtitle: string,
    option: any,
    height = 310,
    onEvent?: any,
    footer?: React.ReactNode,
  ) => (
    <Chart
      title={title}
      subtitle={
        subtitle +
        (tab === 'regions'
          ? ' · 四地区比较'
          : tab === 'quality'
            ? ''
            : ' · ' + LABELS[m]) +
        ' · ' +
        (tab === 'quality' ? '完整快照' : scope) +
        ' · n=' +
        fmt(tab === 'quality' ? manifest.audit.validRows : rows.length, 0)
      }
      option={option}
      height={height}
      onReady={(c) => {
        if (tab === 'platforms' && title === '平台发行活跃图谱')
          platformChart.current = c;
      }}
      reduce={reduce}
      onEvent={onEvent}
      onExport={stop}
      exportContext={
        tab === 'years'
          ? scope +
            ' / ' +
            LABELS[m] +
            ' / n=' +
            rows.length +
            ' / ' +
            JSON.stringify(f)
          : undefined
      }
      footer={footer}
    />
  );
  if (tab === 'years') {
    const yrows = ys.map((y) => rows.filter((r) => r.year === y)),
      totals = yrows.map((r) => sum(r, m));
    const volume = {
      ...b,
      legend: { ...b.legend, top: 0, bottom: undefined },
      grid: { ...b.grid, top: 48 },
      xAxis: { ...b.xAxis, data: ys },
      yAxis: [
        { ...b.yAxis, name: '百万份' },
        { ...b.yAxis, name: '记录数', splitLine: { show: false } },
      ],
      series: [
        {
          name: '累计销量',
          type: 'bar',
          itemStyle: { color: '#5a82dc', borderRadius: [3, 3, 0, 0] },
          data: totals,
        },
        {
          name: '发行记录数',
          type: 'line',
          yAxisIndex: 1,
          symbol: 'none',
          itemStyle: { color: '#e4a361' },
          data: yrows.map((r) => r.length),
        },
      ],
      dataZoom: [{ type: 'inside' }],
    };
    const mean = {
      ...b,
      legend: { ...b.legend, top: 0, bottom: undefined },
      xAxis: { ...b.xAxis, data: ys },
      series: [
        {
          name: '均值',
          type: 'line',
          smooth: true,
          itemStyle: { color: '#5b82dc' },
          data: yrows.map((r) => (r.length ? sum(r, m) / r.length : null)),
        },
        {
          name: '中位数',
          type: 'line',
          smooth: true,
          itemStyle: { color: '#40aa94' },
          data: yrows.map((r) =>
            r.length
              ? quantile(
                  r.map((r) => r[m]),
                  0.5,
                )
              : null,
          ),
        },
      ],
    };
    const mix = {
      ...b,
      grid: { ...b.grid, bottom: 65 },
      xAxis: { ...b.xAxis, data: ys },
      yAxis: { ...b.yAxis, max: 100, axisLabel: { formatter: '{value}%' } },
      series: Object.keys(GENRES).map((g) => ({
        name: gn(g),
        type: 'line',
        stack: 'types',
        symbol: 'none',
        areaStyle: { opacity: 0.85 },
        lineStyle: { width: 0 },
        itemStyle: { color: color(g) },
        data: yrows.map((rs, i) =>
          totals[i]
            ? (sum(
                rs.filter((r) => r.genre === g),
                m,
              ) /
                totals[i]) *
              100
            : 0,
        ),
      })),
    };
    return (
      <>
        <div className="chart-grid">
          {chart(
            '发行规模与销量表现',
            metric + ' · 按游戏发行年分组',
            volume,
            330,
            (e: any, d: any) => {
              if (e === 'click') change({ year: Number(d.name) });
            },
          )}
          {chart(
            '均值与中位数：头部效应有多强？',
            metric + ' · 每条平台版本记录',
            mean,
            330,
          )}
        </div>
        {chart(
          '不同年代，哪些类型占据主导？',
          '按发行年计算的类型销量构成',
          mix,
          350,
        )}
        <div className="insight">
          当前样本中，单条记录销量均值为 {fmt(stats(rows, m).mean, 3)}{' '}
          百万份，中位数为 {fmt(stats(rows, m).median, 3)}{' '}
          百万份。两者差距可反映头部记录的影响；发行时间较晚的作品有更短的销量累积窗口。
        </div>
      </>
    );
  }
  if (tab === 'regions') {
    const pref = preference(rows),
      gs = Object.keys(GENRES).filter((g) => rows.some((r) => r.genre === g));
    const heat = {
      ...b,
      tooltip: {
        ...b.tooltip,
        trigger: 'item',
        formatter: (p: any) =>
          gn(gs[p.value[1]]) +
          ' · ' +
          REGIONS[p.value[0]].name +
          '：' +
          fmt(p.value[2], 1) +
          '%',
      },
      grid: { left: 90, right: 50, top: 15, bottom: 95 },
      xAxis: {
        ...b.xAxis,
        data: REGIONS.map((r) => r.name),
        splitArea: { show: true },
      },
      yAxis: {
        type: 'category',
        data: gs.map(gn),
        axisLabel: { fontSize: 12 },
        axisTick: { show: false },
        axisLine: { show: false },
      },
      visualMap: {
        min: 0,
        max: Math.max(1, ...pref.map((x) => (x.share || 0) * 100)),
        calculable: true,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        inRange: { color: ['#f0f5fc', '#b0c9f3', '#3764b6'] },
      },
      series: [
        {
          type: 'heatmap',
          label: {
            show: true,
            formatter: (p: any) => fmt(p.value[2], 1),
            fontSize: 12,
          },
          data: pref
            .filter((x) => x.share !== null)
            .map((x) => [
              REGIONS.findIndex((r) => r.key === x.region),
              gs.indexOf(x.genre),
              x.share! * 100,
            ]),
        },
      ],
    };
    const selected = m === 'global' ? 'jp' : m;
    const lifts = pref
      .filter((x) => x.region === selected && x.lq !== null)
      .sort((a, b) => b.lq! - a.lq!);
    const lq = bars(
      lifts.map((x) => ({
        name: gn(x.genre),
        raw: x.genre,
        value: x.lq!,
        color: x.lq! >= 1 ? '#5483db' : '#b6c2d3',
      })),
    );
    lq.series[0].markLine = {
      symbol: 'none',
      label: { formatter: '全球基准 1' },
      data: [{ xAxis: 1 }],
      lineStyle: { color: '#d89658', type: 'dashed' },
    };
    const flow = sankey(rows);
    const flowOpt = {
      ...b,
      grid: undefined,
      xAxis: undefined,
      yAxis: undefined,
      tooltip: {
        trigger: 'item',
        confine: true,
        renderMode: 'richText',
        formatter: (d: any) =>
          d.dataType === 'edge'
            ? flow.nodes.find((n) => n.name === d.data.source)?.display +
              ' → ' +
              flow.nodes.find((n) => n.name === d.data.target)?.display +
              '\n' +
              fmt(d.data.value, 2) +
              ' 百万份'
            : d.data.display,
      },
      series: [
        {
          type: 'sankey',
          left: 8,
          right: 75,
          top: 16,
          bottom: 16,
          nodeWidth: 12,
          nodeGap: 17,
          emphasis: { focus: 'trajectory' },
          label: {
            fontSize: 12,
            color: '#45556e',
            formatter: (d: any) =>
              d.data.display.length > 25
                ? d.data.display.slice(0, 23) + '…'
                : d.data.display,
          },
          lineStyle: { color: 'gradient', opacity: 0.28, curveness: 0.5 },
          data: flow.nodes.map((n) => ({
            ...n,
            itemStyle: {
              color:
                n.kind === 'region'
                  ? REGIONS.find((r) => r.key === n.value)?.color
                  : color(n.value),
            },
          })),
          links: flow.links,
        },
      ],
    };
    return (
      <>
        <div className="chart-grid">
          {chart(
            '地区 × 类型销量份额',
            '每列合计 100%，四地区始终保留',
            heat,
            420,
            (e: any, d: any) => {
              if (e === 'click' && d.value)
                change({
                  genres: [gs[d.value[1]]],
                  metric: REGIONS[d.value[0]].key,
                });
            },
          )}
          {chart(
            LABELS[selected] + '的相对类型偏好',
            '地区类型份额 ÷ 全球地区合计类型份额',
            lq,
            420,
            (e: any, d: any) => {
              if (e === 'click') change({ genres: [d.data.raw] });
            },
            '大于 1：该类型在本地区相对更突出；全球模式默认观察日本。',
          )}
        </div>
        {chart(
          '发行商 → 类型 → 地区',
          '四地区销量构成 · 头部六家发行商 + 其他发行商',
          flowOpt,
          490,
          (e: any, d: any) => {
            if (e !== 'click' || d.dataType !== 'node') return;
            const n = d.data;
            if (n.kind === 'region') change({ metric: n.value });
            if (n.kind === 'genre') change({ genres: [n.value] });
            if (n.kind === 'publisher')
              change({
                publishers:
                  n.value === '__other'
                    ? group(rows, 'publisher')
                        .map((g) => g.name)
                        .filter((n) => !flow.top.includes(n))
                    : [n.value],
              });
          },
          '连线表示销量构成关系，并不表示跨地区贸易或人员流动。点击节点可联动游戏列表。',
        )}
      </>
    );
  }
  if (tab === 'platforms') {
    const top = group(rows, 'platform', m)
        .slice(0, 14)
        .map((g) => g.name),
      chosen = compares.length ? compares : top.slice(0, 3),
      active = group(rows, 'platform', m);
    const heat = {
      ...b,
      tooltip: {
        ...b.tooltip,
        trigger: 'item',
        formatter: (d: any) =>
          top[d.value[1]] +
          ' · ' +
          ys[d.value[0]] +
          '\n' +
          fmt(d.value[2], 2) +
          ' 百万份',
      },
      grid: { left: 50, right: 30, top: 10, bottom: 85 },
      xAxis: { ...b.xAxis, data: ys },
      yAxis: {
        type: 'category',
        data: top,
        axisLabel: { fontSize: 12 },
        axisTick: { show: false },
        axisLine: { show: false },
      },
      visualMap: {
        min: 0,
        max: Math.max(
          1,
          ...top.flatMap((t) =>
            ys.map((y) =>
              sum(
                rows.filter((r) => r.platform === t && r.year === y),
                m,
              ),
            ),
          ),
        ),
        orient: 'horizontal',
        bottom: 0,
        left: 'center',
        inRange: { color: ['#f1f5fa', '#9fc7d9', '#278785'] },
      },
      brush: {
        toolbox: ['lineX', 'clear'],
        xAxisIndex: 0,
        brushMode: 'single',
      },
      toolbox: { right: 15, feature: { brush: { type: ['lineX', 'clear'] } } },
      series: [
        {
          type: 'heatmap',
          data: top.flatMap((t, j) =>
            ys.map((y, i) => ({
              value: [
                i,
                j,
                sum(
                  rows.filter((r) => r.platform === t && r.year === y),
                  m,
                ),
              ],
              itemStyle: {
                opacity: chosen.includes(t) ? 1 : 0.55,
                borderWidth: chosen.includes(t) ? 1 : 0,
                borderColor: '#60849e',
              },
            })),
          ),
        },
      ],
    };
    const share = {
      ...b,
      grid: { ...b.grid, bottom: 50 },
      xAxis: { ...b.xAxis, data: ys },
      yAxis: { ...b.yAxis, name: '样本份额 %', max: 100 },
      series: chosen.map((t) => ({
        name: t,
        type: 'line',
        symbol: 'circle',
        symbolSize: 4,
        itemStyle: { color: color(t) },
        data: ys.map((y) => {
          const rs = rows.filter((r) => r.year === y),
            total = sum(rs, m);
          return total
            ? (sum(
                rs.filter((r) => r.platform === t),
                m,
              ) /
                total) *
                100
            : null;
        }),
      })),
    };
    const windows = {
      ...b,
      tooltip: {
        ...b.tooltip,
        trigger: 'item',
        formatter: (d: any) => {
          const g = active[d.dataIndex];
          return g
            ? g.name +
                '\n主要窗口：' +
                Math.floor(
                  quantile(
                    g.rows.map((r) => r.year),
                    0.05,
                  ),
                ) +
                '—' +
                Math.ceil(
                  quantile(
                    g.rows.map((r) => r.year),
                    0.95,
                  ),
                ) +
                '\n样本 ' +
                g.n +
                ' 条；最大观察年 ' +
                Math.max(...g.rows.map((r) => r.year))
            : '';
        },
      },
      grid: { left: 50, right: 45, top: 20, bottom: 30 },
      xAxis: {
        ...b.yAxis,
        min: f.start,
        max: f.end === f.start ? f.end + 1 : f.end,
        interval: Math.max(1, Math.ceil((f.end - f.start) / 6)),
        axisLabel: { formatter: '{value}', fontSize: 12 },
      },
      yAxis: {
        ...b.xAxis,
        type: 'category',
        data: active.slice(0, 12).map((g) => g.name),
        inverse: true,
      },
      series: [
        {
          type: 'bar',
          stack: 'window',
          silent: true,
          itemStyle: { color: 'transparent' },
          data: active.slice(0, 12).map((g) =>
            quantile(
              g.rows.map((r) => r.year),
              0.05,
            ),
          ),
        },
        {
          type: 'bar',
          stack: 'window',
          barWidth: 10,
          itemStyle: { color: '#7199d3', borderRadius: 4 },
          data: active.slice(0, 12).map((g) =>
            Math.max(
              0.15,
              quantile(
                g.rows.map((r) => r.year),
                0.95,
              ) -
                quantile(
                  g.rows.map((r) => r.year),
                  0.05,
                ),
            ),
          ),
        },
      ],
    };
    return (
      <>
        <div className="platform-brush-control">
          <Button
            variant="outline"
            onClick={() => {
              stop();
              platformChart.current?.dispatchAction({
                type: 'takeGlobalCursor',
                key: 'brush',
                brushOption: { brushType: 'lineX', brushMode: 'single' },
              });
            }}
          >
            框选发行年份
          </Button>
          <span>在图中横向拖动，联动所有专题的年份范围。</span>
        </div>
        {chart(
          '平台发行活跃图谱',
          metric + ' · 点击单元格加入平台比较；边框突出所选平台轨迹',
          heat,
          430,
          (e: any, d: any) => {
            if (e === 'click' && d.value) {
              const platform = top[d.value[1]];
              if (!chosen.includes(platform))
                p.setCompares([...chosen, platform].slice(-3));
            }
            if (e === 'brushEnd' && d.areas?.[0]?.coordRange) {
              const [a, z] = d.areas[0].coordRange;
              change({
                start: ys[Math.max(0, Math.round(a))] ?? f.start,
                end: ys[Math.min(ys.length - 1, Math.round(z))] ?? f.end,
                year: null,
              });
            }
          },
        )}
        <div className="chart-grid">
          {chart(
            '所选平台的份额轨迹',
            '分母为每个发行年份全部当前样本销量',
            share,
            340,
          )}
          {chart(
            '主要发行窗口',
            '记录年份的第 5—95 百分位',
            windows,
            340,
            undefined,
            '2016 是数据观察边界。窗口不等于主机生命周期；不足一年时用短条标记。DS 有一条 1985 年的疑似异常记录，原值保留，可在数据说明中核查。',
          )}
        </div>
      </>
    );
  }
  if (tab === 'publishers') {
    const pubs = group(rows, 'publisher', m),
      s = stats(rows, m),
      points = pubs.filter((g) => g.n >= 10).slice(0, 40);
    const scatter = {
      ...b,
      tooltip: {
        ...b.tooltip,
        trigger: 'item',
        renderMode: 'richText',
        formatter: (d: any) =>
          d.data.name +
          '\n' +
          d.value[0] +
          ' 条记录\n累计 ' +
          fmt(d.value[1], 2) +
          ' 百万份\n中位数 ' +
          fmt(d.value[2], 3),
      },
      grid: { ...b.grid, bottom: 50 },
      xAxis: {
        ...b.yAxis,
        name: '发行记录数',
        nameLocation: 'middle',
        nameGap: 26,
      },
      yAxis: { ...b.yAxis, name: '累计销量 / 百万份' },
      series: [
        {
          type: 'scatter',
          symbolSize: (v: any) => Math.min(48, 8 + Math.sqrt(v[2]) * 26),
          data: points.map((g) => ({
            name: g.name,
            value: [g.n, g.total, g.median],
            itemStyle: { color: color(g.name), opacity: 0.8 },
          })),
        },
      ],
    };
    const perYear = ys.map((y) =>
      stats(
        rows.filter((r) => r.year === y),
        m,
      ),
    );
    const conc = {
      ...b,
      grid: { ...b.grid, top: 45, bottom: 50 },
      xAxis: { ...b.xAxis, data: ys },
      yAxis: [
        { ...b.yAxis, min: 0, max: 100, name: '前五家份额 %' },
        {
          ...b.yAxis,
          min: 0,
          max: 1,
          name: '集中度 HHI',
          splitLine: { show: false },
        },
      ],
      series: [
        {
          type: 'line',
          name: '前五家份额',
          data: perYear.map((s) => (s.cr5 === null ? null : s.cr5 * 100)),
          itemStyle: { color: '#5c82d5' },
          symbol: 'none',
        },
        {
          type: 'line',
          name: 'HHI',
          yAxisIndex: 1,
          data: perYear.map((s) => s.hhi),
          itemStyle: { color: '#cb9261' },
          symbol: 'none',
        },
      ],
    };
    const curve = lorenz(rows, m);
    const lc = {
      ...b,
      xAxis: {
        ...b.yAxis,
        min: 0,
        max: 100,
        name: '记录累计占比 %',
        nameLocation: 'middle',
        nameGap: 24,
      },
      yAxis: { ...b.yAxis, min: 0, max: 100, name: '销量累计占比 %' },
      series: [
        {
          type: 'line',
          name: '完全均等参考线',
          data: [
            [0, 0],
            [100, 100],
          ],
          lineStyle: { color: '#aab7ca', type: 'dashed' },
          symbol: 'none',
        },
        {
          type: 'line',
          name: '样本销量分布',
          data: curve.filter(
            (_, i) =>
              i % Math.max(1, Math.floor(curve.length / 400)) === 0 ||
              i === curve.length - 1,
          ),
          symbol: 'none',
          areaStyle: { color: '#e5edfb' },
          itemStyle: { color: '#567dd5' },
        },
      ],
      grid: { ...b.grid, bottom: 75 },
    };
    const sorted = [...rows].sort((a, b) => b[m] - a[m]),
      top1 =
        sum(sorted.slice(0, Math.ceil(rows.length * 0.01)), m) / (s.total || 1);
    return (
      <>
        <div className="chart-grid">
          {chart(
            '发行数量与销量表现',
            '至少 10 条记录的销量前 40 家 · 气泡随中位数增大',
            scatter,
            350,
            (e: any, d: any) => {
              if (e === 'click') change({ publishers: [d.data.name] });
            },
          )}
          {chart(
            '发行商集中度随年代变化',
            'HHI = 发行商销量份额平方和，仅描述当前样本',
            conc,
            350,
          )}
        </div>
        {chart(
          '销量如何集中在少数游戏上？',
          scope + ' · ' + LABELS[m] + ' · 从低销量记录向高销量累加',
          lc,
          340,
        )}
        <div className="insight">
          当前 {fmt(rows.length, 0)} 条记录中，销量最高 1% 的记录贡献{' '}
          {pct(top1)}；前五家发行商贡献 {pct(s.cr5)}。可打开“排除头部
          1%”检验图表结论是否依赖少量爆款。
        </div>
      </>
    );
  }
  if (tab === 'ratings') return <Ratings {...p} />;
  if (tab === 'quality') {
    const a = manifest.audit,
      coverage = bars([
        { name: '分析样本', value: a.validRows },
        { name: '键匹配成功', value: a.matched },
        { name: '媒体评分可用', value: a.criticAvailable },
        { name: '玩家评分可用', value: a.userAvailable },
        { name: '双评分可用', value: a.bothAvailable },
      ]);
    return (
      <>
        <div className="chart-grid">
          {chart(
            '评分扩展覆盖率',
            '完整数据集固定审计；不随当前筛选变化',
            coverage,
            290,
          )}
          <section className="method-card">
            <p className="eyebrow">DATA QUALITY</p>
            <h2>保留问题，才能解释结果</h2>
            <div className="audit-grid">
              {[
                ['原始记录', a.rawRows],
                ['完全重复移除', a.exactDuplicates],
                ['缺年或范围外等排除', a.excludedRows],
                ['业务键冲突', a.conflictRows],
                ['疑似异常年份', a.suspectYears],
                ['评分未匹配', a.unmatched],
              ].map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  <strong>{fmt(Number(v), 0)}</strong>
                </div>
              ))}
            </div>
          </section>
        </div>
        <section className="method-card">
          <h2>读图之前：五个统计约定</h2>
          <ol className="method-list">
            <li>
              <b>年份是发行年。</b>
              销量是数据快照中的累计销量，不是当年的市场销售额。新游戏的累积窗口较短，2016
              年属于观察截止边界。
            </li>
            <li>
              <b>一行是一个平台版本记录。</b>
              同名游戏可能出现在不同平台。业务键冲突保留并标记，不自动相加或覆盖。
            </li>
            <li>
              <b>地图只支持地区级分析。</b>
              北美、欧洲、日本采用示意锚点，“其他地区”独立汇总。地区份额分母为四地区销量之和。
            </li>
            <li>
              <b>评分缺失不代表零分。</b>
              仅严格匹配名称、平台和年份；歧义键不连接。相关性仅使用成对完整样本，至少
              30 条，不能据此推断因果。
            </li>
            <li>
              <b>敏感性分析按当前销量指标排序。</b>移除前 ceil(n × 1%)
              条记录，同销量按记录 ID 排序。平台窗口为样本年份的 5%—95% 分位。
            </li>
          </ol>
          <p className="method-note">
            全球字段合计 {fmt(a.globalTotal, 2)} M；四地区合计{' '}
            {fmt(a.regionalTotal, 2)} M，差额{' '}
            {fmt(a.globalTotal - a.regionalTotal, 2)}{' '}
            M，来源于各字段的舍入。数据仅代表收录样本，不覆盖整个游戏市场。
          </p>
        </section>
        <section className="method-card">
          <h2>可追溯的数据来源</h2>
          {manifest.sources.map((s: any) => (
            <div className="source-row" key={s.name}>
              <div>
                <h3>{s.name}</h3>
                <a href={s.url} target="_blank" rel="noreferrer">
                  查看公开来源 ↗
                </a>
                <p>获取时间：{s.downloaded_at}</p>
              </div>
              <code>
                SHA-256
                <br />
                {s.sha256}
              </code>
            </div>
          ))}
          <p className="method-note">
            评分来源说明：Kaggle / Rush Kirubi「Video Game Sales with
            Ratings」，此处保留公开镜像快照。底图：Natural Earth，public
            domain。
          </p>
        </section>
        <section className="method-card">
          <h2>异常记录核查</h2>
          {a.flags.map((r: Row) => (
            <button className="flag-row" key={r.id} onClick={() => detail(r)}>
              <b>{r.name}</b>
              <span>
                {r.platform} · {r.year} · 原始 CSV 第 {r.sourceRow} 行
              </span>
              <small>{r.flags.join('；')}</small>
            </button>
          ))}
        </section>
      </>
    );
  }
  return null;
}

function Ratings(p: Props) {
  const { rows, f, reduce, scope, brush, detail, stop } = p,
    [score, setScore] = useState<'critic' | 'user'>('critic'),
    [log, setLog] = useState(true),
    [by, setBy] = useState<'platform' | 'genre'>('platform'),
    m = f.metric,
    b = base();
  const ratingChart = useRef<any>(null);
  const rated = useMemo(
      () => rows.filter((r) => r[score] !== null),
      [rows, score],
    ),
    corr = correlation(rows, score, m);
  const scatter = {
    ...b,
    animation: false,
    tooltip: {
      ...b.tooltip,
      trigger: 'item',
      renderMode: 'richText',
      formatter: (d: any) => {
        const r = rated[d.dataIndex];
        return r
          ? r.name +
              ' [' +
              r.platform +
              ']\n' +
              r[score] +
              ' 分 · ' +
              fmt(r[m], 2) +
              ' 百万份\n评分人数：' +
              (r[score === 'critic' ? 'criticCount' : 'userCount'] ?? '未知') +
              '\n类型：' +
              gn(r.genre)
          : '';
      },
    },
    grid: { left: 18, right: 35, top: 40, bottom: 40, containLabel: true },
    xAxis: {
      ...b.yAxis,
      min: 0,
      max: score === 'critic' ? 100 : 10,
      name: score === 'critic' ? '媒体评分 / 100' : '玩家评分 / 10',
      nameLocation: 'middle',
      nameGap: 26,
    },
    yAxis: {
      ...b.yAxis,
      name: log ? 'ln(1 + 销量 / 百万份)' : '销量 / 百万份',
    },
    brush: {
      toolbox: ['rect', 'clear'],
      xAxisIndex: 0,
      yAxisIndex: 0,
      brushMode: 'single',
      throttleType: 'debounce',
      throttleDelay: 200,
    },
    toolbox: { right: 15, feature: { brush: { type: ['rect', 'clear'] } } },
    series: [
      {
        type: 'scatter',
        symbolSize: 5,
        progressive: 3000,
        animation: false,
        data: rated.map((r) => ({
          id: r.id,
          name: r.name,
          value: [r[score], log ? Math.log1p(r[m]) : r[m]],
          itemStyle: { color: color(r.genre), opacity: 0.5 },
        })),
        emphasis: {
          itemStyle: { opacity: 1, borderColor: '#1e3871', borderWidth: 1 },
        },
      },
    ],
  };
  const both = rows.filter((r) => r.critic !== null && r.user !== null),
    edges = Array.from({ length: 20 }, (_, i) => -100 + i * 10),
    bins = edges.map(
      (v, i) =>
        both.filter((r) => {
          const gap = r.critic! - r.user! * 10;
          return gap >= v && (gap < v + 10 || (i === 19 && gap === 100));
        }).length,
    );
  const gap = {
    ...b,
    xAxis: {
      ...b.xAxis,
      data: edges.map((v) => v + '~' + (v + 10)),
      axisLabel: { fontSize: 12, rotate: 35 },
    },
    yAxis: { ...b.yAxis, name: '记录数' },
    series: [
      {
        type: 'bar',
        data: bins.map((v, i) => ({
          value: v,
          itemStyle: { color: edges[i] < 0 ? '#64b5a5' : '#869adb' },
        })),
      },
    ],
  };
  const grouped = group(rows, by, m)
      .map((g) => ({ ...g, ...correlation(g.rows, score, m) }))
      .filter((g) => g.rho !== null)
      .slice(0, 12),
    co = bars(
      grouped.map((g) => ({
        name: (by === 'genre' ? gn(g.name) : g.name) + ' (n=' + g.n + ')',
        value: g.rho!,
        color: g.rho! >= 0 ? '#6693cf' : '#ca8d91',
      })),
    );
  co.tooltip = {
    ...b.tooltip,
    trigger: 'item',
    renderMode: 'richText',
    formatter: (d: any) => {
      const g = grouped[d.dataIndex];
      return g
        ? gn(g.name) +
            '\nSpearman ρ = ' +
            fmt(g.rho, 3) +
            '\n成对样本 n=' +
            g.n +
            ' / ' +
            g.rows.length +
            '\n评分覆盖率 ' +
            pct(g.n / g.rows.length)
        : '';
    },
  };
  co.xAxis.min = -1;
  co.xAxis.max = 1;
  co.series[0].label.formatter = (d: any) => fmt(d.value, 3);
  co.series[0].markLine = {
    symbol: 'none',
    data: [{ xAxis: 0 }],
    label: { show: false },
    lineStyle: { color: '#bbc8d8' },
  };
  return (
    <>
      <div className="rating-controls">
        <div className="segmented">
          <Button
            variant={score === 'critic' ? 'default' : 'ghost'}
            onClick={() => {
              stop();
              brush([]);
              setScore('critic');
            }}
          >
            媒体评分
          </Button>
          <Button
            variant={score === 'user' ? 'default' : 'ghost'}
            onClick={() => {
              stop();
              brush([]);
              setScore('user');
            }}
          >
            玩家评分
          </Button>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            stop();
            ratingChart.current?.dispatchAction({
              type: 'takeGlobalCursor',
              key: 'brush',
              brushOption: { brushType: 'rect', brushMode: 'single' },
            });
          }}
        >
          框选游戏
        </Button>
        <label>
          <input
            type="checkbox"
            checked={log}
            onChange={(e) => {
              stop();
              brush([]);
              setLog(e.target.checked);
            }}
          />{' '}
          log1p 销量坐标
        </label>
        <span>
          有效评分 {fmt(rated.length, 0)} / {fmt(rows.length, 0)} · 覆盖率{' '}
          {pct(rows.length ? rated.length / rows.length : 0)} · Spearman ρ ={' '}
          <b>{fmt(corr.rho, 3)}</b>
        </span>
      </div>
      <Chart
        title="高评分，是否伴随高销量？"
        subtitle={
          scope +
          ' · ' +
          LABELS[m] +
          ' · 点击“框选游戏”后拖动，可联动下方游戏列表'
        }
        option={scatter}
        onReady={(c) => {
          ratingChart.current = c;
        }}
        height={440}
        reduce
        onExport={stop}
        onEvent={(e, d) => {
          if (e === 'click' && rated[d.dataIndex]) detail(rated[d.dataIndex]);
          if (e === 'brushSelected') {
            const indices = d.batch?.[0]?.selected?.[0]?.dataIndex || [];
            brush(indices.map((i: number) => rated[i]?.id).filter(Boolean));
          }
        }}
        footer={
          corr.rho === null ? (
            '当前有效样本不足 30 条，或变量无变化，暂不计算相关系数。'
          ) : (
            <>
              <p>
                相关系数仅描述当前有效评分样本，不能证明评分导致销量。颜色表示游戏类型。
              </p>
              <div className="genre-key">
                {Object.keys(GENRES)
                  .filter((g) => rated.some((r) => r.genre === g))
                  .map((g) => (
                    <span key={g}>
                      <i style={{ background: color(g) }} />
                      {gn(g)}
                    </span>
                  ))}
              </div>
            </>
          )
        }
      />
      <div className="chart-grid">
        <Chart
          title="媒体与玩家，评价一致吗？"
          subtitle={
            '媒体分 − 玩家分 × 10 · 双评分样本 ' + fmt(both.length, 0) + ' 条'
          }
          option={gap}
          height={330}
          reduce={reduce}
          onExport={stop}
          footer="负值：玩家评分相对更高；正值：媒体评分相对更高。"
        />
        <section>
          <div className="inline-control">
            <NativeSelect
              aria-label="相关性分组"
              value={by}
              onChange={(e) => setBy(e.target.value as any)}
            >
              <option value="platform">按平台比较</option>
              <option value="genre">按类型比较</option>
            </NativeSelect>
          </div>
          <Chart
            title="关联强弱是否因分组而异？"
            subtitle="仅显示有效样本 ≥ 30 且变量有变化的分组"
            option={co}
            height={330}
            reduce={reduce}
            onExport={stop}
          />
        </section>
      </div>
    </>
  );
}
