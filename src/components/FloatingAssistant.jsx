import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Lightbulb,
  MessageSquareText,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { explainTopic, getGapReport } from '../api';
import { StatusBadge } from './ui';

function formatSource(source) {
  const parts = [source.file || source.filename];
  if (source.chapter) parts.push(source.chapter);
  if (source.section) parts.push(source.section);
  if (source.page) parts.push(`p.${source.page}`);
  return parts.filter(Boolean).join(' · ');
}

export default function FloatingAssistant({ hidden = false }) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const buttonRef = useRef(null);

  // Suggestions come from the active workspace's own gap report.
  useEffect(() => {
    getGapReport()
      .then((res) => setSuggestions(
        (res.data.gap_report || [])
          .filter((item) => item.topic)
          .slice(0, 4)
          .map((item) => ({ label: item.topic, query: `Explain ${item.topic}` })),
      ))
      .catch(() => setSuggestions([]));
  }, []);

  // The full-page assistant is already open here, so avoid showing two chats.
  useEffect(() => {
    if (location.pathname === '/explain') setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (event) => {
      if (
        panelRef.current && !panelRef.current.contains(event.target)
        && buttonRef.current && !buttonRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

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
      }]);
    } catch {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: 'Something went wrong while retrieving your material. Please try again.',
        grounded: false,
        sources: [],
      }]);
    } finally {
      setLoading(false);
    }
  };

  if (hidden || location.pathname === '/explain') return null;

  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && (
        <div
          id="assistant-panel"
          ref={panelRef}
          role="dialog"
          aria-label="AI study assistant"
          className="flex h-[min(72vh,600px)] min-h-[360px] w-[min(92vw,390px)] origin-bottom-right animate-scale-in flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-slate-100 bg-white px-4 py-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-ink">AI study assistant</p>
              <p className="truncate text-[10px] text-slate-400">Answers from your uploaded material</p>
            </div>
            <StatusBadge status="strong" label="Online" />
            <button
              onClick={() => setOpen(false)}
              className="gf-icon-btn !h-8 !w-8"
              aria-label="Close AI study assistant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto bg-slate-50/60 px-3 py-4">
            {messages.length === 0 && (
              <div className="animate-fade-in px-1 pt-3 text-center">
                <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-indigo-100 to-violet-100 text-indigo-600 ring-1 ring-indigo-200">
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <p className="text-sm font-bold text-ink">What would you like to understand?</p>
                <p className="mx-auto mt-1.5 max-w-[260px] text-[11px] leading-relaxed text-muted">
                  Ask anything about your notes — answers come only from your uploaded material.
                </p>
                <div className="mt-4 space-y-1.5 text-left">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion.label}
                      onClick={() => send(suggestion.query)}
                      className="group flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left transition hover:border-indigo-300 hover:shadow-sm"
                    >
                      <Lightbulb className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                      <span className="flex-1 text-[11px] font-semibold text-slate-700">{suggestion.label}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-slate-300 transition group-hover:text-indigo-500" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message, index) => (
              <div
                key={index}
                className={`flex gap-2 animate-fade-up ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {message.role === 'assistant' && (
                  <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-500 text-white">
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                )}
                <div className={`max-w-[88%] rounded-2xl px-3 py-2.5 text-[13px] shadow-sm ${
                  message.role === 'user'
                    ? 'rounded-br-md bg-navy text-white'
                    : 'rounded-bl-md border border-slate-200 bg-white text-slate-700'
                }`}>
                  {message.role === 'user' ? (
                    <p className="leading-relaxed">{message.content}</p>
                  ) : (
                    <>
                      <p className={`mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider ${message.grounded ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {message.grounded ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                        {message.grounded ? 'Supported by your material' : 'Not found in your material'}
                      </p>
                      <div className="prose prose-sm max-w-none prose-p:leading-relaxed prose-strong:text-ink prose-p:text-slate-700">
                        <ReactMarkdown>{message.content}</ReactMarkdown>
                      </div>
                      {!!message.sources?.length && (
                        <div className="mt-3 border-t border-slate-100 pt-2.5">
                          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Citations</p>
                          <div className="space-y-1">
                            {message.sources.map((source, index) => (
                              <div key={index} className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                                <p className="text-[10px] font-semibold text-indigo-700">{formatSource(source)}</p>
                                {source.preview && <p className="mt-0.5 line-clamp-2 text-[10px] italic text-slate-500">“{source.preview}”</p>}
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
              <div className="flex items-center gap-2 animate-fade-in">
                <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-500 text-white">
                  <Sparkles className="h-3.5 w-3.5" />
                </div>
                <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:240ms]" />
                  <span className="ml-1.5 text-[10px] text-muted">Retrieving from your notes…</span>
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={(event) => { event.preventDefault(); send(); }}
            className="shrink-0 border-t border-slate-100 bg-white p-3"
          >
            <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-1.5 focus-within:border-indigo-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-50">
              <textarea
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    send();
                  }
                }}
                rows={1}
                placeholder="Ask about your material…"
                className="max-h-24 flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] outline-none placeholder:text-slate-400"
              />
              <button type="submit" disabled={!query.trim() || loading} className="gf-btn-indigo !h-8 !w-8 !rounded-lg !p-0">
                <Send className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-[10px] text-slate-400">Enter to send · Shift+Enter for a new line</p>
              <Link
                to="/explain"
                onClick={() => setOpen(false)}
                className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-indigo-600 hover:text-indigo-800"
              >
                Full view <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
          </form>
        </div>
      )}

      <button
        ref={buttonRef}
        onClick={() => setOpen((value) => !value)}
        className={`gf-btn-indigo relative !h-14 !w-14 !rounded-full !p-0 text-white shadow-[0_12px_28px_-8px_rgba(79,70,229,0.85)] transition-transform hover:scale-105 ${open ? 'rotate-90' : ''}`}
        aria-label={open ? 'Close AI study assistant' : 'Open AI study assistant'}
        aria-expanded={open}
        aria-controls="assistant-panel"
      >
        {open ? <X className="h-6 w-6" /> : <Sparkles className="h-6 w-6" />}
        {!open && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-white" />}
      </button>
    </div>
  );
}
