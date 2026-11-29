/* ECharts and optional WebMCP provide heterogeneous option/event payloads.
 * Keep permissive types at these UI integration boundaries; the data model
 * and every statistical function are strictly typed in lib/analytics.ts. */
/* oxlint-disable typescript/no-explicit-any */
'use client';
import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ECharts } from 'echarts';

let engine: Promise<typeof import('echarts')> | null = null;
export const loadCharts = () => (engine ??= import('echarts'));
export function Chart({
  option,
  height = 310,
  title,
  subtitle,
  dark = false,
  reduce = false,
  onEvent,
  onReady,
  onExport,
  footer,
  className = '',
  exportContext,
  exportSource,
}: {
  option: any;
  height?: number;
  title?: string;
  subtitle?: string;
  dark?: boolean;
  reduce?: boolean;
  onEvent?: (event: string, p: any) => void;
  onReady?: (chart: ECharts) => void;
  onExport?: () => void;
  footer?: React.ReactNode;
  className?: string;
  exportContext?: string;
  exportSource?: string;
}) {
  const el = useRef<HTMLDivElement>(null),
    chart = useRef<ECharts | null>(null),
    events = useRef(onEvent),
    ready = useRef(onReady),
    [error, setError] = useState(''),
    [exporting, setExporting] = useState(false),
    [exportNotice, setExportNotice] = useState(''),
    [exportUrl, setExportUrl] = useState('');
  useEffect(
    () => () => {
      if (exportUrl) URL.revokeObjectURL(exportUrl);
    },
    [exportUrl],
  );
  const latest = useRef({ option, reduce });
  latest.current = { option, reduce };
  events.current = onEvent;
  ready.current = onReady;
  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;
    const clear = () => {
      if (latest.current.option.brush)
        chart.current?.dispatchAction({ type: 'brush', areas: [] });
    };
    document.addEventListener('gamescope:clear-brush', clear);
    loadCharts()
      .then((ec) => {
        if (disposed || !el.current) return;
        const c = ec.init(el.current, undefined, { renderer: 'canvas' });
        chart.current = c;
        for (const event of [
          'click',
          'brushSelected',
          'brushEnd',
          'datazoom',
          'georoam',
        ])
          c.on(event, (p: any) => events.current?.(event, p));
        observer = new ResizeObserver(() => c.resize());
        observer.observe(el.current);
        ready.current?.(c);
        c.setOption({
          ...latest.current.option,
          animation:
            !latest.current.reduce && latest.current.option.animation !== false,
        });
      })
      .catch(() => setError('图表加载失败，请刷新页面重试。'));
    return () => {
      disposed = true;
      document.removeEventListener('gamescope:clear-brush', clear);
      observer?.disconnect();
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);
  useEffect(() => {
    if (chart.current) {
      try {
        chart.current.setOption(
          { ...option, animation: !reduce && option.animation !== false },
          { replaceMerge: ['series'], lazyUpdate: false },
        );
      } catch {
        setError('图表数据暂不可用，请重置筛选。');
      }
    }
  }, [option, reduce]);
  const exportImage = async () => {
    onExport?.();
    const c = chart.current;
    if (!c) return;
    setExporting(true);
    setExportNotice('');
    try {
      c.dispatchAction({ type: 'hideTip' });
      await new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      );
      c.setOption({ ...latest.current.option, animation: false });
      const url = c.getDataURL({
        type: 'png',
        pixelRatio: 2,
        backgroundColor: dark ? '#11213b' : '#fff',
        excludeComponents: ['toolbox'],
      });
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height + 160;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = dark ? '#11213b' : '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = dark ? '#e8f1ff' : '#2e4565';
      ctx.font = 'bold 27px Microsoft YaHei, sans-serif';
      ctx.fillText(title || '世界销量地图', 30, 42, canvas.width - 60);
      ctx.font = '17px Microsoft YaHei, sans-serif';
      ctx.fillStyle = dark ? '#8da7ca' : '#7c8fa9';
      const scope =
        exportContext ??
        document.querySelector('.shell')?.getAttribute('data-export-context') ??
        '';
      const lines = [subtitle || '地区级销量 · 单位：百万份', scope];
      lines.forEach((s, i) =>
        ctx.fillText(s, 30, 76 + i * 28, canvas.width - 60),
      );
      ctx.drawImage(img, 0, 130);
      ctx.font = '15px Segoe UI, Microsoft YaHei, sans-serif';
      ctx.fillText(
        exportSource ??
          'GameScope · VGChartz / Metacritic · 历史快照，年份为发行年',
        30,
        canvas.height - 10,
        canvas.width - 60,
      );
      const a = document.createElement('a');
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (result) =>
            result ? resolve(result) : reject(new Error('PNG encoding failed')),
          'image/png',
        ),
      );
      const downloadUrl = URL.createObjectURL(blob);
      a.href = downloadUrl;
      a.download = (title || '世界销量地图') + '.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setExportUrl(downloadUrl);
      setExportNotice('PNG 已生成');
    } catch {
      setExportNotice('图片导出失败，请重试。');
    } finally {
      setExporting(false);
      if (!c.isDisposed())
        c.setOption({
          ...latest.current.option,
          animation:
            !latest.current.reduce && latest.current.option.animation !== false,
        });
    }
  };
  return (
    <section
      className={'chart-panel ' + (dark ? 'chart-dark ' : '') + className}
    >
      {title && (
        <div className="panel-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={'导出 ' + title + ' PNG'}
            disabled={exporting}
            onClick={exportImage}
          >
            <Download size={15} />
          </Button>
        </div>
      )}
      <div
        // ECharts mounts a canvas inside this accessible container.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="img"
        aria-label={title || '世界销量地图'}
        ref={el}
        style={{ height, width: '100%', minWidth: 0 }}
      />
      {!title && (
        <Button
          className="map-export"
          variant="ghost"
          size="icon"
          aria-label="导出世界销量地图 PNG"
          disabled={exporting}
          onClick={exportImage}
        >
          <Download size={15} />
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {(exporting || exportNotice) && (
        <output className="chart-export-status">
          {exporting ? '正在生成 PNG…' : exportNotice}
          {!exporting && exportUrl && (
            <a href={exportUrl} download={(title || '世界销量地图') + '.png'}>
              保存图片
            </a>
          )}
        </output>
      )}
      {footer && <div className="chart-footer">{footer}</div>}
    </section>
  );
}
export function base(dark = false): any {
  return {
    backgroundColor: 'transparent',
    textStyle: {
      fontFamily:
        'Bahnschrift, Microsoft YaHei UI, PingFang SC, Noto Sans CJK SC, system-ui, sans-serif',
      color: dark ? '#c7d4e9' : '#46546a',
    },
    animationDuration: 450,
    animationDurationUpdate: 450,
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: dark ? '#111f38' : '#ffffff',
      borderColor: dark ? '#3d5a82' : '#bfc8d6',
      borderWidth: 1,
      padding: 12,
      textStyle: { color: dark ? '#f4f7fc' : '#172238', fontSize: 13 },
    },
    grid: { left: 16, right: 26, top: 35, bottom: 28, containLabel: true },
    xAxis: {
      type: 'category',
      axisLine: { lineStyle: { color: dark ? '#405575' : '#aeb9c8' } },
      axisTick: { show: false },
      axisLabel: { fontSize: 12, color: dark ? '#a9bad3' : '#59677c' },
    },
    yAxis: {
      type: 'value',
      nameTextStyle: { align: 'left', fontSize: 12 },
      splitLine: {
        lineStyle: { color: dark ? '#293d5b' : '#dfe4eb', type: 'solid' },
      },
      axisLabel: { fontSize: 12, color: dark ? '#a9bad3' : '#59677c' },
    },
    legend: {
      type: 'scroll',
      bottom: 0,
      textStyle: { fontSize: 12, color: dark ? '#c0cde0' : '#4f5f75' },
    },
  };
}
