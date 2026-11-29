import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  Lightbulb,
  MessageSquareText,
  Send,
  Sparkles,
} from 'lucide-react';
import { explainTopic, getGapReport, getMaterials } from '../api';
import {
  Card,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from '../components/ui';

export default function ExplainPage() {
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [materials, setMaterials] = useState([]);
  const [report, setReport] = useState([]);
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading]);

  useEffect(() => {
    Promise.all([
      getMaterials().catch(() => ({ data: { materials: [] } })),
      getGapReport().catch(() => ({ data: { gap_report: [] } })),
    ]).then(([materialsRes, reportRes]) => {
      setMaterials(materialsRes.data.materials || []);
      setReport(reportRes.data.gap_report || []);
    });
  }, []);

  const topicsBySubject = useMemo(() => report.reduce((groups, item) => {
    if (!item.topic) return groups;
    const groupName = item.subject || 'Your topics';
    groups[groupName] = groups[groupName] || [];
    if (!groups[groupName].includes(item.topic)) groups[groupName].push(item.topic);
    return groups;
  }, {}), [report]);
  const subjectNames = Object.keys(topicsBySubject);
  const suggestions = report
    .filter((item) => item.topic)
    .slice(0, 4)
    .map((item) => ({ label: item.topic, query: `Explain ${item.topic}` }));

  useEffect(() => {
    if (subject || !subjectNames.length) return;
    const first = subjectNames[0];
    setSubject(first);
    setTopic(topicsBySubject[first][0]);
  }, [subject, subjectNames, topicsBySubject]);

  const send = async (text = query) => {
    const value = text.trim();
    if (!value || loading) return;
    setMessages((prev) => [...prev, { role: 'user', content: value }]);
    setQuery('');
    setLoading(true);
    try {
      const res = await explainTopic(value);
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: res.data.answer,
        grounded: res.data.grounded ?? !!res.data.sources?.length,
        sources: res.data.sources || [],
        related: res.data.related || [],
      }]);
    } catch {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: 'Something went wrong while retrieving your material. Please try again.',
        grounded: false,
        sources: [],
        related: [],
      }]);
    } finally {
      setLoading(false);
    }
  };

  const related = messages.filter((m) => m.role === 'assistant' && m.related?.length).at(-1)?.related || topicsBySubject[subject] || [];

  return (
    <div>
      <PageHeader
        kicker="AI study assistant"
        title="Explain this topic"
        subtitle="Ask anything about your syllabus, notes or past papers. Answers use only your uploaded material — with source citations."
        actions={<span className="gf-badge-strong !px-3 !py-1.5"><CheckCircle2 className="h-3.5 w-3.5" /> Source-grounded</span>}
      />

      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card className="flex h-[min(72vh,760px)] min-h-[540px] flex-col overflow-hidden p-0">
          <div className="flex items-center gap-3 border-b border-slate-100 bg-white px-5 py-3.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 text-white"><Sparkles className="h-4 w-4" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-ink">GapFinder AI · Study assistant</p>
              <p className="text-[10px] text-slate-400">Grounded in {materials.length} documents · inline citations</p>
            </div>
            <StatusBadge status="strong" label="Online" />
          </div>

          <div ref={scrollRef} className="flex-1 space-y-5 overflow-y-auto bg-slate-50/40 px-4 py-5 sm:px-6">
            {messages.length === 0 && (
              <div className="mx-auto max-w-lg py-10 text-center animate-fade-in">
                <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-indigo-100 to-violet-100 text-indigo-600 ring-1 ring-indigo-200"><MessageSquareText className="h-6 w-6" /></div>
                <h2 className="text-lg font-bold tracking-tight text-ink">What would you like to understand?</h2>
                <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted">
                  Choose a topic or ask a question. The assistant retrieves the relevant passages from your material and cites them.
                </p>
                <div className="mt-6 grid gap-2 text-left sm:grid-cols-2">
                  {suggestions.map((suggestion) => (
                    <button key={suggestion.label} onClick={() => send(suggestion.query)} className="group flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-indigo-300 hover:shadow-sm">
                      <Lightbulb className="h-4 w-4 shrink-0 text-indigo-500" />
                      <span className="flex-1 text-[11px] font-semibold text-slate-700">{suggestion.label}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-300 transition group-hover:text-indigo-500" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message, index) => (
              <div key={index} className={`flex gap-3 animate-fade-up ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {message.role === 'assistant' && (
                  <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 text-white"><Sparkles className="h-3.5 w-3.5" /></div>
                )}
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm sm:max-w-[78%] ${message.role === 'user' ? 'rounded-br-md bg-navy text-white' : 'rounded-bl-md border border-slate-200 bg-white text-slate-700'}`}>
                  {message.role === 'user' ? (
                    <p className="text-[13px] leading-relaxed">{message.content}</p>
                  ) : (
                    <>
                      {message.grounded ? (
                        <p className="mb-2.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /> Supported by your material</p>
                      ) : (
                        <p className="mb-2.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-600"><AlertTriangle className="h-3.5 w-3.5" /> Not found in your material</p>
                      )}
                      <div className="prose prose-sm max-w-none prose-p:leading-relaxed prose-strong:text-ink prose-p:text-slate-700">
                        <ReactMarkdown>{message.content}</ReactMarkdown>
                      </div>
                      {!!message.sources?.length && (
                        <div className="mt-4 border-t border-slate-100 pt-3">
                          <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500"><BookOpen className="h-3 w-3" /> Citations</p>
                          <div className="space-y-1.5">
                            {message.sources.map((source, index) => (
                              <div key={index} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                                <p className="text-[11px] font-semibold text-indigo-700">
                                  {source.file} · {source.chapter}, {source.section}, p.{source.page}
                                </p>
                                <p className="mt-0.5 line-clamp-2 text-[10px] italic text-slate-500">“{source.preview}”</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-3 animate-fade-in">
                <div className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 text-white"><Sparkles className="h-3.5 w-3.5" /></div>
                <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 shadow-sm">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:240ms]" />
                  <span className="ml-2 text-[11px] text-muted">Retrieving from your notes…</span>
                </div>
              </div>
            )}
          </div>

          <form onSubmit={(event) => { event.preventDefault(); send(); }} className="border-t border-slate-100 bg-white p-4">
            <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-1.5 focus-within:border-indigo-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-50">
              <textarea
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); } }}
                rows={1}
                placeholder="Ask about a topic from your material…"
                className="max-h-32 flex-1 resize-none bg-transparent px-3 py-2 text-sm outline-none placeholder:text-slate-400"
              />
              <button type="submit" disabled={!query.trim() || loading} className="gf-btn-indigo !h-9 !w-9 !rounded-lg !p-0">
                <Send className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-center text-[10px] text-slate-400">Answers are limited to your uploaded sources. Press Enter to send, Shift+Enter for a new line.</p>
          </form>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <SectionHeader title="Choose a topic" description="Start from your syllabus" />
            <div className="space-y-3">
              <div>
                <label className="gf-label" htmlFor="subject">Subject</label>
                <select
                  id="subject"
                  value={subject}
                  disabled={!subjectNames.length}
                  onChange={(event) => {
                    const nextSubject = event.target.value;
                    setSubject(nextSubject);
                    setTopic(topicsBySubject[nextSubject]?.[0] || '');
                  }}
                  className="gf-input"
                >
                  {subjectNames.length
                    ? subjectNames.map((name) => <option key={name} value={name}>{name}</option>)
                    : <option value="">Upload a syllabus first</option>}
                </select>
              </div>
              <div>
                <label className="gf-label" htmlFor="topic">Topic</label>
                <select id="topic" value={topic} onChange={(event) => setTopic(event.target.value)} className="gf-input">
                  {(topicsBySubject[subject] || []).map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>
              <button onClick={() => send(`Explain ${topic}`)} disabled={!topic} className="gf-btn-indigo w-full !py-2.5 text-xs disabled:opacity-50"><Sparkles className="h-3.5 w-3.5" /> {topic ? `Explain “${topic}”` : 'Choose a topic'}</button>
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader title="Related topics" description="Continue exploring" />
            <div className="flex flex-wrap gap-2">
              {related.map((item) => (
                <button key={item} onClick={() => send(`Explain ${item}`)} className="gf-badge-indigo !px-3 !py-1.5 hover:bg-indigo-100">{item}</button>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader title="Available sources" description="Only these documents are used" />
            <div className="space-y-2">
              {materials.length ? materials.slice(0, 5).map((item) => (
                <div key={item.id} className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5">
                  <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold text-ink">{item.filename}</p>
                    <p className="text-[10px] text-slate-400">{item.typeLabel || item.materialType} · {item.chunkCount} chunks</p>
                  </div>
                </div>
              )) : (
                <p className="text-xs leading-relaxed text-muted">No sources uploaded yet. Add material to get grounded answers.</p>
              )}
            </div>
            <Link to="/upload" className="mt-3 flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800">Manage sources <ArrowRight className="h-3 w-3" /></Link>
          </Card>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="text-xs font-bold text-amber-900">No invented answers</p>
                <p className="mt-1 text-[11px] leading-relaxed text-amber-800/80">
                  If your material doesn't contain the answer, the assistant says so explicitly. That's how you know you can trust every explanation.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
