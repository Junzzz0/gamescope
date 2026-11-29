'use client';
import {
  Check,
  CircleStop,
  Eraser,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from '@/components/ui/button';
import {
  consumeDeepSeekSSE,
  executeAssistantTool,
  filterSignature,
  trimMessages,
  type AssistantOptions,
  type StreamToolCall,
  type Topic,
  type ViewProposal,
} from '@/lib/assistant';
import { LABELS, fmt, gn, stats, type Filters, type Row } from '@/lib/analytics';

type Status = {
  configured: boolean;
  standardModel: string;
  deepModel: string;
};
type DisplayMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  tokens?: number;
};
type ApiMessage = {
  role: 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  tool_calls?: StreamToolCall[];
  reasoning_content?: string;
};

const TOPIC_NAMES: Record<Topic, string> = {
  overview: '全球总览',
  years: '发行年代',
  regions: '地区偏好',
  platforms: '平台演变',
  publishers: '发行商结构',
  ratings: '评分探索',
  quality: '数据说明',
};
const QUESTIONS: Record<Topic, string[]> = {
  overview: ['当前样本有哪些最重要的市场特征？', '北美、欧洲和日本的类型偏好有何不同？', '列出当前口径下最畅销的 6 条平台版本记录。'],
  years: ['比较 1990—1999 与 2000—2009 年的类型结构。', '哪个发行阶段的销量中位数更高？', '建议一个适合继续探索的年份区间。'],
  regions: ['日本市场相对四地区基准偏好哪些类型？', '欧洲市场的平台集中度如何？', '北美和日本的代表游戏有什么差异？'],
  platforms: ['当前样本销量最高的平台有哪些？', '平台份额变化能说明哪些趋势与限制？', '建议一个平台和年份组合供我深入观察。'],
  publishers: ['发行商 CR5 和 HHI 反映了什么？', '当前样本头部发行商与长尾差距如何？', '按发行商汇总销量前 10 名。'],
  ratings: ['媒体评分与销量的 Spearman 相关性如何？', '玩家评分覆盖率和分组销量有什么特点？', '为什么相关性不能解释因果？'],
  quality: ['这个项目的统计单位和销量口径是什么？', '评分缺失与匹配覆盖率应如何理解？', '排除销量最高 1% 的开关会改变什么？'],
};

function inlineMarkdown(text: string): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^\s)]+\))/g;
  const nodes: ReactNode[] = [];
  let index = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > index) nodes.push(text.slice(index, start));
    const token = match[0];
    if (token.startsWith('**')) nodes.push(<strong key={start}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith('`')) nodes.push(<code key={start}>{token.slice(1, -1)}</code>);
    else {
      const parsed = /^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(token);
      nodes.push(parsed ? <a key={start} href={parsed[2]} target="_blank" rel="noopener noreferrer">{parsed[1]}</a> : token);
    }
    index = start + token.length;
  }
  if (index < text.length) nodes.push(text.slice(index));
  return nodes;
}

