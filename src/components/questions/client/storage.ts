const STORAGE_PREFIX = "question-judge";

function getStorageKey(questionId: string, key: string) {
  return `${STORAGE_PREFIX}:${questionId}:${key}`;
}

export function loadQuestionState<T>(questionId: string, key: string) {
  try {
    const raw = localStorage.getItem(getStorageKey(questionId, key));
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveQuestionState<T>(
  questionId: string,
  key: string,
  value: T
) {
  try {
    localStorage.setItem(getStorageKey(questionId, key), JSON.stringify(value));
  } catch {
    // ignore storage failures
  }
}

export function removeQuestionState(questionId: string, key: string) {
  try {
    localStorage.removeItem(getStorageKey(questionId, key));
  } catch {
    // ignore storage failures
  }
}
