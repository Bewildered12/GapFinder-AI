import assert from 'node:assert/strict';
import test from 'node:test';

import { normaliseLiveAttempt, normaliseLiveResult } from '../src/api.js';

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
