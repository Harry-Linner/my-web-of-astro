export const QUESTION_KINDS = [
  "choice",
  "code",
  "function",
  "fillblank",
] as const;

export type QuestionKind = (typeof QUESTION_KINDS)[number];

export const QUESTION_DIFFICULTIES = ["easy", "medium", "hard"] as const;

export type QuestionDifficulty = (typeof QUESTION_DIFFICULTIES)[number];

export interface QuestionBaseData {
  title: string;
  description?: string;
  difficulty?: QuestionDifficulty;
  tags?: string[];
  explanation?: string;
}

export interface ChoiceOption {
  id: string;
  text: string;
  correct: boolean;
}

export interface ChoiceQuestionData extends QuestionBaseData {
  kind: "choice";
  mode: "single" | "multiple";
  question: string;
  options: ChoiceOption[];
}

export interface QuestionSample {
  input: string;
  output: string;
  explanation?: string;
}

export interface JudgePackRef {
  id: string;
  version?: number;
}

export interface CodeQuestionData extends QuestionBaseData {
  kind: "code";
  statement: string;
  languages: Array<"c" | "cpp" | "python">;
  defaultLanguage?: "c" | "cpp" | "python";
  timeLimitMs?: number;
  memoryLimitMb?: number;
  samples?: QuestionSample[];
  starterCode?: Partial<Record<"c" | "cpp" | "python", string>>;
  publicAssets?: {
    extraTestsDownload?: string;
  };
  judgePack?: JudgePackRef;
}

export interface FunctionQuestionData extends QuestionBaseData {
  kind: "function";
  prompt?: string;
  languages: Array<"c" | "cpp" | "python">;
  defaultLanguage?: "c" | "cpp" | "python";
  timeLimitMs?: number;
  memoryLimitMb?: number;
  visibleTemplate: Partial<Record<"c" | "cpp" | "python", string>>;
  hiddenPrefix?: Partial<Record<"c" | "cpp" | "python", string>>;
  hiddenSuffix?: Partial<Record<"c" | "cpp" | "python", string>>;
  samples?: QuestionSample[];
  judgePack?: JudgePackRef;
}

export interface FillBlankConfig {
  id: string;
  placeholder?: string;
  multiline?: boolean;
}

export interface FillBlankQuestionData extends QuestionBaseData {
  kind: "fillblank";
  prompt?: string;
  language: "c" | "cpp" | "python";
  displayTemplate: string;
  assemblyTemplate: string;
  blanks: FillBlankConfig[];
  samples?: QuestionSample[];
  judgePack?: JudgePackRef;
}

export type QuestionData =
  | ChoiceQuestionData
  | CodeQuestionData
  | FunctionQuestionData
  | FillBlankQuestionData;
