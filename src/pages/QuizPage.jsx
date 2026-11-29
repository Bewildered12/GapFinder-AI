import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  FileText,
  Flag,
  HelpCircle,
  Loader2,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Target,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { generateQuiz, getQuiz, getQuizHistory, submitQuiz } from '../api';
import {
  Card,
  LoadingBlock,
  Modal,
  PageHeader,
  ProgressBar,
  ScoreRing,
  SectionHeader,
  StatusBadge,
  Toast,
  formatTime,
} from '../components/ui';

const TYPE_LABELS = { mcq: 'Multiple choice', numerical: 'Numerical answer', descriptive: 'Descriptive answer' };
const DIFFICULTY_STYLE = {
  Easy: 'bg-emerald-50 text-emerald-700',
  Medium: 'bg-amber-50 text-amber-700',
  Hard: 'bg-red-50 text-red-700',
};

export default function QuizPage() {
  const [view, setView] = useState('start');
  const [history, setHistory] = useState([]);
  const [quiz, setQuiz] = useState(null);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState({});
  const [marked, setMarked] = useState({});
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [count, setCount] = useState(8);
  const [startedAt, setStartedAt] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    getQuizHistory()
      .then((res) => setHistory(res.data.attempts || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (view !== 'taking' || !startedAt) return undefined;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [view, startedAt]);

  const start = async () => {
    setLoading(true);
    try {
      const res = await generateQuiz(count);
      setQuiz(res.data.attempt);
      setAnswers({});
      setMarked({});
      setCurrent(0);
      setResults(null);
      setStartedAt(Date.now());
      setElapsed(0);
      setView('taking');
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || 'Could not generate the diagnostic quiz.' });
    } finally {
      setLoading(false);
    }
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      const res = await submitQuiz(quiz.id, answers);
      setResults(res.data);
      setConfirmOpen(false);
      setView('results');
      getQuizHistory().then((r) => setHistory(r.data.attempts || [])).catch(() => {});
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || 'Could not submit your answers.' });
    } finally {
      setSubmitting(false);
    }
  };

  const openPast = async (attemptId) => {
    setLoading(true);
    try {
      const res = await getQuiz(attemptId);
      const attempt = res.data.attempt;
      if (!attempt?.questions?.length) {
        setToast({ tone: 'info', message: 'Detailed answers are only available for the newest diagnostic in this demo.' });
        return;
      }
      setQuiz(attempt);
      setResults({
        score: attempt.score_percent,
        correct: attempt.correct_answers,
        total: attempt.total_questions,
        results: attempt.questions.map((q) => ({
          question_id: q.id,
          topic: q.topic,
          question_text: q.text,
          options: q.options,
          correct_answer: q.type === 'mcq' ? String(q.correctIndex) : q.type === 'numerical' ? String(q.correctText) : 'Model answer',
          student_answer: q.student_answer,
          is_correct: q.is_correct,
          explanation: q.explanation,
          citation: q.citation,
        })),
      });
      setView('results');
    } catch {
      setToast({ tone: 'error', message: 'Could not open that attempt.' });
    } finally {
      setLoading(false);
    }
  };

  const questions = quiz?.questions || [];
  const question = questions[current];
  const answeredCount = Object.values(answers).filter((value) => String(value).trim()).length;
  const markedCount = Object.values(marked).filter(Boolean).length;
  const timeText = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;

  // ---------- START ----------
  if (view === 'start') {
    return (
      <div>
        <PageHeader
          kicker="Diagnostic assessment"
          title="Check Your Level"
          subtitle="Answer questions generated from your uploaded material. Every question is traced back to a source, and your results become your gap report."
        />

        <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
          <Card className="relative overflow-hidden p-6 sm:p-7">
            <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full bg-indigo-50" />
            <div className="relative">
              <div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-navy text-white shadow-lg"><Target className="h-5 w-5" /></div>
              <h2 className="text-xl font-bold tracking-tight text-ink">Ready to find your gaps?</h2>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">
                This is not a graded exam. It is a precise diagnosis of what you know and what you don't — so your revision time goes where it matters most.
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                {[
                  { icon: FileText, label: 'Grounded questions', value: 'From your 5 sources' },
                  { icon: Clock3, label: 'Time needed', value: '≈ 12 minutes' },
                  { icon: Sparkles, label: 'After submitting', value: 'Instant gap report' },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-slate-200 bg-white/70 p-3.5">
                    <item.icon className="mb-2 h-4 w-4 text-indigo-600" />
                    <p className="text-[11px] font-semibold text-ink">{item.label}</p>
                    <p className="mt-0.5 text-[10px] text-muted">{item.value}</p>
                  </div>
                ))}
              </div>
              <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-end">
                <div className="sm:w-44">
                  <label className="gf-label" htmlFor="question-count">Questions</label>
                  <select id="question-count" value={count} onChange={(event) => setCount(Number(event.target.value))} className="gf-input">
                    {[5, 8].map((value) => <option key={value} value={value}>{value} questions</option>)}
                  </select>
                </div>
                <button onClick={start} disabled={loading} className="gf-btn-indigo !py-3 sm:min-w-[190px]">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
                  {loading ? 'Generating…' : 'Begin diagnostic'}
                </button>
              </div>
            </div>
          </Card>

          <div className="space-y-5">
            <Card className="p-5">
              <SectionHeader title="What to expect" description="A focused, distraction-free experience" />
              <div className="space-y-3">
                {[
                  'Multiple choice, numerical and descriptive questions',
                  'Topic, difficulty and source citation shown with each question',
                  'Mark questions to revisit before submitting',
                  'Detailed explanation after every answer',
                ].map((item) => (
                  <div key={item} className="flex items-start gap-2.5 text-xs text-slate-600">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> {item}
                  </div>
                ))}
              </div>
            </Card>
            <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5">
              <p className="flex items-center gap-1.5 text-xs font-bold text-indigo-900"><Sparkles className="h-4 w-4" /> Grounded by design</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-indigo-800/80">
                Questions are retrieved from your notes and papers. If the answer isn't in your material, the assistant won't invent it.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-7">
          <SectionHeader title="Previous attempts" description="Revisit your diagnostic history" />
          {loading ? <LoadingBlock rows={1} /> : history.length === 0 ? (
            <div className="gf-empty"><p className="text-sm font-semibold text-ink">No attempts yet</p><p className="mt-1 text-xs text-muted">Your first diagnostic will appear here.</p></div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {history.slice(0, 6).map((attempt) => (
                <button key={attempt.id} onClick={() => openPast(attempt.id)} className="gf-card p-4 text-left transition hover:border-indigo-300 hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-ink">{attempt.label || `Diagnostic ${attempt.id}`}</p>
                      <p className="mt-1 text-[11px] text-muted">{formatTime(attempt.date || attempt.completed_at)}</p>
                    </div>
                    <span className={`gf-mono text-lg font-bold ${attempt.score >= 60 ? 'text-emerald-600' : attempt.score >= 40 ? 'text-amber-600' : 'text-red-600'}`}>{attempt.score}%</span>
                  </div>
                  <div className="mt-3"><ProgressBar value={attempt.score} color={attempt.score >= 60 ? 'strong' : attempt.score >= 40 ? 'medium' : 'weak'} className="!h-1.5" /></div>
                  <p className="mt-2.5 text-[10px] text-slate-400">{attempt.correct}/{attempt.total} correct · click to review</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------- TAKING ----------
  if (view === 'taking' && question) {
    const progress = ((current + 1) / questions.length) * 100;
    const answer = answers[question.id] ?? '';
    const isMarked = !!marked[question.id];

    return (
      <div className="-mt-2">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <button onClick={() => setConfirmOpen(true)} className="gf-btn-ghost !px-2 text-xs"><ArrowLeft className="h-4 w-4" /> Exit test</button>
          <div className="flex items-center gap-2 text-xs">
            <span className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-ink ring-1 ring-slate-200"><Clock3 className="h-3.5 w-3.5 text-indigo-500" /> {timeText}</span>
            <span className="rounded-lg bg-white px-3 py-1.5 font-semibold text-ink ring-1 ring-slate-200">{answeredCount}/{questions.length} answered</span>
          </div>
        </div>

        <div className="mb-5">
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-muted">
            <span>Question {current + 1} of {questions.length}</span>
            <span>{Math.round(progress)}% complete</span>
          </div>
          <ProgressBar value={progress} className="!h-1.5" />
        </div>

        <div className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
          <Card className="p-6 sm:p-7">
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <StatusBadge status="medium" label={question.topic} />
              <span className={`gf-badge ${DIFFICULTY_STYLE[question.difficulty] || DIFFICULTY_STYLE.Medium}`}>{question.difficulty} difficulty</span>
              <span className="gf-badge-neutral">{TYPE_LABELS[question.type] || question.type}</span>
            </div>

            <div className="mb-5 flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Source citation</p>
                <p className="mt-0.5 text-xs font-medium text-slate-700">{question.citation}</p>
              </div>
            </div>

            <h2 className="text-balance text-lg font-semibold leading-relaxed tracking-[-0.02em] text-ink sm:text-xl">{question.text}</h2>

            <div className="mt-6">
              {question.type === 'mcq' ? (
                <div className="space-y-2.5">
                  {(question.options || []).map((option, index) => {
                    const selected = String(answer) === String(index);
                    return (
                      <button
                        key={option}
                        onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: index }))}
                        className={`flex w-full items-center gap-3 rounded-xl border p-3.5 text-left transition ${selected ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-100' : 'border-slate-200 hover:border-indigo-300 hover:bg-slate-50'}`}
                      >
                        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{String.fromCharCode(65 + index)}</span>
                        <span className="text-sm text-slate-700">{option}</span>
                        {selected && <Check className="ml-auto h-4 w-4 text-indigo-600" />}
                      </button>
                    );
                  })}
                </div>
              ) : question.type === 'numerical' ? (
                <div className="max-w-xs">
                  <label className="gf-label" htmlFor="numeric-answer">Your answer</label>
                  <div className="flex items-center gap-2">
                    <input
                      id="numeric-answer"
                      type="text"
                      inputMode="decimal"
                      value={answer}
                      onChange={(event) => setAnswers((prev) => ({ ...prev, [question.id]: event.target.value }))}
                      placeholder="Enter a number"
                      className="gf-input !py-3 text-base"
                    />
                    {question.unit && <span className="rounded-lg bg-slate-100 px-3 py-2.5 text-sm font-semibold text-slate-600">{question.unit}</span>}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="gf-label" htmlFor="descriptive-answer">Your response</label>
                  <textarea
                    id="descriptive-answer"
                    rows={6}
                    value={answer}
                    onChange={(event) => setAnswers((prev) => ({ ...prev, [question.id]: event.target.value }))}
                    placeholder="Write your answer in 2–3 sentences…"
                    className="gf-input resize-none !py-3 leading-relaxed"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-400">{String(answer).length} characters · focus on the key concept</p>
                </div>
              )}
            </div>

            {question.hint && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <button onClick={() => setShowHint(!showHint)} className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800">
                  <Eye className="h-3.5 w-3.5" /> {showHint ? 'Hide hint' : 'Show a hint'}
                </button>
                {showHint && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{question.hint}</p>}
              </div>
            )}

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <button onClick={() => { setCurrent((c) => Math.max(0, c - 1)); setShowHint(false); }} disabled={current === 0} className="gf-btn-secondary !py-2 text-xs">
                <ChevronLeft className="h-4 w-4" /> Previous
              </button>
              <div className="flex gap-2">
                <button onClick={() => setMarked((prev) => ({ ...prev, [question.id]: !prev[question.id] }))} className={`gf-btn !py-2 text-xs ${isMarked ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300' : 'text-slate-600 hover:bg-slate-100'}`}>
                  <Flag className={`h-4 w-4 ${isMarked ? 'fill-current' : ''}`} /> {isMarked ? 'Marked' : 'Mark for review'}
                </button>
                {current < questions.length - 1 ? (
                  <button onClick={() => { setCurrent((c) => c + 1); setShowHint(false); }} className="gf-btn-primary !py-2 text-xs">Next <ChevronRight className="h-4 w-4" /></button>
                ) : (
                  <button onClick={() => setConfirmOpen(true)} className="gf-btn-indigo !py-2 text-xs">Review & submit <Send className="h-3.5 w-3.5" /></button>
                )}
              </div>
            </div>
          </Card>

          <div className="space-y-5">
            <Card className="p-5">
              <SectionHeader title="Question navigator" description={`${answeredCount} answered · ${markedCount} marked`} />
              <div className="grid grid-cols-6 gap-2">
                {questions.map((q, index) => {
                  const isAnswered = !!String(answers[q.id] ?? '').trim();
                  const isCurrent = index === current;
                  const isMark = !!marked[q.id];
                  return (
                    <button
                      key={q.id}
                      onClick={() => { setCurrent(index); setShowHint(false); }}
                      className={`relative grid h-9 place-items-center rounded-lg text-xs font-bold transition ${isCurrent ? 'bg-navy text-white ring-2 ring-indigo-200' : isMark ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300' : isAnswered ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                    >
                      {index + 1}
                      {isMark && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500" />}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-3 text-[10px] text-muted">
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-emerald-200" /> Answered</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-amber-200" /> Marked</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-slate-200" /> Pending</span>
              </div>
              <button onClick={() => setConfirmOpen(true)} className="gf-btn-primary mt-4 w-full !py-2.5 text-xs"><Send className="h-3.5 w-3.5" /> Submit assessment</button>
            </Card>

            <Card className="p-5">
              <SectionHeader title="Current topic" description="What this question assesses" />
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
                <p className="text-xs font-bold text-ink">{question.topic}</p>
                <p className="mt-1 text-[11px] text-muted">{question.subtopic}</p>
                <div className="mt-3"><Link to="/gap-report" className="flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800">See this topic in the gap report <ArrowRight className="h-3 w-3" /></Link></div>
              </div>
            </Card>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-[11px] leading-relaxed text-muted">
              <p className="mb-1 flex items-center gap-1.5 font-semibold text-ink"><HelpCircle className="h-3.5 w-3.5 text-indigo-500" /> Exam mode</p>
              You can move between questions freely. Your answers are only evaluated after submission.
            </div>
          </div>
        </div>

        <Modal
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          title={answeredCount < questions.length ? 'Submit with unanswered questions?' : 'Submit your assessment?'}
          description={`${answeredCount} of ${questions.length} questions answered${markedCount ? ` · ${markedCount} marked for review` : ''}. You can go back before submitting.`}
          footer={<><button className="gf-btn-secondary" onClick={() => setConfirmOpen(false)}><X className="h-4 w-4" /> Keep working</button><button className="gf-btn-indigo" onClick={submit} disabled={submitting}>{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {submitting ? 'Evaluating…' : 'Submit now'}</button></>}
        >
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            After submission you'll see a detailed explanation for every answer and your updated knowledge gaps.
          </div>
        </Modal>
      </div>
    );
  }

  // ---------- RESULTS ----------
  if (view === 'results' && results) {
    const score = Math.round(results.score || 0);
    const tone = score >= 60 ? 'strong' : score >= 40 ? 'medium' : 'weak';
    return (
      <div>
        <PageHeader
          kicker="Assessment complete"
          title="Diagnostic results"
          subtitle="Every answer is explained below, with a citation back to your study material."
          actions={<Link to="/gap-report" className="gf-btn-indigo"><Target className="h-4 w-4" /> View gap report</Link>}
        />

        <Card className="mb-6 overflow-hidden p-0">
          <div className="flex flex-col items-center gap-6 bg-gradient-to-br from-navy to-[#25346a] p-6 text-white sm:flex-row sm:justify-between sm:p-8">
            <div className="flex items-center gap-5">
              <ScoreRing value={score} size={132} stroke={10} color={tone === 'strong' ? '#34D399' : tone === 'medium' ? '#FBBF24' : '#F87171'} label="Knowledge score" />
              <div>
                <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-300"><Trophy className="h-4 w-4" /> Assessment complete</p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight">{score >= 60 ? 'Solid progress!' : score >= 40 ? 'Getting there.' : 'Clear gaps found.'}</h2>
                <p className="mt-1 max-w-md text-sm text-indigo-100/80">
                  {results.correct} correct out of {results.total}. Your answers have been mapped to topics for the gap report.
                </p>
              </div>
            </div>
            <div className="grid w-full grid-cols-3 gap-3 sm:w-auto">
              {[
                { label: 'Correct', value: results.correct, color: 'text-emerald-300' },
                { label: 'Incorrect', value: results.total - results.correct, color: 'text-red-300' },
                { label: 'Accuracy', value: `${score}%`, color: 'text-indigo-200' },
              ].map((item) => (
                <div key={item.label} className="min-w-[90px] rounded-xl border border-white/15 bg-white/10 p-3 text-center backdrop-blur">
                  <p className={`gf-mono text-xl font-bold ${item.color}`}>{item.value}</p>
                  <p className="mt-0.5 text-[10px] text-indigo-200">{item.label}</p>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <SectionHeader title="Answer evaluation" description="Detailed feedback for every question" className="!mb-0" />
          <div className="flex gap-2">
            <button onClick={() => { setView('start'); setQuiz(null); setResults(null); getQuizHistory().then((r) => setHistory(r.data.attempts || [])); }} className="gf-btn-secondary !py-2 text-xs"><RotateCcw className="h-3.5 w-3.5" /> New diagnostic</button>
            <Link to="/revision-plan" className="gf-btn-primary !py-2 text-xs">Build revision plan <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
        </div>

        <div className="space-y-3">
          {(results.results || []).map((item, index) => {
            const correct = !!item.is_correct;
            return (
              <Card key={item.question_id || index} className={`overflow-hidden p-0 ${correct ? 'border-emerald-200/70' : 'border-red-200/70'}`}>
                <div className={`flex flex-wrap items-center gap-2 border-b px-5 py-3 ${correct ? 'border-emerald-100 bg-emerald-50/60' : 'border-red-100 bg-red-50/60'}`}>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Q{index + 1}</span>
                  <span className={`gf-badge ${correct ? 'gf-badge-strong' : 'gf-badge-weak'}`}>{correct ? <><CheckCircle2 className="h-3 w-3" /> Correct</> : <><XCircle className="h-3 w-3" /> Incorrect</>}</span>
                  <span className="gf-badge-neutral">{item.topic || 'Topic'}</span>
                  <span className="ml-auto text-[11px] font-semibold text-slate-500">{item.citation}</span>
                </div>
                <div className="p-5">
                  <p className="text-sm font-semibold leading-relaxed text-ink">{item.question_text}</p>
                  {item.options?.length > 0 && (
                    <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                      {item.options.map((option, optionIndex) => {
                        const isCorrect = String(item.correct_answer) === String(optionIndex);
                        const chosen = String(item.student_answer) === String(optionIndex);
                        return (
                          <div key={option} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${isCorrect ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200' : chosen ? 'bg-red-50 text-red-700 line-through ring-1 ring-red-200' : 'bg-slate-50 text-slate-500'}`}>
                            <span className="font-bold">{String.fromCharCode(65 + optionIndex)}.</span> {option}
                            {isCorrect && <Check className="ml-auto h-3.5 w-3.5" />}
                            {chosen && !isCorrect && <X className="ml-auto h-3.5 w-3.5" />}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {!item.options?.length && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg bg-slate-50 p-3 text-xs"><span className="font-semibold text-slate-500">Your answer: </span><span className="text-ink">{item.student_answer || 'Not answered'}</span></div>
                      <div className="rounded-lg bg-emerald-50 p-3 text-xs ring-1 ring-emerald-100"><span className="font-semibold text-emerald-700">Expected: </span><span className="text-emerald-900">{item.correct_answer}</span></div>
                    </div>
                  )}
                  <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700"><Sparkles className="h-3.5 w-3.5" /> Why</p>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-700">{item.explanation}</p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  return <div><PageHeader title="Check Your Level" /><LoadingBlock rows={2} /></div>;
}
