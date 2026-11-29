import { useState, useRef, useEffect } from 'react';
import { explainTopic } from '../api';
import ReactMarkdown from 'react-markdown';
import { MessageCircle, Send, Loader2, BookOpen, FileText, Sparkles } from 'lucide-react';

const SUGGESTIONS = ['Explain photosynthesis', "What are Newton's laws?", 'Summarize the key topics'];

export default function ExplainPage() {
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!query.trim() || loading) return;

    const userMsg = query.trim();
    setMessages((prev) => [...prev, { role: 'user', content: userMsg }]);
    setQuery('');
    setLoading(true);

    try {
      const res = await explainTopic(userMsg);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.data.answer, sources: res.data.sources },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err.response?.data?.answer || 'Sorry, something went wrong.',
          sources: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] min-h-[500px]">
      <div className="mb-4 animate-slide-up">
        <h1 className="page-title">Explain This Topic</h1>
        <p className="page-subtitle">
          Ask questions about your study material. The AI answers <strong>only</strong> from your
          uploaded content, with citations.
        </p>
      </div>

      {/* Chat Area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-4 mb-4 pr-2">
        {messages.length === 0 && (
          <div className="text-center py-16 text-slate-400 animate-fade-in">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-indigo-100 to-violet-100 flex items-center justify-center">
              <MessageCircle className="w-8 h-8 text-indigo-500" />
            </div>
            <p className="text-lg font-semibold text-slate-600">Ask anything about your study material</p>
            <p className="text-sm mt-1 mb-5">Answers are grounded only in what you've uploaded.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => setQuery(s)}
                  className="text-sm text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3.5 py-1.5 rounded-full font-medium transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex gap-2.5 animate-slide-up ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'assistant' && (
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
            )}
            <div
              className={`max-w-[80%] rounded-2xl p-4 ${
                msg.role === 'user'
                  ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white rounded-br-md'
                  : 'bg-white border border-slate-200 shadow-sm rounded-bl-md'
              }`}
            >
              {msg.role === 'assistant' ? (
                <div className="prose prose-sm max-w-none text-slate-800">
                  <ReactMarkdown>{msg.content}</ReactMarkdown>
                </div>
              ) : (
                <p>{msg.content}</p>
              )}

              {/* Sources */}
              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-200">
                  <p className="text-xs font-semibold text-slate-500 mb-2 flex items-center gap-1">
                    <BookOpen className="w-3 h-3" />
                    Sources (from your material)
                  </p>
                  <div className="space-y-1.5">
                    {msg.sources.map((src, j) => (
                      <div
                        key={j}
                        className="text-xs bg-slate-50 rounded-lg p-2 ring-1 ring-slate-100"
                      >
                        <div className="flex items-center gap-1 font-medium text-slate-700">
                          <FileText className="w-3 h-3" />
                          {src.filename} · Page {src.page} · {src.section}
                        </div>
                        <p className="text-slate-500 mt-1">{src.preview}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex gap-2.5 justify-start animate-fade-in">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-md p-4 shadow-sm flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span className="text-sm text-slate-500">Searching your materials...</span>
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSend} className="flex gap-3">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask about a topic from your uploaded material..."
          className="input-field flex-1"
          disabled={loading}
        />
        <button type="submit" className="btn-primary" disabled={loading || !query.trim()}>
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </div>
  );
}