import type { NormalizeRule } from '@shd/contracts';
import type { GradingQuestionSnapshot } from './types.js';

export function normalizeTextAnswer(raw: string, rule?: NormalizeRule): string {
  const shouldTrimWhitespace = rule?.trimWhitespace ?? true;
  const shouldLowercase = rule?.caseInsensitive ?? true;
  const shouldTrimHyphen = rule?.trimHyphen ?? false;
  const shouldNormalizeTimeOrNumber = rule?.normalizeTimeOrNumber ?? false;

  let value = raw;
  if (shouldTrimWhitespace) {
    value = value.trim().replace(/\s+/gu, ' ');
  }
  if (shouldTrimHyphen) {
    value = value.replace(/^[\s\-–—]+|[\s\-–—]+$/gu, '');
    if (shouldTrimWhitespace) {
      value = value.trim();
    }
  }
  if (shouldNormalizeTimeOrNumber) {
    value = value
      .replace(/(\b\d{1,3}(?:[.\s]\d{3})+(?=\s*(?:$|€|eur\b|euro\b)))/giu, (match) =>
        match.replace(/[.\s]/gu, ''),
      )
      .replace(/(\d)\s*[.,:]\s*(\d)/gu, '$1:$2')
      .replace(/(^|\s)0+(\d:)/gu, '$1$2')
      .replace(/\s*€\s*/gu, ' euro ')
      .replace(/\s*\beur\b\s*/giu, ' euro ')
      .trim()
      .replace(/\s+/gu, ' ')
      .replace(/^(\d{1,2}:\d{2})\s*uhr$/iu, '$1');
  }
  if (shouldLowercase) {
    value = value.toLowerCase();
  }
  return value;
}

export function normalizeMultipleSelectSelection(raw: string): string[] {
  const tokens = raw
    .split(/[,;]/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
  return [...new Set(tokens)].sort((a, b) => a.localeCompare(b));
}

function areArraysEqual(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((item, index) => item === right[index]);
}

export function isAnswerCorrect(
  question: Pick<
    GradingQuestionSnapshot,
    'questionType' | 'selectedOption' | 'correctOption' | 'acceptedAnswers' | 'normalizeRule'
  >,
): boolean {
  if (question.selectedOption === null) return false;

  const candidates = [question.correctOption, ...(question.acceptedAnswers ?? [])];

  if (question.questionType === 'multiple_select') {
    const selectedTokens = normalizeMultipleSelectSelection(question.selectedOption);
    if (selectedTokens.length === 0) return false;
    return candidates.some((candidate) =>
      areArraysEqual(selectedTokens, normalizeMultipleSelectSelection(candidate)),
    );
  }

  if (question.questionType === 'fill_in_blank' || question.questionType === 'short_text') {
    const normalizedSelected = normalizeTextAnswer(question.selectedOption, question.normalizeRule);
    if (normalizedSelected.length === 0) return false;
    return candidates.some(
      (candidate) => normalizeTextAnswer(candidate, question.normalizeRule) === normalizedSelected,
    );
  }

  return question.selectedOption === question.correctOption;
}
