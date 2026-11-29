import { useState, useEffect } from 'react';
import { generateQuiz, submitQuiz, getQuizHistory, getQuiz } from '../api';
import {
  HelpCircle,
  Loader2,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Trophy,
  RotateCcw,
  FileText,
  Clock,
} from 'lucide-react';

export default function QuizPage() {
  const [view, setView] = useState('start'); // start, taking, results, history
  const [quiz, setQuiz] = useState(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState({});
  const [results, setResults] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [numQuestions, setNumQuestions] = useState(10);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getQuizHistory()
      .then((res) => setHistory(res.data.attempts))
      .catch(() => {});
  }, []);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const res = await generateQuiz(numQuestions);
      setQuiz(res.data.attempt);
      setCurrentQ(0);
      setAnswers({});
      setResults(null);
      setView('taking');
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to generate quiz');
    } finally {
      setLoading(false);
    }
  };

  const selectAnswer = (questionId, answer) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await submitQuiz(quiz.id, answers);
      setResults(res.data);
      setView('results');
      getQuizHistory().then((r) => setHistory(r.data.attempts)).catch(() => {});
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to submit quiz');
    } finally {
      setSubmitting(false);
    }
  };

  const viewPastQuiz = async (attemptId) => {
    setLoading(true);
    try {
      const res = await getQuiz(attemptId);
      setQuiz(res.data.attempt);
      setResults({
        score: res.data.attempt.score_percent,
        correct: res.data.attempt.correct_answers,
        total: res.data.attempt.total_questions,
        results: res.data.attempt.questions.map((q) => ({
          question_id: q.id,
          is_correct: q.is_correct,
          correct_answer: q.correct_answer,
          student_answer: q.student_answer,
          explanation: q.explanation,
          citation: q.citation,
        })),
        attempt: res.data.attempt,
      });
      setView('results');
    } catch (err) {
      alert('Failed to load quiz');
    } finally {
      setLoading(false);
    }
  };

  // ---- START VIEW ----
  if (view === 'start') {
    return (
      <div>
        <div className="mb-6 animate-slide-up">
          <h1 className="page-title">Diagnostic Quiz</h1>
          <p className="page-subtitle">
            Take a quiz generated from your uploaded materials. Each question comes with a citation to
            the source section.
          </p>
        </div>

        <div className="card mb-6">
          <h3 className="section-title mb-3">Generate New Quiz</h3>
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Number of Questions</label>
              <select
                value={numQuestions}
                onChange={(e) => setNumQuestions(parseInt(e.target.value))}
                className="input-field w-full sm:w-32"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={20}>20</option>
              </select>
            </div>
            <button onClick={handleGenerate} className="btn-primary" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <HelpCircle className="w-4 h-4" />
                  Generate Quiz
                </>
              )}
            </button>
          </div>
        </div>

        {history.length > 0 && (
          <>
            <h3 className="section-title mb-3">Past Quizzes</h3>
            <div className="space-y-2">
              {history.map((att) => {
                const pct = att.score_percent || 0;
                const tone =
                  pct >= 70 ? 'emerald' : pct >= 40 ? 'amber' : 'rose';
                const toneMap = {
                  emerald: { tile: 'bg-emerald-50 text-emerald-600 ring-emerald-100', text: 'text-emerald-600' },
                  amber: { tile: 'bg-amber-50 text-amber-600 ring-amber-100', text: 'text-amber-600' },
                  rose: { tile: 'bg-rose-50 text-rose-600 ring-rose-100', text: 'text-rose-600' },
                };
                return (
                  <button
                    key={att.id}
                    onClick={() => viewPastQuiz(att.id)}
                    className="card card-hover w-full text-left flex items-center gap-4"
                  >
                    <div className={`w-10 h-10 rounded-lg ring-1 flex items-center justify-center ${toneMap[tone].tile}`}>
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold text-slate-800">Quiz #{att.id}</p>
                      <p className="text-xs text-slate-500">
                        {att.completed_at ? new Date(att.completed_at).toLocaleString() : 'Not completed'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={`text-lg font-bold ${toneMap[tone].text}`}>{pct.toFixed(0)}%</p>
                      <p className="text-xs text-slate-500">
                        {att.correct_answers}/{att.total_questions}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  }

  // ---- TAKING QUIZ ----
  if (view === 'taking' && quiz) {
    const questions = quiz.questions || [];
    const question = questions[currentQ];
    if (!question) return <p>No questions available.</p>;

    const answered = Object.keys(answers).length;
    const progress = ((currentQ + 1) / questions.length) * 100;

    return (
      <div>
        {/* Progress Bar */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-slate-600">
              Question {currentQ + 1} of {questions.length}
            </span>
            <span className="text-sm text-slate-500">{answered} answered</span>
          </div>
          <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
            <div
              className="bg-gradient-to-r from-indigo-600 to-violet-600 h-2 rounded-full transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {/* Question Card */}
        <div className="card mb-4 animate-fade-in" key={currentQ}>
          <div className="mb-1">
            <span className="badge-medium">{question.topic}</span>
          </div>
          <h2 className="text-lg font-semibold mt-3 mb-4 text-slate-900">{question.question_text}</h2>

          <div className="space-y-3">
            {question.options &&
              Object.entries(question.options).map(([letter, text]) => {
                const selected = answers[String(question.id)] === letter;
                return (
                  <button
                    key={letter}
                    onClick={() => selectAnswer(String(question.id), letter)}
                    className={`w-full text-left p-4 rounded-xl border-2 transition-all flex items-center gap-3 ${
                      selected
                        ? 'border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                        selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {letter}
                    </span>
                    <span className="text-slate-800">{text}</span>
                  </button>
                );
              })}
          </div>

          {question.citation && (
            <p className="mt-4 text-xs text-slate-400 flex items-center gap-1">
              <FileText className="w-3 h-3" />
              Source: {question.citation}
            </p>
          )}
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => setCurrentQ((p) => Math.max(0, p - 1))}
            className="btn-secondary"
            disabled={currentQ === 0}
          >
            Previous
          </button>
          <div className="flex gap-2">
            {currentQ < questions.length - 1 ? (
              <button onClick={() => setCurrentQ((p) => p + 1)} className="btn-primary">
                Next <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={handleSubmit}
                className="btn-primary"
                disabled={submitting || answered === 0}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Evaluating...
                  </>
                ) : (
                  <>
                    Submit Quiz
                    <CheckCircle2 className="w-4 h-4" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---- RESULTS VIEW ----
  if (view === 'results' && results) {
    const questions = quiz?.questions || results?.attempt?.questions || [];
    const pct = results.score || 0;
    const ringColor = pct >= 70 ? 'text-emerald-500' : pct >= 40 ? 'text-amber-500' : 'text-rose-500';

    return (
      <div>
        {/* Score Header */}
        <div className="card mb-6 text-center animate-slide-up">
          <div className="relative w-28 h-28 mx-auto mb-2">
            <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="42" fill="none" stroke="#e2e8f0" strokeWidth="8" />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                strokeLinecap="round"
                className={ringColor}
                style={{
                  strokeDasharray: 264,
                  strokeDashoffset: 264 - (pct / 100) * 264,
                }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold text-slate-900">{pct.toFixed(0)}%</span>
            </div>
          </div>
          <div className="flex items-center justify-center gap-2 text-slate-500">
            <Trophy className="w-5 h-5 text-amber-500" />
            <span>
              {results.correct} correct out of {results.total} questions
            </span>
          </div>
        </div>

        {/* Question Results */}
        <h3 className="section-title mb-3">Detailed Results</h3>
        <div className="space-y-3">
          {questions.map((q, i) => {
            const result = results.results?.find((r) => r.question_id === q.id);
            const correct = result?.is_correct;
            return (
              <div
                key={q.id}
                className={`card border-l-4 ${
                  correct ? 'border-l-emerald-400' : 'border-l-rose-400'
                }`}
              >
                <div className="flex items-start gap-3">
                  {correct ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-500 mt-0.5 shrink-0" />
                  )}
                  <div className="flex-1">
                    <span className="text-xs text-slate-400">
                      Q{i + 1} · {q.topic}
                    </span>
                    <p className="font-medium mt-0.5 text-slate-900">{q.question_text}</p>

                    {result && !correct && (
                      <div className="mt-2 text-sm space-y-0.5">
                        <p className="text-rose-600">
                          Your answer: <strong>{result.student_answer}</strong>
                        </p>
                        <p className="text-emerald-600">
                          Correct answer: <strong>{result.correct_answer}</strong>
                        </p>
                      </div>
                    )}

                    {(result?.explanation || q.explanation) && (
                      <div className="mt-2 p-3 bg-slate-50 rounded-lg text-sm text-slate-700 ring-1 ring-slate-100">
                        {result?.explanation || q.explanation}
                      </div>
                    )}

                    {(result?.citation || q.citation) && (
                      <p className="mt-2 text-xs text-slate-400 flex items-center gap-1">
                        <FileText className="w-3 h-3" />
                        Source: {result?.citation || q.citation}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Actions */}
        <div className="mt-6 flex gap-3">
          <button
            onClick={() => {
              setView('start');
              setQuiz(null);
              setResults(null);
            }}
            className="btn-secondary"
          >
            <RotateCcw className="w-4 h-4" />
            New Quiz
          </button>
        </div>
      </div>
    );
  }

  return null;
}