/* ECharts and optional WebMCP provide heterogeneous option/event payloads.
 * Keep permissive types at these UI integration boundaries; the data model
 * and every statistical function are strictly typed in lib/analytics.ts. */
/* oxlint-disable typescript/no-explicit-any */
'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ECharts } from 'echarts';
import { Crosshair } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Chart, loadCharts } from './chart';
import {
  regions,
  preference,
  sum,
  fmt,
  pct,
  gn,
  LABELS,
  type Row,
  type Metric,
} from '@/lib/analytics';
export default function WorldMap({
  rows,
  metric,
  reduce,
  onRegion,
  onExport,
  scope,
  layer = 'volume',
  focusGenre = 'Role-Playing',
}: {
  rows: Row[];
  metric: Metric;
  reduce: boolean;
  onRegion: (m: Metric) => void;
  onExport: () => void;
  scope: string;
  layer?: 'volume' | 'specialization';
  focusGenre?: string;
}) {
  const [loaded, setLoaded] = useState(false),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0),
    c = useRef<ECharts | null>(null);
  useEffect(() => {
    let stop = false;
    const controller = new AbortController();
    Promise.all([
      loadCharts(),
      fetch('/data/world.json', { signal: controller.signal }).then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      }),
    ])
      .then(([ec, geo]) => {
        ec.registerMap('gamescope-world', geo as any);
        if (!stop) {
          setLoaded(true);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!stop) setFailed(true);
      });
    return () => {
      stop = true;
      controller.abort();
    };
  }, [retry]);
  const rs = useMemo(() => regions(rows), [rows]);
  const pref = useMemo(
    () => preference(rows).filter((p) => p.genre === focusGenre),
    [rows, focusGenre],
  );
  const option = useMemo(
    () => ({
      animation: !reduce,
      animationDurationUpdate: 450,
      tooltip: {
        trigger: 'item',
        confine: true,
        renderMode: 'richText',
        backgroundColor: '#0b1830',
        borderColor: '#5578ad',
        padding: 13,
        textStyle: { color: '#f2f6ff', fontSize: 13 },
        formatter: (p: any) => {
          const r = rs.find((x) => x.name === p.name);
          return r
            ? [
                r.name + ' · ' + scope,
                fmt(r.total, 2) + ' 百万份  /  ' + pct(r.share),
                '领先类型：' + (r.total ? gn(r.genre || '') : '—'),
                '有销量记录：' +
                  rows.filter((g) => g[r.key] > 0).length +
                  ' 条',
                ...(layer === 'specialization'
                  ? [
                      gn(focusGenre) +
                        ' LQ：' +
                        fmt(
                          pref.find((p) => p.region === r.key)?.lq ?? null,
                          2,
                        ),
                    ]
                  : []),
                '领先平台：' + (r.total ? r.platform : '—'),
                '地区示意锚点，不代表国家销量',
              ].join('\n')
            : '';
        },
      },
      geo: {
        map: 'gamescope-world',
        tooltip: { show: false },
        roam: true,
        scaleLimit: { min: 0.8, max: 5 },
        left: '4%',
        right: '4%',
        top: '10%',
        bottom: '12%',
        preserveAspect: true,
        preserveAspectAlign: 'center',
        preserveAspectVerticalAlign: 'middle',
        itemStyle: {
          areaColor: '#1a3354',
          borderColor: '#567497',
          borderWidth: 0.6,
        },
        emphasis: { disabled: true },
        select: { disabled: true },
        silent: false,
      },
      graphic: [
        {
          type: 'text',
          left: 24,
          bottom: 18,
          style: {
            text:
              scope +
              (layer === 'volume'
                ? ' · 气泡面积 ∝ 地区累计销量'
                : ' · 气泡面积 ∝ ' +
                  gn(focusGenre) +
                  '地区销量；LQ 为相对偏好'),
            fill: '#b0c1da',
            font: '12px Bahnschrift, Microsoft YaHei UI',
          },
        },
      ],
      series: [
        {
          id: 'market-bubbles',
          type: reduce ? 'scatter' : 'effectScatter',
          coordinateSystem: 'geo',
          rippleEffect: {
            brushType: 'stroke',
            scale: 1.7,
            period: 5,
            number: 2,
          },
          showEffectOn: 'emphasis',
          symbolSize: (v: any) =>
            v[2] > 0
              ? Math.sqrt(
                  v[2] /
                    Math.max(
                      ...rs.map((r) =>
                        layer === 'volume'
                          ? r.total
                          : sum(
                              rows.filter((g) => g.genre === focusGenre),
                              r.key,
                            ),
                      ),
                      1,
                    ),
                ) * 80
              : 0,
          label: {
            valueAnimation: true,
            show: true,
            position: 'top',
            distance: 12,
            color: '#e6f0ff',
            fontSize: 13,
            formatter: (p: any) =>
              p.name +
              '\n' +
              (layer === 'volume'
                ? fmt(p.value[2], 1) + ' M'
                : gn(focusGenre) +
                  '\nLQ ' +
                  fmt(
                    pref.find((r) => r.region === p.data.key)?.lq ?? null,
                    2,
                  )),
          },
          emphasis: { scale: 1.07 },
          data: rs
            .filter((r) => r.coord)
            .map((r) => ({
              name: r.name,
              key: r.key,
              value: [
                ...r.coord!,
                layer === 'volume'
                  ? r.total
                  : sum(
                      rows.filter((g) => g.genre === focusGenre),
                      r.key,
                    ),
              ],
              itemStyle: {
                color: r.color,
                opacity:
                  metric === 'global' || metric === r.key?.toString()
                    ? 0.85
                    : 0.38,
                shadowBlur: 18,
                shadowColor: r.color,
              },
            })),
        },
      ],
    }),
    [rs, metric, reduce, scope, rows, layer, focusGenre, pref],
  );
  return (
    <div className="atlas">
      <div className="atlas-heading">
        <div>
          <p className="eyebrow">GLOBAL SALES ATLAS</p>
          <h2>世界销量版图</h2>
          <p>四个地区，一份全球游戏市场切片</p>
        </div>
        <Button
          variant="ghost"
          onClick={() =>
            c.current?.setOption({ geo: { zoom: 1, center: null } })
          }
          aria-label="地图视角复位"
        >
          <Crosshair size={15} />
          复位
        </Button>
      </div>
      <div className="atlas-map">
        {loaded ? (
          <Chart
            option={option}
            height={420}
            dark
            reduce={reduce}
            onReady={(chart) => {
              c.current = chart;
            }}
            onExport={onExport}
            onEvent={(e, p) => {
              if (e === 'click' && p.data?.key) onRegion(p.data.key);
            }}
          />
        ) : (
          <div className="map-fallback">
            {failed ? (
              <>
                <p>世界底图未能加载，仍可通过下方地区按钮分析销量。</p>
                <Button
                  onClick={() => {
                    setFailed(false);
                    setRetry((v) => v + 1);
                  }}
                >
                  重新加载地图
                </Button>
              </>
            ) : (
              <p>正在载入本地世界底图…</p>
            )}
          </div>
        )}
      </div>
      <div className="region-grid">
        {rs.map((r) => (
          <button
            className={'region-tile ' + (metric === r.key ? 'selected' : '')}
            aria-pressed={metric === r.key}
            onClick={() => onRegion(metric === r.key ? 'global' : r.key)}
            key={r.key}
            style={{ '--region-color': r.color } as React.CSSProperties}
          >
            <span className="region-name">
              <i />
              {r.name}
              <small>{pct(r.share)}</small>
            </span>
            <strong>
              {fmt(r.total, 1)} <em>M</em>
            </strong>
            <span className="region-en">
              {r.en}
              {r.key === 'other' ? ' · 独立汇总' : ''}
            </span>
          </button>
        ))}
      </div>
      <p className="atlas-note">
        地图按地区聚合，锚点仅示意位置；其他地区不拆分到国家。当前关联指标：
        {LABELS[metric]}。
      </p>
    </div>
  );
}