export function SafeMarkdown({ children }: { children: string }) {
  const blocks = children.split(/\n{2,}/);
  return (
    <div className="ai-markdown">
      {blocks.map((block, blockIndex) => {
        const lines = block.split('\n');
        if (lines.every((line) => /^\s*[-*]\s+/.test(line)))
          return <ul key={blockIndex}>{lines.map((line, index) => <li key={index}>{inlineMarkdown(line.replace(/^\s*[-*]\s+/, ''))}</li>)}</ul>;
        if (lines.every((line) => /^\s*\d+[.)]\s+/.test(line)))
          return <ol key={blockIndex}>{lines.map((line, index) => <li key={index}>{inlineMarkdown(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>)}</ol>;
        return <p key={blockIndex}>{lines.map((line, index) => <Fragment key={index}>{index > 0 && <br />}{inlineMarkdown(line.replace(/^#{1,4}\s+/, ''))}</Fragment>)}</p>;
      })}
    </div>
  );
}

function friendlyError(error: unknown) {
  if (error instanceof DOMException && error.name === 'AbortError') return '已停止生成。';
  return error instanceof Error ? error.message : '助手暂时不可用，请重试。';
}

function proposalDetails(proposal: ViewProposal, filters: Filters, topic: Topic) {
  const lines: string[] = [];
  if (proposal.topic !== topic) lines.push(`专题：${TOPIC_NAMES[topic]} → ${TOPIC_NAMES[proposal.topic]}`);
  if (proposal.patch.start !== undefined || proposal.patch.end !== undefined)
    lines.push(`发行年：${filters.start}—${filters.end} → ${proposal.patch.start ?? filters.start}—${proposal.patch.end ?? filters.end}`);
  if (proposal.patch.metric && proposal.patch.metric !== filters.metric)
    lines.push(`销量口径：${LABELS[filters.metric]} → ${LABELS[proposal.patch.metric]}`);
  for (const [key, label] of [['genres', '类型'], ['platforms', '平台'], ['publishers', '发行商']] as const) {
    const value = proposal.patch[key];
    if (value) lines.push(`${label}：${value.length ? value.map((item) => key === 'genres' ? gn(item) : item).join('、') : '全部'}`);
  }
  if (proposal.patch.trim !== undefined && proposal.patch.trim !== filters.trim)
    lines.push(`敏感性：${proposal.patch.trim ? '排除销量最高 1%' : '保留全部记录'}`);
  return lines.length ? lines : [proposal.summary];
}

export default function AiAssistant({
  open,
  setOpen,
  data,
  rows,
  filters,
  topic,
  selectedIds,
  options,
  scope,
  applyView,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  data: Row[];
  rows: Row[];
  filters: Filters;
  topic: Topic;
  selectedIds: string[];
  options: AssistantOptions;
  scope: string;
  applyView: (topic: Topic, patch: Partial<Filters>) => void;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [statusError, setStatusError] = useState('');
  const [mode, setMode] = useState<'standard' | 'deep'>('standard');
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [history, setHistory] = useState<ApiMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [proposal, setProposal] = useState<ViewProposal | null>(null);
  const [lastQuestion, setLastQuestion] = useState('');
  const requestedStatus = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const currentSignature = filterSignature(filters, topic);
  const context = useMemo(() => {
    const selection = new Set(selectedIds);
    const selected = rows.filter((row) => selection.has(row.id));
    const selectedStats = stats(selected, filters.metric);
    return {
      topic,
      topicLabel: TOPIC_NAMES[topic],
      filters,
      scope,
      currentSample: {
        platformVersionRecords: rows.length,
        distinctGameNames: new Set(rows.map((row) => row.name)).size,
        selectedRecords: selected.length,
        selectedSalesMillion: Number(selectedStats.total.toFixed(3)),
      },
    };
  }, [filters, rows, scope, selectedIds, topic]);
  const toolContext = useMemo(() => ({ data, rows, filters, topic, selectedIds, options }), [data, rows, filters, topic, selectedIds, options]);

  async function loadStatus() {
    setStatusError('');
    try {
      const response = await fetch('/api/assistant/status', { cache: 'no-store' });
      if (!response.ok) throw Error('无法读取助手状态。');
      setStatus(await response.json());
    } catch {
      setStatusError('本地代理未连接。请用 npm run dev 或 Windows 一键启动入口运行。');
    }
  }
  useEffect(() => {
    if (!open || requestedStatus.current) return;
    requestedStatus.current = true;
    void loadStatus();
  }, [open]);
  useEffect(() => {
    if (proposal && proposal.baseSignature !== currentSignature) setProposal(null);
  }, [currentSignature, proposal]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, loading]);

  async function ask(question: string) {
    const clean = question.trim();
    if (!clean || loading || !status?.configured) return;
    setInput('');
    setError('');
    setProposal(null);
    setLastQuestion(clean);
    setLoading(true);
    const abort = new AbortController();
    controller.current = abort;
    const userDisplay: DisplayMessage = { id: crypto.randomUUID(), role: 'user', content: clean };
    const assistantId = crypto.randomUUID();
    const assistantDisplay: DisplayMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
    };
    setMessages((old) => [...old, userDisplay, assistantDisplay].slice(-24));
    const chain: ApiMessage[] = trimMessages([...history, { role: 'user', content: clean }], 18, 30000);
    let finalModel = '';
    let finalTokens: number | undefined;
    let pending: ViewProposal | null = null;
    try {
      for (let toolRound = 0; toolRound <= 5; toolRound++) {
        let streamed = '';
        const response = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, toolRound, messages: trimMessages(chain, 20, 30000), context }),
          signal: abort.signal,
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as {
            message?: string;
          };
          throw Error(body.message || `请求失败（${response.status}）`);
        }
        const result = await consumeDeepSeekSSE(response, (text) => {
          streamed += text;
          setMessages((old) => old.map((message) => message.id === assistantId ? { ...message, content: streamed } : message));
        });
        finalModel = result.model || finalModel;
        finalTokens = result.usage?.total_tokens ?? finalTokens;
        if (!result.toolCalls.length) {
          const content = result.content || '当前数据不足以形成可靠回答。';
          chain.push({ role: 'assistant', content });
          setMessages((old) => old.map((message) => message.id === assistantId ? { ...message, content, model: finalModel, tokens: finalTokens } : message));
          break;
        }
        if (toolRound === 5) throw Error('数据工具调用达到 5 轮上限，请缩小问题范围。');
        chain.push({
          role: 'assistant',
          content: result.content || null,
          tool_calls: result.toolCalls,
          ...(result.reasoningContent ? { reasoning_content: result.reasoningContent } : {}),
        });
        for (const call of result.toolCalls) {
          let output: unknown;
          try {
            const args = JSON.parse(call.function.arguments || '{}');
            output = executeAssistantTool(call.function.name, args, toolContext);
            const candidate = (output as { proposal?: ViewProposal }).proposal;
            if (candidate) pending = candidate;
          } catch (toolError) {
            output = { error: friendlyError(toolError) };
          }
          chain.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(output).slice(0, 18000) });
        }
        setMessages((old) => old.map((message) => message.id === assistantId ? { ...message, content: '已读取本地统计，正在组织回答…' } : message));
      }
      setHistory(trimMessages(chain, 20, 30000));
      if (pending) setProposal(pending);
    } catch (caught) {
      const message = friendlyError(caught);
      setError(message);
      setMessages((old) => old.map((item) => item.id === assistantId ? { ...item, content: message } : item));
    } finally {
      controller.current = null;
      setLoading(false);
    }
  }

  function clearConversation() {
    controller.current?.abort();
    setMessages([]);
    setHistory([]);
    setError('');
    setProposal(null);
    setLastQuestion('');
  }

  return (
    <>
      {!open && (
        <button className="ai-launcher" onClick={() => setOpen(true)} aria-label="打开 AI 数据助手">
          <Sparkles size={17} /><span>AI 数据助手</span>
        </button>
      )}
      <aside className={'ai-drawer ' + (open ? 'open' : '')} aria-hidden={!open} aria-label="AI 数据助手">
        <header className="ai-header">
          <div className="ai-title"><span><Sparkles size={18} /></span><div><strong>AI 数据助手</strong><small>基于当前页面的本地统计</small></div></div>
          <button onClick={() => setOpen(false)} aria-label="关闭 AI 数据助手"><X size={18} /></button>
        </header>
        <div className="ai-context">
          <span>{TOPIC_NAMES[topic]}</span><span>{scope}</span><span>{LABELS[filters.metric]}销量</span>
          <p>{fmt(rows.length, 0)} 条平台版本记录{selectedIds.length ? ` · 已框选 ${fmt(selectedIds.length, 0)} 条` : ''}</p>
        </div>
        {!status && !statusError && <div className="ai-state"><span className="ai-spinner" />正在检查本地代理…</div>}
        {statusError && <div className="ai-state error"><b>本地代理未连接</b><p>{statusError}</p><Button variant="outline" onClick={() => void loadStatus()}><RefreshCw />重新连接</Button></div>}
        {status && !status.configured && (
          <div className="ai-state setup">
            <Sparkles /><b>配置 DeepSeek 后即可提问</b>
            <ol><li>复制 <code>.env.example</code> 为 <code>.env</code></li><li>填写 <code>DEEPSEEK_API_KEY</code></li><li>重新运行开发服务器或“启动网站.cmd”</li></ol>
            <p>图表、地图、封面和导出仍可完全离线使用。</p>
            <Button variant="outline" onClick={() => void loadStatus()}><RefreshCw />重新检查</Button>
          </div>
        )}
        {status?.configured && (
          <>
            <fieldset className="ai-mode">
              <legend className="ai-visually-hidden">回答模式</legend>
              <button className={mode === 'standard' ? 'active' : ''} onClick={() => setMode('standard')} disabled={loading}><b>普通</b><small>{status.standardModel}</small></button>
              <button className={mode === 'deep' ? 'active' : ''} onClick={() => setMode('deep')} disabled={loading}><b>深度分析</b><small>{status.deepModel}</small></button>
            </fieldset>
            <div className="ai-conversation" aria-live="polite">
              {!messages.length && <div className="ai-welcome"><Sparkles size={20} /><h3>从当前视图继续探索</h3><p>助手按需读取有限的本地聚合结果；不会上传完整数据集。</p><div className="ai-suggestions">{QUESTIONS[topic].map((question) => <button key={question} onClick={() => void ask(question)}>{question}</button>)}</div></div>}
              {messages.map((message) => <article className={'ai-message ' + message.role} key={message.id}><span>{message.role === 'user' ? '你' : 'AI'}</span><div>{message.content ? <SafeMarkdown>{message.content}</SafeMarkdown> : <span className="ai-thinking"><i />正在分析当前数据…</span>}{message.role === 'assistant' && message.model && <small className="ai-usage">{message.model}{message.tokens ? ` · ${fmt(message.tokens, 0)} tokens` : ''}</small>}</div></article>)}
              {proposal && (
                <section className="ai-proposal">
                  <span className="eyebrow">待确认的页面调整</span><h3>{proposal.summary}</h3>
                  <ul>{proposalDetails(proposal, filters, topic).map((line) => <li key={line}>{line}</li>)}</ul>
                  {proposal.baseSignature === currentSignature ? <div><Button onClick={() => { applyView(proposal.topic, proposal.patch); setProposal(null); }}><Check />应用到页面</Button><Button variant="ghost" onClick={() => setProposal(null)}>取消</Button></div> : <p>页面条件已变化，此建议已失效。</p>}
                </section>
              )}
              <div ref={endRef} />
            </div>
            <form className="ai-composer" onSubmit={(event) => { event.preventDefault(); void ask(input); }}>
              {error && <p>{error}</p>}
              <textarea aria-label="向数据助手提问" placeholder="例如：日本市场更偏好哪些类型？" value={input} onChange={(event) => setInput(event.target.value.slice(0, 2000))} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void ask(input); } }} disabled={loading} />
              <div><span>Enter 发送 · Shift+Enter 换行</span>{loading ? <Button type="button" variant="outline" onClick={() => controller.current?.abort()}><CircleStop />停止</Button> : <Button type="submit" disabled={!input.trim()}><Send />发送</Button>}</div>
            </form>
            <footer className="ai-footer">
              <button onClick={() => void ask(lastQuestion)} disabled={!lastQuestion || loading}><RefreshCw />重试</button>
              <button onClick={clearConversation} disabled={!messages.length}><Eraser />清空</button>
              <span>AI 结果需结合图表核验</span>
            </footer>
          </>
        )}
      </aside>
    </>
  );
}
