import assert from 'node:assert/strict';
import test from 'node:test';

import { formatSource, knowledgeTree, normaliseGapItem, normaliseLiveAttempt, normaliseLiveResult } from '../src/api.js';

test('stable parent IDs keep same-name topics in separate branches', () => {
  const tree = knowledgeTree({ hierarchy: [
    { id: 'a', kind: 'module', name: 'A' }, { id: 'b', kind: 'module', name: 'B' },
    { id: 'x', parent: 'a', name: 'Theory', kind: 'topic' },
    { id: 'y', parent: 'b', name: 'Theory', kind: 'topic' },
    { id: 'z', parent: 'y', name: 'Energy', kind: 'concept', count: 3 },
  ] });
  assert.equal(tree[0].children[0].children[0].children.length, 0);
  assert.equal(tree[0].children[1].children[0].children[0].count, 3);
});

test('source labels support live and demo metadata without invented pages', () => {
  assert.equal(formatSource({ filename: 'notes.md', page: null }), 'notes.md');
  assert.equal(formatSource({ filename: 'slides.pptx', page: '3' }), 'slides.pptx · Slide 3');
  assert.equal(formatSource({ file: 'book.pdf', chapter: 'Logic', page: 2 }), 'book.pdf · Logic · p.2');
});

const liveAttempt = {
  id: 7,
  started_at: '2026-11-30T04:50:00Z',
  completed_at: null,
  total_questions: 1,
  correct_answers: 0,
  score_percent: 0,
  questions: [{
    id: 42,
    topic: 'Big Data',
    question_text: 'What does the syllabus say?',
    options: { A: 'Hadoop', B: 'Spark', C: 'Mahout', D: 'H2O' },
    correct_answer: 'B',
    student_answer: null,
    is_correct: null,
    citation: 'syllabus.pdf, Page 2, Section: Module V',
    explanation: null,
  }],
};

test('live questions become the shape the quiz UI renders', () => {
  const attempt = normaliseLiveAttempt(liveAttempt);
  const question = attempt.questions[0];

  assert.equal(question.text, 'What does the syllabus say?');
  assert.equal(question.type, 'mcq');
  assert.deepEqual(question.options, ['Hadoop', 'Spark', 'Mahout', 'H2O']);
  assert.equal(question.correctIndex, 1);
  assert.equal(question.student_answer, '');
  assert.equal(attempt.total, 1);
  assert.equal(attempt.score, 0);
  assert.equal(attempt.date, '2026-11-30T04:50:00Z');
});

test('live evaluation results use numeric option indices like the demo adapter', () => {
  const result = normaliseLiveResult({
    question_id: 42,
    topic: 'Big Data',
    question_text: 'What does the syllabus say?',
    options: { A: 'Hadoop', B: 'Spark', C: 'Mahout', D: 'H2O' },
    correct_answer: 'B',
    student_answer: 'C',
    is_correct: false,
    explanation: 'See the source.',
    citation: 'syllabus.pdf',
  });

  assert.equal(result.correct_answer, '1');
  assert.equal(result.student_answer, '2');
  assert.deepEqual(result.options, ['Hadoop', 'Spark', 'Mahout', 'H2O']);
  assert.equal(result.is_correct, false);
});

test('live gap items normalise diagnostic evidence fields for the UI', () => {
  const item = normaliseGapItem({
    topic: 'Signals',
    status: 'unassessed',
    score_percent: 0,
    priority_score: 18.5,
    exam_frequency: 2,
    questions_attempted: 3,
    answered: 0,
    unanswered: 3,
    confidence: 'low',
    evidence_state: 'unassessed',
    confident_mastery: false,
    assessed_in_latest_attempt: true,
    weakness_guard_applied: false,
    historical_score_percent: 25,
  });

  assert.equal(item.status, 'unassessed');
  assert.equal(item.scorePercent, 0);
  assert.equal(item.priorityScore, 18.5);
  assert.equal(item.examFrequency, 2);
  assert.equal(item.totalQuestions, 3);
  assert.equal(item.questionsAttempted, 3);
  assert.equal(item.unanswered, 3);
  assert.equal(item.confidence, 'low');
  assert.equal(item.evidenceState, 'unassessed');
  assert.equal(item.confidentMastery, false);
  assert.equal(item.assessedInLatestAttempt, true);
  assert.equal(item.weaknessGuardApplied, false);
  assert.equal(item.historicalScorePercent, 25);
  assert.equal(item.importance, 'Medium');
});
