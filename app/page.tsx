/* ECharts and optional WebMCP provide heterogeneous option/event payloads.
 * Keep permissive types at these UI integration boundaries; the data model
 * and every statistical function are strictly typed in lib/analytics.ts. */
/* oxlint-disable typescript/no-explicit-any */
'use client';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Gamepad2,
  Globe2,
  ChartNoAxesCombined,
  MapPin,
  Layers3,
  Building2,
  Star,
  Database,
  Download,
  RotateCcw,
  Maximize2,
  Minimize2,
  Search,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  SlidersHorizontal,
  Check,
  Info,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
} from '@/components/ui/table';
import {
  DEFAULT,
  REGIONS,
  LABELS,
  gn,
  fmt,
  filterRows,
  stats,
  group,
  makeCSV,
  type Row,
  type Filters,
  type Metric,
} from '@/lib/analytics';
import AiAssistant from '@/components/ai-assistant';
import { type Topic } from '@/lib/assistant';
const MarketAtlas = lazy(() => import('@/components/market-atlas'));
const ResearchWorkbench = lazy(() => import('@/components/research-workbench'));
const Panels = lazy(() => import('@/components/panels'));
const NAV = [
  {
    id: 'overview',
    name: '全球总览',
    en: '01 / WORLD MARKET',
    title: '游戏，如何连接世界？',
    intro: '切换地图图层，展开地区画像，追踪游戏在不同市场的表现。',
    icon: Globe2,
  },
  {
    id: 'years',
    name: '发行年代',
    en: '02 / RELEASE YEARS',
    title: '每个年代，都有自己的主场',
    intro: '沿发行年份观察游戏数量、销量分布与类型结构的变化。',
    icon: ChartNoAxesCombined,
  },
  {
    id: 'regions',
    name: '地区偏好',
    en: '03 / REGIONAL PREFERENCE',
    title: '同一个游戏世界，不同的偏好',
    intro: '比较四地区的类型结构，追踪发行商、类型和市场之间的关联。',
    icon: MapPin,
  },
  {
    id: 'platforms',
    name: '平台演变',
    en: '04 / PLATFORM LANDSCAPE',
    title: '平台更替，留下怎样的轨迹？',
    intro: '框选年代、对比平台，在发行图谱中寻找各自的活跃窗口。',
    icon: Layers3,
  },
  {
    id: 'publishers',
    name: '发行商结构',
    en: '05 / PUBLISHER STRUCTURE',
    title: '谁占据市场，谁塑造长尾？',
    intro: '把发行规模、单作表现与销量集中度放在一起观察。',
    icon: Building2,
  },
  {
    id: 'ratings',
    name: '评分探索',
    en: '06 / RATINGS & SALES',
    title: '叫好与叫座，相距多远？',
    intro: '在媒体评价、玩家口碑和销量之间寻找关联，也看见例外。',
    icon: Star,
  },
  {
    id: 'quality',
    name: '数据说明',
    en: '07 / DATA NOTES',
    title: '理解数据，才有可靠的洞察',
    intro: '查看来源、清洗记录、匹配覆盖率和每一个关键统计约定。',
    icon: Database,
  },
] as const;
function save(text: string, name: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function Multi({
  label,
  options,
  values,
  onChange,
  translate = false,
}: {
  label: string;
  options: string[];
  values: string[];
  onChange: (v: string[]) => void;
  translate?: boolean;
}) {
  const [search, setSearch] = useState('');
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="outline" className="filter-button" />}
      >
        {label}
        <span>{values.length ? values.length + ' 项' : '全部'}</span>
        <SlidersHorizontal size={12} />
      </PopoverTrigger>
      <PopoverContent align="start">
        <Input
          aria-label={'搜索' + label}
          placeholder={'搜索' + label}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button variant="ghost" size="sm" onClick={() => onChange([])}>
          清除选择
        </Button>
        <div className="option-list">
          {options
            .filter((o) =>
              (o + ' ' + gn(o)).toLowerCase().includes(search.toLowerCase()),
            )
            .map((o) => (
              <label key={o}>
                <input
                  type="checkbox"
                  checked={values.includes(o)}
                  onChange={() =>
                    onChange(
                      values.includes(o)
                        ? values.filter((v) => v !== o)
                        : [...values, o],
                    )
                  }
                />
                <span>{translate ? gn(o) + ' / ' + o : o}</span>
              </label>
            ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
export default function Home() {
  const [data, setData] = useState<Row[]>([]),
    [manifest, setManifest] = useState<any>(null),
    [loadError, setLoadError] = useState(''),
    [attempt, setAttempt] = useState(0),
    [tab, setTab] = useState<Topic>('overview'),
    [f, setF] = useState<Filters>({ ...DEFAULT }),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1),
    [reduced, setReduced] = useState(false),
    [fullscreen, setFullscreen] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [detail, setDetail] = useState<Row | null>(null),
    [search, setSearch] = useState(''),
    [sort, setSort] = useState('sales-desc'),
    [page, setPage] = useState(0),
    [compares, setCompares] = useState<string[]>([]),
    [notice, setNotice] = useState(''),
    [recordsOpen, setRecordsOpen] = useState(false),
    [assistantOpen, setAssistantOpen] = useState(false);
  const stop = useCallback(() => setPlaying(false), []);
  useEffect(() => {
    let canceled = false;
    const ctrl = new AbortController();
    setLoadError('');
    Promise.all([
      fetch('/data/games.json', { signal: ctrl.signal }).then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      }),
      fetch('/data/manifest.json', { signal: ctrl.signal }).then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      }),
    ])
      .then(([d, m]: any[]) => {
        if (
          !Array.isArray(d.rows) ||
          d.version !== 1 ||
          m.audit.validRows !== d.rows.length
        )
          throw Error();
        if (!canceled) {
          setData(d.rows);
          setManifest(m);
        }
      })
      .catch(() => {
        if (!canceled)
          setLoadError(
            '本地数据加载失败。请通过一键启动运行项目，并确认 public/data 或构建产物中的数据文件完整。',
          );
      });
    return () => {
      canceled = true;
      ctrl.abort();
    };
  }, [attempt]);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(media.matches);
    const fn = () => setReduced(media.matches);
    media.addEventListener('change', fn);
    return () => media.removeEventListener('change', fn);
  }, []);
  const change = useCallback((patch: Partial<Filters>) => {
    setPlaying(false);
    setSelected([]);
    setPage(0);
    setF((old) => {
      const next = { ...old, ...patch };
      if (next.start > next.end) {
        if (patch.start !== undefined) next.end = next.start;
        else next.start = next.end;
      }
      if (
        next.year !== null &&
        (next.year < next.start || next.year > next.end)
      )
        next.year = null;
      return next;
    });
  }, []);
  const navigate = useCallback((id: Topic) => {
    setPlaying(false);
    setSelected([]);
    setPage(0);
    setTab(id);
    setRecordsOpen(false);
    if (id !== 'years') setF((old) => ({ ...old, year: null }));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  const applyAssistantView = useCallback(
    (nextTopic: Topic, patch: Partial<Filters>) => {
      setPlaying(false);
      setSelected([]);
      setPage(0);
      setRecordsOpen(false);
      setTab(nextTopic);
      setF((old) => {
        const next = { ...old, ...patch };
        if (next.start > next.end) next.end = next.start;
        if (nextTopic !== 'years') next.year = null;
        else if (
          next.year !== null &&
          (next.year < next.start || next.year > next.end)
        )
          next.year = null;
        return next;
      });
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [],
  );
  useEffect(() => {
    const visibility = () => {
      if (document.hidden) setPlaying(false);
    };
    const fs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('fullscreenchange', fs);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('fullscreenchange', fs);
    };
  }, []);
  useEffect(() => {
    if (!playing) return;
    const tick = setInterval(() => {
      setF((old) => {
        const year = old.year ?? old.start;
        if (year >= old.end) return old;
        return { ...old, year: year + 1 };
      });
      setSelected([]);
      setPage(0);
    }, 1500 / speed);
    return () => clearInterval(tick);
  }, [playing, speed]);
  useEffect(() => {
    if (playing && f.year !== null && f.year >= f.end) setPlaying(false);
  }, [f.year, f.end, playing]);
  const rows = useMemo(
      () => filterRows(data, { ...f, year: tab === 'years' ? f.year : null }),
      [data, f, tab],
    ),
    intervalRows = useMemo(
      () => filterRows(data, { ...f, year: null }),
      [data, f],
    ),
    stat = useMemo(() => stats(rows, f.metric), [rows, f.metric]);
  const opts = useMemo(
    () => ({
      genres: [...new Set(data.map((r) => r.genre))].sort(),
      platforms: [...new Set(data.map((r) => r.platform))].sort(),
      publishers: [...new Set(data.map((r) => r.publisher))].sort(),
    }),
    [data],
  );
  const scope =
    tab === 'years' && f.year !== null
      ? String(f.year) + ' 年发行'
      : f.start + '—' + f.end + ' 年发行';
  const context =
    scope +
    ' / ' +
    LABELS[f.metric] +
    ' / ' +
    (f.trim ? '排除头部 1%' : '全部记录');
  const current = NAV.find((n) => n.id === tab)!;
  const filtered = useMemo(() => {
    const set = new Set(selected);
    return rows
      .filter(
        (r) =>
          (!selected.length || set.has(r.id)) &&
          (r.name + ' ' + r.platform + ' ' + r.publisher)
            .toLowerCase()
            .includes(search.toLowerCase()),
      )
      .sort((a, b) =>
        sort === 'name'
          ? a.name.localeCompare(b.name)
          : sort === 'year'
            ? b.year - a.year
            : sort === 'sales-asc'
              ? a[f.metric] - b[f.metric]
              : b[f.metric] - a[f.metric] || a.id.localeCompare(b.id),
      );
  }, [rows, selected, search, sort, f.metric]);
  useEffect(() => setPage(0), [search, sort]);
  useEffect(() => {
    if (!selected.length)
      document.dispatchEvent(new Event('gamescope:clear-brush'));
  }, [selected.length]);
  const reset = () => {
    stop();
    setF({ ...DEFAULT });
    setSelected([]);
    setSearch('');
    setCompares([]);
    setRecordsOpen(false);
    setPage(0);
  };
  const togglePlay = () => {
    if (playing) {
      stop();
      return;
    }
    setSelected([]);
    setPage(0);
    setF((old) => ({
      ...old,
      year: old.year === null || old.year >= old.end ? old.start : old.year,
    }));
    setPlaying(true);
  };
  const selectBrush = useCallback((ids: string[]) => {
    if (ids.length) setRecordsOpen(true);
    setSelected((old) =>
      old.length === ids.length && old.every((v, i) => v === ids[i])
        ? old
        : ids,
    );
    setPage(0);
  }, []);
  const exportRecords = () => {
    stop();
    save(
      makeCSV(
        [
          '记录ID',
          '游戏名称',
          '平台',
          '发行年',
          '类型',
          '发行商',
          '全球销量_百万份',
          '北美销量_百万份',
          '欧洲销量_百万份',
          '日本销量_百万份',
          '其他销量_百万份',
          '媒体评分_100',
          '玩家评分_10',
          '媒体人数',
          '玩家人数',
          '开发商',
          '分级',
          '匹配状态',
          '质量标记',
          '筛选条件',
        ],
        filtered.map((r) => [
          r.id,
          r.name,
          r.platform,
          r.year,
          r.genre,
          r.publisher,
          r.global,
          r.na,
          r.eu,
          r.jp,
          r.other,
          r.critic,
          r.user,
          r.criticCount,
          r.userCount,
          r.developer,
          r.rating,
          r.match,
          r.flags.join(';'),
          JSON.stringify({ ...f, search, selectedIds: selected }),
        ]),
      ),
      'GameScope-游戏记录.csv',
    );
    setNotice('已导出 ' + filtered.length + ' 条游戏记录');
  };
  const exportAggregate = () => {
    stop();
    save(
      makeCSV(
        [
          '平台',
          '记录数',
          '累计销量_百万份',
          '均值_百万份',
          '中位数_百万份',
          '销量地区',
          '筛选条件',
        ],
        group(filtered, 'platform', f.metric).map((g) => [
          g.name,
          g.n,
          g.total,
          g.mean,
          g.median,
          LABELS[f.metric],
          JSON.stringify({ ...f, search, selectedIds: selected }),
        ]),
      ),
      'GameScope-平台汇总.csv',
    );
    setNotice('已导出当前平台汇总');
  };
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(t);
  }, [notice]);
  const toolState = useRef({ f, tab, stat, change, navigate, opts });
  toolState.current = { f, tab, stat, change, navigate, opts };
  useEffect(() => {
    const ctx = (document as any).modelContext;
    if (!ctx?.registerTool) return;
    const life = new AbortController();
    const register = (tool: any) => {
      try {
        Promise.resolve(ctx.registerTool(tool, { signal: life.signal })).catch(
          () => {},
        );
      } catch {}
    };
    register({
      name: 'read_game_view',
      description:
        'Read the active GameScope topic, filters and computed sample summary.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      execute: () => {
        const s = toolState.current;
        return { topic: s.tab, filters: s.f, summary: s.stat };
      },
    });
    register({
      name: 'set_game_filters',
      description:
        'Update local GameScope filters and optionally switch the visible topic. Does not change source data.',
      inputSchema: {
        type: 'object',
        properties: {
          topic: { type: 'string', enum: NAV.map((n) => n.id) },
          start: { type: 'integer', minimum: 1980, maximum: 2016 },
          end: { type: 'integer', minimum: 1980, maximum: 2016 },
          year: {
            anyOf: [
              { type: 'integer', minimum: 1980, maximum: 2016 },
              { type: 'null' },
            ],
          },
          metric: {
            type: 'string',
            enum: ['global', 'na', 'eu', 'jp', 'other'],
          },
          trim: { type: 'boolean' },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false },
      execute: async (input: any) => {
        if (!input || typeof input !== 'object' || Array.isArray(input))
          throw Error('Expected object');
        const keys = ['topic', 'start', 'end', 'year', 'metric', 'trim'];
        if (Object.keys(input).some((k) => !keys.includes(k)))
          throw Error('Unknown field');
        for (const k of ['start', 'end', 'year'])
          if (
            k in input &&
            !(k === 'year' && input[k] === null) &&
            (!Number.isInteger(input[k]) || input[k] < 1980 || input[k] > 2016)
          )
            throw Error('Invalid year');
        if (input.metric && !Object.keys(LABELS).includes(input.metric))
          throw Error('Invalid region');
        if ('trim' in input && typeof input.trim !== 'boolean')
          throw Error('Invalid trim');
        if (input.topic && !NAV.some((n) => n.id === input.topic))
          throw Error('Invalid topic');
        const s = toolState.current;
        if (input.year != null && (input.topic ?? s.tab) !== 'years')
          throw Error(
            'Single-year playback is available only in the years topic',
          );
        if ((input.start ?? s.f.start) > (input.end ?? s.f.end))
          throw Error('Invalid range');
        const { topic, ...patch } = input;
        s.change(patch);
        if (topic) s.navigate(topic);
        await new Promise((r) => setTimeout(r, 100));
        return {
          filters: toolState.current.f,
          topic: toolState.current.tab,
          summary: toolState.current.stat,
        };
      },
    });
    return () => life.abort();
  }, []);
  return (
    <div
      data-export-context={
        context +
        '; 类型：' +
        (f.genres.map(gn).join('、') || '全部') +
        '; 平台：' +
        (f.platforms.join('、') || '全部') +
        '; 发行商：' +
        (f.publishers.join('、') || '全部')
      }
      className={
        'shell ' +
        (fullscreen ? 'presentation ' : '') +
        (assistantOpen ? 'assistant-open' : '')
      }
    >
      <aside className="sidebar">
        <button
          className="brand"
          onClick={() => navigate('overview')}
          aria-label="GameScope 首页"
        >
          <Gamepad2 />
          <span>
            GAME<span className="brand-accent">SCOPE</span>
          </span>
        </button>
        <p className="side-label">游戏市场观察站</p>
        <span className="nav-caption">EXPLORE / 探索</span>
        <nav>
          {NAV.map(({ id, name, icon: Icon }) => (
            <Button
              variant="ghost"
              className={'nav-item ' + (tab === id ? 'active' : '')}
              key={id}
              onClick={() => navigate(id)}
              aria-current={tab === id ? 'page' : undefined}
            >
              <Icon />
              {name}
              {tab === id && <i className="nav-active-dot" />}
            </Button>
          ))}
        </nav>
        <div className="side-feature">
          <span>07</span>
          <p>
            研究专题
            <br />
            <small>每个问题，都有自己的探索方式</small>
          </p>
        </div>
        <div className="side-foot">
          VGCHARTZ × METACRITIC
          <br />
          1980 — 2016 · 历史数据探索
          <br />
          <span className="offline-indicator">离线可用 · 本地快照</span>
        </div>
      </aside>
      <main className="workspace">
        <header className="topbar">
          <span>
            数据探索与可视化 <b>/</b> {current.name}
          </span>
          <div className="top-actions">
            <span className="status-dot">历史数据快照</span>
            <label className="motion-toggle">
              <input
                type="checkbox"
                checked={reduced}
                onChange={(e) => setReduced(e.target.checked)}
              />
              减少动画
            </label>
            <Button
              variant="ghost"
              aria-label={fullscreen ? '退出全屏演示' : '全屏演示'}
              onClick={async () => {
                try {
                  if (document.fullscreenElement)
                    await document.exitFullscreen();
                  else await document.documentElement.requestFullscreen();
                } catch {
                  setNotice('浏览器暂不支持全屏，可使用 F11。');
                }
              }}
            >
              {fullscreen ? <Minimize2 /> : <Maximize2 />}
              <span>演示</span>
            </Button>
          </div>
        </header>
        <div className="page-body">
          <div className="heading-row">
            <div>
              <p className="eyebrow">{current.en}</p>
              <h1>{current.title}</h1>
              <p className="intro">{current.intro}</p>
            </div>
            <Button
              variant="outline"
              className="export-primary"
              onClick={reset}
              disabled={!manifest}
            >
              <RotateCcw />
              重置条件
            </Button>
          </div>
          <div>
            <details className="filter-drawer">
              <summary>
                <SlidersHorizontal size={15} />
                筛选研究样本<span>年份 / 类型 / 平台 / 发行商</span>
              </summary>
              <div className="filters">
                <span className="filter-label">
                  <SlidersHorizontal size={15} />
                  筛选
                </span>
                <label className="year-select">
                  发行年
                  <NativeSelect
                    aria-label="起始年份"
                    value={f.start}
                    onChange={(e) =>
                      change({ start: Number(e.target.value), year: null })
                    }
                  >
                    {Array.from({ length: 37 }, (_, i) => (
                      <option key={i} value={1980 + i}>
                        {1980 + i}
                      </option>
                    ))}
                  </NativeSelect>
                  <span>—</span>
                  <NativeSelect
                    aria-label="结束年份"
                    value={f.end}
                    onChange={(e) =>
                      change({ end: Number(e.target.value), year: null })
                    }
                  >
                    {Array.from({ length: 37 }, (_, i) => (
                      <option key={i} value={1980 + i}>
                        {1980 + i}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <Multi
                  label="类型"
                  options={opts.genres}
                  values={f.genres}
                  onChange={(genres) => change({ genres })}
                  translate
                />
                <Multi
                  label="平台"
                  options={opts.platforms}
                  values={f.platforms}
                  onChange={(platforms) => change({ platforms })}
                />
                <Multi
                  label="发行商"
                  options={opts.publishers}
                  values={f.publishers}
                  onChange={(publishers) => change({ publishers })}
                />
                <NativeSelect
                  aria-label="销量地区"
                  value={f.metric}
                  onChange={(e) => change({ metric: e.target.value as Metric })}
                >
                  {Object.entries(LABELS).map(([k, n]) => (
                    <option key={k} value={k}>
                      {n}销量
                    </option>
                  ))}
                </NativeSelect>
                <label className="trim-toggle">
                  <input
                    type="checkbox"
                    checked={f.trim}
                    onChange={(e) => change({ trim: e.target.checked })}
                  />
                  排除头部 1%
                </label>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="重置全部筛选"
                  onClick={reset}
                >
                  <RotateCcw size={15} />
                </Button>
              </div>
            </details>
            <div className="scope-line">
              <span className="scope-tag">{scope}</span>
              <span>{LABELS[f.metric]}销量</span>
              {f.genres.map((g) => (
                <button
                  className="scope-tag removable"
                  key={g}
                  onClick={() =>
                    change({ genres: f.genres.filter((x) => x !== g) })
                  }
                >
                  {gn(g)} ×
                </button>
              ))}
              {f.platforms.map((g) => (
                <button
                  className="scope-tag removable"
                  key={g}
                  onClick={() =>
                    change({ platforms: f.platforms.filter((x) => x !== g) })
                  }
                >
                  {g} ×
                </button>
              ))}
              {f.publishers.length > 0 && (
                <span className="scope-tag">
                  {f.publishers.length} 家发行商
                </span>
              )}
              {f.trim && <span className="scope-tag">已排除头部 1%</span>}
              <span className="scope-explain">
                按发行年份分组的累计销量，不代表当年销售额
              </span>
            </div>
          </div>
          {loadError ? (
            <div className="empty" role="alert">
              <Database />
              <h2>数据暂不可用</h2>
              <p>{loadError}</p>
              <Button onClick={() => setAttempt((v) => v + 1)}>重新读取</Button>
            </div>
          ) : !manifest ? (
            <div className="empty">
              <Database />
              <p>正在读取本地游戏与评分数据…</p>
            </div>
          ) : (
            <>
              {tab !== 'quality' && (
                <div className="sample-strip">
                  <span>
                    研究样本{' '}
                    <strong data-testid="sample-count">
                      {fmt(rows.length, 0)}
                    </strong>{' '}
                    条
                  </span>
                  <span>
                    {LABELS[f.metric]}销量{' '}
                    <strong data-testid="sales-total">
                      {fmt(stat.total, 2)} M
                    </strong>
                  </span>
                  <span>
                    {fmt(new Set(rows.map((r) => r.name)).size, 0)} 个游戏名称
                  </span>
                  <button
                    onClick={() => {
                      setRecordsOpen(true);
                      requestAnimationFrame(() =>
                        document
                          .getElementById('sample-browser')
                          ?.scrollIntoView({
                            behavior: reduced ? 'instant' : 'smooth',
                            block: 'start',
                          }),
                      );
                    }}
                  >
                    查看样本与导出 ↗
                  </button>
                </div>
              )}
              {tab === 'years' && (
                <div className="timeline">
                  <Button
                    className="play-button"
                    size="icon"
                    onClick={togglePlay}
                    aria-label={playing ? '暂停年份播放' : '播放年份'}
                    disabled={f.start === f.end}
                  >
                    {playing ? <Pause /> : <Play />}
                  </Button>
                  <div className="timeline-mode">
                    <b>{f.year === null ? '全部年份' : f.year}</b>
                    <span>{playing ? '正在播放' : '发行年份'}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="前一年"
                    disabled={f.year !== null && f.year <= f.start}
                    onClick={() =>
                      change({
                        year: Math.max(f.start, (f.year ?? f.start) - 1),
                      })
                    }
                  >
                    <ChevronLeft />
                  </Button>
                  <div className="timeline-slider">
                    <input
                      type="range"
                      aria-label="播放年份"
                      min={f.start}
                      max={f.end}
                      value={f.year ?? f.start}
                      onChange={(e) => change({ year: Number(e.target.value) })}
                    />
                    <div>
                      <span>{f.start}</span>
                      <span>{Math.round((f.start + f.end) / 2)}</span>
                      <span>{f.end}</span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="后一年"
                    disabled={f.year !== null && f.year >= f.end}
                    onClick={() =>
                      change({ year: Math.min(f.end, (f.year ?? f.start) + 1) })
                    }
                  >
                    <ChevronRight />
                  </Button>
                  <NativeSelect
                    aria-label="播放速度"
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                  >
                    <option value=".5">0.5×</option>
                    <option value="1">1×</option>
                    <option value="2">2×</option>
                  </NativeSelect>
                  <Button
                    variant="ghost"
                    className="range-button"
                    onClick={() => change({ year: null })}
                  >
                    查看区间
                  </Button>
                </div>
              )}
              {!rows.length && tab !== 'quality' ? (
                <div className="empty">
                  <Search />
                  <h2>当前条件下没有游戏记录</h2>
                  <p>试试扩大年份范围，或清除类型、平台和发行商筛选。</p>
                  <Button onClick={reset}>重置全部筛选</Button>
                </div>
              ) : (
                <Suspense
                  fallback={<div className="empty">正在载入专题视图…</div>}
                >
                  {tab === 'overview' ? (
                    <MarketAtlas
                      rows={rows}
                      metric={f.metric}
                      reduce={reduced}
                      scope={scope}
                      change={change}
                      detail={setDetail}
                      stop={stop}
                    />
                  ) : (
                    <ResearchWorkbench
                      key={tab}
                      tab={tab}
                      rows={tab === 'years' ? intervalRows : rows}
                      frameRows={rows}
                      f={f}
                      reduce={reduced}
                      scope={f.start + '—' + f.end + ' 年发行'}
                      change={change}
                      detail={setDetail}
                      brush={selectBrush}
                      stop={stop}
                      manifest={manifest}
                      compares={compares}
                      setCompares={setCompares}
                    >
                      <Panels
                        tab={tab}
                        rows={tab === 'years' ? intervalRows : rows}
                        f={tab === 'years' ? { ...f, year: null } : f}
                        reduce={reduced}
                        scope={f.start + '—' + f.end + ' 年发行'}
                        change={change}
                        detail={setDetail}
                        brush={selectBrush}
                        stop={stop}
                        manifest={manifest}
                        compares={compares}
                        setCompares={setCompares}
                      />
                    </ResearchWorkbench>
                  )}
                </Suspense>
              )}
              {tab !== 'quality' && (
                <details
                  id="sample-browser"
                  className="sample-browser"
                  open={recordsOpen}
                  onToggle={(e) => setRecordsOpen(e.currentTarget.open)}
                >
                  <summary>
                    <Database size={16} />
                    <b>查看样本与导出</b>
                    <span>
                      {selected.length
                        ? '已选 ' + selected.length + ' 条 · '
                        : ''}
                      {fmt(filtered.length, 0)} 条记录 · 搜索 / 详情 / CSV
                    </span>
                    <ChevronRight size={16} />
                  </summary>
                  <section className="records">
                    <div className="record-heading">
                      <div>
                        <p className="eyebrow">BEHIND THE NUMBERS</p>
                        <h2>回到每一款游戏</h2>
                        <p>
                          {selected.length
                            ? '框选 ' + selected.length + ' 条 · '
                            : ''}
                          当前列表 {fmt(filtered.length, 0)} 条记录 ·
                          点击名称查看详情
                        </p>
                      </div>
                      <div className="record-actions">
                        {selected.length > 0 && (
                          <Button
                            variant="outline"
                            onClick={() => setSelected([])}
                          >
                            清除框选
                          </Button>
                        )}
                        <Button variant="outline" onClick={exportAggregate}>
                          <Download />
                          汇总 CSV
                        </Button>
                        <Button variant="outline" onClick={exportRecords}>
                          <Download />
                          记录 CSV
                        </Button>
                      </div>
                    </div>
                    {selected.length > 0 && (
                      <div className="selection-summary">
                        框选列表统计：{fmt(filtered.length, 0)} 条 ·{' '}
                        {LABELS[f.metric]}累计销量{' '}
                        {fmt(stats(filtered, f.metric).total, 2)} M · 中位数{' '}
                        {fmt(stats(filtered, f.metric).median, 3)} M
                      </div>
                    )}
                    <div className="table-toolbar">
                      <div className="search-box">
                        <Search size={15} />
                        <Input
                          placeholder="搜索游戏、平台或发行商…"
                          aria-label="搜索游戏"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </div>
                      <NativeSelect
                        aria-label="游戏排序"
                        value={sort}
                        onChange={(e) => setSort(e.target.value)}
                      >
                        <option value="sales-desc">销量：从高到低</option>
                        <option value="sales-asc">销量：从低到高</option>
                        <option value="year">发行年：从新到旧</option>
                        <option value="name">名称：A → Z</option>
                      </NativeSelect>
                    </div>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>游戏 / GAME</TableHead>
                          <TableHead>平台</TableHead>
                          <TableHead>发行年</TableHead>
                          <TableHead>类型</TableHead>
                          <TableHead>{LABELS[f.metric]}销量 / M</TableHead>
                          <TableHead>评分收录</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filtered.slice(page * 12, page * 12 + 12).map((r) => (
                          <TableRow key={r.id}>
                            <TableCell>
                              <button
                                className="game-name"
                                onClick={() => {
                                  stop();
                                  setDetail(r);
                                }}
                              >
                                {r.name}
                                {r.flags.length > 0 && <Info size={12} />}
                              </button>
                              <span className="publisher-name">
                                {r.publisher}
                              </span>
                            </TableCell>
                            <TableCell>
                              <span className="platform-chip">
                                {r.platform}
                              </span>
                            </TableCell>
                            <TableCell>{r.year}</TableCell>
                            <TableCell>{gn(r.genre)}</TableCell>
                            <TableCell className="numeric">
                              {fmt(r[f.metric], 2)}
                            </TableCell>
                            <TableCell className="table-scores">
                              <span
                                className={
                                  'score-chip ' +
                                  (r.critic === null ? 'score-missing' : '')
                                }
                              >
                                媒体{' '}
                                {r.critic === null
                                  ? '未收录'
                                  : `${r.critic} / 100`}
                              </span>
                              <span
                                className={
                                  'user-score ' +
                                  (r.user === null ? 'score-missing' : '')
                                }
                              >
                                玩家{' '}
                                {r.user === null
                                  ? '未收录'
                                  : `${r.user} / 10`}
                              </span>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    {!filtered.length && (
                      <p className="table-empty">
                        没有符合搜索或框选条件的记录。
                      </p>
                    )}
                    <div className="pagination">
                      <span>
                        {filtered.length
                          ? Math.min(page * 12 + 1, filtered.length)
                          : 0}
                        —{Math.min((page + 1) * 12, filtered.length)} /{' '}
                        {fmt(filtered.length, 0)} 条
                      </span>
                      <div>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="上一页记录"
                          disabled={page === 0}
                          onClick={() => setPage((v) => v - 1)}
                        >
                          <ChevronLeft />
                        </Button>
                        <span>
                          {page + 1} /{' '}
                          {Math.max(1, Math.ceil(filtered.length / 12))}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="下一页记录"
                          disabled={(page + 1) * 12 >= filtered.length}
                          onClick={() => setPage((v) => v + 1)}
                        >
                          <ChevronRight />
                        </Button>
                      </div>
                    </div>
                  </section>
                </details>
              )}
              <footer className="footer">
                <span>
                  GAME<span>SCOPE</span> / 数据探索与可视化
                </span>
                <p>
                  来源：VGChartz · Metacritic · Natural Earth · 本地媒体素材 /{' '}
                  {context}
                </p>
                <button onClick={() => navigate('quality')}>
                  数据口径与局限 ↗
                </button>
              </footer>
            </>
          )}
        </div>
      </main>
      <AiAssistant
        open={assistantOpen}
        setOpen={setAssistantOpen}
        data={data}
        rows={rows}
        filters={f}
        topic={tab}
        selectedIds={selected}
        options={opts}
        scope={scope}
        applyView={applyAssistantView}
      />
      <Dialog
        open={!!detail}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
      >
        <DialogContent className="game-dialog">
          {detail && (
            <>
              <p className="eyebrow">GAME PROFILE / 平台版本记录</p>
              <DialogTitle className="detail-title">{detail.name}</DialogTitle>
              <DialogDescription>
                {detail.platform} · {detail.year} 年发行 · {gn(detail.genre)} ·{' '}
                {detail.publisher}
              </DialogDescription>
              <div className="detail-total">
                <span>全球累计销量</span>
                <strong>
                  {fmt(detail.global, 2)} <em>百万份</em>
                </strong>
              </div>
              <div className="detail-regions">
                {REGIONS.map((r) => (
                  <div key={r.key}>
                    <span style={{ color: r.color }}>{r.name}</span>
                    <strong>{fmt(detail[r.key], 2)} M</strong>
                  </div>
                ))}
              </div>
              <div className="detail-scores">
                <div>
                  <span>媒体评分</span>
                  <strong>
                    {detail.critic === null ? '未收录' : detail.critic}
                    {detail.critic !== null && <small> / 100</small>}
                  </strong>
                  <p>
                    {detail.criticCount === null
                      ? 'Metacritic 快照未收录'
                      : `${detail.criticCount} 位评分者`}
                  </p>
                </div>
                <div>
                  <span>玩家评分</span>
                  <strong>
                    {detail.user === null ? '未收录' : detail.user}
                    {detail.user !== null && <small> / 10</small>}
                  </strong>
                  <p>
                    {detail.userCount === null
                      ? 'Metacritic 快照未收录'
                      : `${detail.userCount} 位评分者`}
                  </p>
                </div>
              </div>
              <dl className="detail-meta">
                <dt>开发商</dt>
                <dd>{detail.developer || '未收录'}</dd>
                <dt>内容分级</dt>
                <dd>{detail.rating || '未收录'}</dd>
                <dt>评分匹配</dt>
                <dd>
                  {{
                    matched: '严格匹配成功（评分仍可能缺失）',
                    ambiguous: '存在歧义，未补充评分',
                    unmatched: '未找到唯一匹配',
                  }[detail.match] || detail.match}
                </dd>
                <dt>记录来源</dt>
                <dd>
                  vgsales.csv 第 {detail.sourceRow} 行 · {detail.id}
                </dd>
              </dl>
              {detail.flags.map((flag) => (
                <p className="flag-notice" key={flag}>
                  {flag}
                </p>
              ))}
              <p className="detail-note">
                年份为该记录的发行年份。跨平台同名记录独立统计。各地区销量存在舍入误差；缺失评分不代表零分。
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>
      {notice && (
        <output className="toast">
          <Check size={17} />
          {notice}
          <button onClick={() => setNotice('')} aria-label="关闭提示">
            <X size={14} />
          </button>
        </output>
      )}
    </div>
  );
}
