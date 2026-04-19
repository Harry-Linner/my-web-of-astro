import type { CollectionEntry } from "astro:content";
import type { QuestionKind } from "./question-types";

export const QUESTION_KIND_LABELS: Record<QuestionKind, string> = {
  choice: "\u9009\u62e9\u9898",
  code: "\u7f16\u7a0b\u9898",
  function: "\u51fd\u6570\u9898",
  fillblank: "\u4ee3\u7801\u586b\u7a7a\u9898",
};

export function getQuestionKindLabel(kind: QuestionKind) {
  return QUESTION_KIND_LABELS[kind];
}

export function getQuestionBasename(entryId: string) {
  return entryId.split("/").at(-1) ?? entryId;
}

export function findQuestionEntry(
  questions: CollectionEntry<"questions">[],
  requestedId: string
) {
  return (
    questions.find(entry => entry.id === requestedId) ??
    questions.find(entry => getQuestionBasename(entry.id) === requestedId)
  );
}
