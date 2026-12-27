'use strict';
// Strict structured parser & verifier for DSH ask_user_question tool responses.
// Single source of truth shared by fixtures/mock-llm.mjs, lib/evaluator.cjs, and selftest.
// Expected DSH 0.3.0-rc.4 tool output shape:
//   {"answers":[{"id":"<questionId>","selected":["<exactOption>"]}]}

function parseStructuredQuestionPayload(rawContent) {
  if (rawContent && typeof rawContent === 'object' && !Array.isArray(rawContent)) {
    return { ok: true, payload: rawContent };
  }
  if (typeof rawContent !== 'string') {
    return { ok: false, reason: 'tool-content-not-string-or-object' };
  }
  const trimmed = rawContent.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
    return { ok: false, reason: 'tool-content-not-strict-json-object' };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, reason: 'parsed-payload-not-object' };
    }
    return { ok: true, payload: parsed };
  } catch (err) {
    return { ok: false, reason: `json-parse-error:${err.message}` };
  }
}

/**
 * Verifies that the tool response contains ONLY the single expected questionId and ONLY the single exact answer.
 * Rejects substring matches, wrong question IDs, multiple/extra answers, or extra selected options.
 */
function verifyStructuredQuestionAnswer(rawContent, expectedQuestionId, expectedAnswer) {
  if (typeof expectedQuestionId !== 'string' || !expectedQuestionId.trim()) {
    return { ok: false, reason: 'expected-question-id-missing', parsedAnswers: null };
  }
  if (typeof expectedAnswer !== 'string' || !expectedAnswer.trim()) {
    return { ok: false, reason: 'expected-answer-missing', parsedAnswers: null };
  }
  const parsedRes = parseStructuredQuestionPayload(rawContent);
  if (!parsedRes.ok) {
    return { ok: false, reason: parsedRes.reason, parsedAnswers: null };
  }
  const answers = parsedRes.payload.answers;
  if (!Array.isArray(answers)) {
    return { ok: false, reason: 'answers-field-not-array', parsedAnswers: null };
  }
  if (answers.length !== 1) {
    return { ok: false, reason: `unexpected-answer-count:${answers.length}`, parsedAnswers: answers };
  }
  const item = answers[0];
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { ok: false, reason: 'answer-entry-not-object', parsedAnswers: answers };
  }
  if (item.id !== expectedQuestionId) {
    return { ok: false, reason: `question-id-mismatch:${String(item.id)}!=${expectedQuestionId}`, parsedAnswers: answers };
  }
  if (!Array.isArray(item.selected)) {
    return { ok: false, reason: 'selected-field-not-array', parsedAnswers: answers };
  }
  if (item.selected.length !== 1) {
    return { ok: false, reason: `unexpected-selected-count:${item.selected.length}`, parsedAnswers: answers };
  }
  const actual = item.selected[0];
  if (typeof actual !== 'string' || actual !== expectedAnswer) {
    return { ok: false, reason: `answer-exact-mismatch:${String(actual)}!=${expectedAnswer}`, parsedAnswers: answers };
  }
  // Reject unexpected freeText / custom answer override if present and non-empty
  if (typeof item.text === 'string' && item.text.trim().length > 0 && item.text !== expectedAnswer) {
    return { ok: false, reason: 'unexpected-extra-free-text', parsedAnswers: answers };
  }
  return {
    ok: true,
    reason: 'exact-match',
    questionId: item.id,
    selected: item.selected[0],
    parsedAnswers: answers,
  };
}

module.exports = {
  parseStructuredQuestionPayload,
  verifyStructuredQuestionAnswer,
};
