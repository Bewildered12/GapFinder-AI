import {
  DEMO_USER,
  attempts as seedAttempts,
  chatKnowledge,
  gapReport,
  materials as seedMaterials,
  quizQuestions,
  revisionPlan as seedPlan,
  topicTree,
  trend,
  topicProgress,
} from './demoData';

const STORAGE_KEY = 'gapfinder-demo-state-v1';
const wait = (ms = 260) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = (value) => JSON.parse(JSON.stringify(value));

const defaults = () => ({
  materials: clone(seedMaterials),
  attempts: clone(seedAttempts),
  plan: clone(seedPlan),
  quizAttempts: [],
  completedTasks: {},
  chatMessages: [],
});

function readState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return defaults();
    const parsed = JSON.parse(stored);
    return {
      ...defaults(),
      ...parsed,
      materials: parsed.materials?.length ? parsed.materials : clone(seedMaterials),
      attempts: parsed.attempts?.length ? parsed.attempts : clone(seedAttempts),
      plan: parsed.plan || clone(seedPlan),
    };
  } catch {
    return defaults();
  }
}

function writeState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage may be unavailable; the demo still works in memory for the session.
  }
}

function update(mutator) {
  const state = readState();
  const result = mutator(state);
  writeState(state);
  return result;
}

export function resetDemoState() {
  writeState(defaults());
}

export const demoApi = {
  getMe: async () => {
    await wait(80);
    return { data: { user: DEMO_USER } };
  },
  login: async () => {
    await wait(400);
    return { data: { user: DEMO_USER, message: 'Signed in to demo' } };
  },
  register: async () => demoApi.login(),
  logout: async () => {
    await wait(120);
    return { data: { message: 'Signed out of demo' } };
  },

  getMaterials: async () => {
    await wait();
    return { data: { materials: readState().materials } };
  },
  uploadMaterial: async (file, materialType) => {
    await wait(500);
    const id = Date.now();
    const labels = {
      syllabus: 'Syllabus',
      textbook: 'Textbook chapter',
      notes: 'Personal notes',
      past_paper: 'Past paper',
    };
    const material = {
      id,
      filename: file?.name || 'Untitled document.pdf',
      materialType,
      typeLabel: labels[materialType] || 'Study material',
      size: file?.size || 0,
      pages: Math.max(1, Math.round((file?.size || 500000) / 42000)),
      uploadedAt: new Date().toISOString(),
      status: 'processing',
      chunkCount: 0,
      topicsDetected: 0,
      extracted: 12,
      description: 'Queued for text extraction and indexing',
      analysis: null,
    };
    update((state) => {
      state.materials = [material, ...state.materials];
    });
    setTimeout(() => {
      update((state) => {
        const target = state.materials.find((m) => m.id === id);
        if (target) {
          target.status = 'indexed';
          target.extracted = 100;
          target.chunkCount = Math.max(18, Math.round((file?.size || 500000) / 9000));
          target.topicsDetected = Math.max(3, Math.round((file?.size || 500000) / 110000));
          target.description = 'Text extracted and indexed for retrieval';
          target.analysis = {
            filename: target.filename,
            fileSize: target.size,
            pages: target.pages,
            pagesIndexed: target.pages,
            topicsFound: target.topicsDetected,
            chunksCreated: target.chunkCount,
            status: 'indexed',
          };
        }
      });
    }, 1600);
    return { data: { message: 'Upload started', material } };
  },
  deleteMaterial: async (id) => {
    await wait(200);
    update((state) => {
      state.materials = state.materials.filter((m) => m.id !== id);
    });
    return { data: { message: 'Material removed' } };
  },

  getTopicMap: async () => {
    await wait();
    return { data: { topics: topicTree } };
  },
  rebuildTopicMap: async () => {
    await wait(900);
    return { data: { message: 'Topic map rebuilt from 5 sources', topics: topicTree } };
  },

  generateQuiz: async (numQuestions = 8) => {
    await wait(900);
    const count = Math.max(1, Math.min(numQuestions, quizQuestions.length));
    const attempt = {
      id: Date.now(),
      started_at: new Date().toISOString(),
      completed_at: null,
      total_questions: count,
      correct_answers: 0,
      score_percent: 0,
      questions: clone(quizQuestions.slice(0, count)).map((q) => ({
        ...q,
        options: q.options || [],
      })),
    };
    update((state) => {
      state.quizAttempts = [attempt, ...state.quizAttempts];
    });
    return { data: { message: 'Quiz generated', attempt } };
  },
  submitQuiz: async (attemptId, answers) => {
    await wait(1100);
    const state = readState();
    const stored = state.quizAttempts.find((a) => a.id === attemptId);
    const questions = stored?.questions || clone(quizQuestions);
    const results = questions.map((q) => {
      const studentAnswer = answers?.[String(q.id)] ?? '';
      let isCorrect = false;
      if (q.type === 'mcq') {
        isCorrect = String(studentAnswer) === String(q.correctIndex);
      } else if (q.type === 'numerical') {
        const normalised = String(studentAnswer).trim().toLowerCase();
        isCorrect = (q.accepted || [String(q.correctText)]).includes(normalised);
      } else {
        const text = String(studentAnswer).trim().toLowerCase();
        isCorrect = text.length >= 40 && (text.includes('bit') || text.includes('snr') || text.includes('symbol'));
      }
      return {
        question_id: q.id,
        topic: q.topic,
        question_text: q.text,
        options: q.options,
        correct_answer: q.type === 'mcq' ? String(q.correctIndex) : q.type === 'numerical' ? String(q.correctText) : 'Model answer',
        student_answer: studentAnswer,
        is_correct: isCorrect,
        explanation: q.explanation,
        citation: q.citation,
      };
    });
    const correct = results.filter((r) => r.is_correct).length;
    const score = Math.round((correct / questions.length) * 100);
    const attempt = {
      id: attemptId,
      started_at: stored?.started_at || new Date().toISOString(),
      completed_at: new Date().toISOString(),
      total_questions: questions.length,
      correct_answers: correct,
      score_percent: score,
      questions: questions.map((q) => {
        const result = results.find((r) => r.question_id === q.id);
        return { ...q, student_answer: result.student_answer, is_correct: result.is_correct };
      }),
    };
    update((draft) => {
      draft.quizAttempts = draft.quizAttempts.map((a) => (a.id === attemptId ? attempt : a));
      draft.attempts = [
        {
          id: attemptId,
          label: `Diagnostic ${draft.attempts.length + 1}`,
          date: attempt.completed_at,
          score,
          correct,
          total: questions.length,
          topics: new Set(questions.map((q) => q.topic)).size,
          focus: 'Mixed topic assessment',
        },
        ...draft.attempts,
      ];
    });
    return { data: { message: 'Quiz submitted', score, correct, total: questions.length, results, attempt } };
  },
  getQuizHistory: async () => {
    await wait(200);
    const state = readState();
    return {
      data: {
        attempts: [...state.attempts, ...state.quizAttempts.filter((a) => a.completed_at).map((a) => ({
          id: a.id,
          label: 'Diagnostic (demo)',
          date: a.completed_at,
          score_percent: a.score_percent,
          correct_answers: a.correct_answers,
          total_questions: a.total_questions,
        }))],
      },
    };
  },
  getQuiz: async (attemptId) => {
    await wait(220);
    const state = readState();
    const attempt = state.quizAttempts.find((a) => a.id === attemptId);
    if (!attempt) {
      return { data: { attempt: { id: attemptId, questions: [] } } };
    }
    return { data: { attempt } };
  },

  getGapReport: async () => {
    await wait(420);
    return { data: { gap_report: gapReport, attempt_id: 4 } };
  },
  createRevisionPlan: async (days, hoursPerDay) => {
    await wait(1000);
    const source = gapReport.filter((r) => r.status !== 'strong').slice(0, 6);
    const perDay = Math.max(30, Math.round(hoursPerDay * 60));
    const plan = {
      summary: `Your ${days}-day plan allocates ${Math.round(hoursPerDay * 60)} minutes per day to weak, high-frequency topics first. Strong topics stay in a light review rotation.`,
      availableDays: days,
      hoursPerDay,
      totalHours: Math.round(days * hoursPerDay * 10) / 10,
      generatedAt: new Date().toISOString(),
      tips: seedPlan.tips,
      days: Array.from({ length: Math.min(days, 14) }, (_, index) => {
        const picks = source.slice(index % source.length).concat(source.slice(0, index % source.length)).slice(0, 3);
        const baseMinutes = Math.floor(perDay / picks.length);
        return {
          day: index + 1,
          date: `Day ${index + 1}`,
          focus: picks[0]?.topic || 'Consolidation',
          sessions: picks.map((item, i) => ({
            topic: item.topic,
            duration: baseMinutes + (i === 0 ? perDay - baseMinutes * picks.length : 0),
            activity: item.status === 'weak' ? `Deep study: ${item.wrongConcept}` : `Practice problems: ${item.topic}`,
            priority: item.status === 'weak' ? 'High' : 'Medium',
          })),
        };
      }),
    };
    update((state) => {
      state.plan = plan;
      state.completedTasks = {};
    });
    return { data: { plan, plan_id: 1 } };
  },
  getRevisionPlan: async () => {
    await wait(300);
    return { data: { plan: readState().plan } };
  },
  toggleTask: async (key, done) => {
    await wait(100);
    update((state) => {
      state.completedTasks[key] = done;
    });
    return { data: { ok: true } };
  },
  getCompletedTasks: async () => {
    await wait(80);
    return { data: { completed: readState().completedTasks } };
  },

  explainTopic: async (query) => {
    await wait(800);
    const text = String(query || '').toLowerCase();
    const match = chatKnowledge.find((item) => item.keywords.some((word) => text.includes(word)));
    if (!match) {
      return {
        data: {
          answer: `I couldn't find **${query}** in your uploaded materials. GapFinder AI only answers from your syllabus, notes, textbook chapters, and past papers — it does not invent information. Try one of the suggested topics, or upload a source that covers this question.`,
          grounded: false,
          sources: [],
          related: chatKnowledge.slice(0, 3).map((item) => item.title),
        },
      };
    }
    return { data: { answer: match.answer, grounded: true, sources: match.sources, related: match.related } };
  },

  getProgress: async () => {
    await wait(320);
    const state = readState();
    const currentWeak = gapReport.filter((r) => r.status === 'weak').length;
    const currentMedium = gapReport.filter((r) => r.status === 'medium').length;
    const currentStrong = gapReport.filter((r) => r.status === 'strong').length;
    return {
      data: {
        progress: {
          overall: {
            knowledgeScore: 64,
            totalTopics: gapReport.length,
            currentWeak,
            currentMedium,
            currentStrong,
            scoreChange: 22,
          },
          trend,
          topic_progress: topicProgress,
          attempts: state.attempts,
          masteredTopics: ['Op-Amp Circuits', 'Hamming Code', 'Ohm’s Law & Power'],
          needsRevision: gapReport.filter((r) => r.status === 'weak').map((r) => r.topic),
        },
      },
    };
  },
  getRagInfo: async () => {
    await wait(100);
    return { data: { grounded: true, sourcesIndexed: 5, chunks: 441 } };
  },
};
