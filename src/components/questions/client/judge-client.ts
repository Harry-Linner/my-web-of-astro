export type SupportedLanguage = "c" | "cpp" | "python";
export type JudgeVerdict = "AC" | "WA" | "CE" | "RE" | "TLE" | "UNKNOWN";
export type JudgeKind = "code" | "function" | "fillblank";

export type JudgeAutostart = {
  enabled: boolean;
  method?: string;
  location?: string;
  error?: string;
};

export type JudgeUpdateState = {
  available: boolean;
  latestVersion?: string;
  mandatory?: boolean;
};

export type JudgeToolchainStatus = {
  path?: string;
  available: boolean;
};

export type JudgeHealth = {
  online: boolean;
  baseUrl: string;
  version?: string;
  languages?: string[];
  toolchains?: Record<string, JudgeToolchainStatus>;
  update?: JudgeUpdateState;
  autostart?: JudgeAutostart;
  message: string;
};

export type JudgeAnswerPayload =
  | {
      sourceCode: string;
      userCode?: never;
      blanks?: never;
    }
  | {
      sourceCode?: never;
      userCode: string;
      blanks?: never;
    }
  | {
      sourceCode?: never;
      userCode?: never;
      blanks: Record<string, string>;
    };

export type JudgeRunSampleRequest = {
  baseUrl?: string;
  questionId: string;
  manifestUrl?: string;
  kind: JudgeKind;
  language: SupportedLanguage;
  answer: JudgeAnswerPayload;
  samples: Array<{
    input: string;
    output: string;
  }>;
};

export type JudgeSubmitRequest = {
  baseUrl?: string;
  questionId: string;
  manifestUrl?: string;
  kind: JudgeKind;
  language: SupportedLanguage;
  answer: JudgeAnswerPayload;
};

export type JudgeSubmitResult = {
  verdict: JudgeVerdict;
  durationMs?: number;
  expectedOutput?: string;
  actualOutput?: string;
  stderr?: string;
  message?: string;
  sampleIndex?: number;
  raw?: unknown;
};

export class JudgeClientError extends Error {
  status?: number;
  raw?: unknown;

  constructor(message: string, options?: { status?: number; raw?: unknown }) {
    super(message);
    this.name = "JudgeClientError";
    this.status = options?.status;
    this.raw = options?.raw;
  }
}

const DEFAULT_JUDGE_PORT_START = 27121;
const DEFAULT_JUDGE_PORT_END = 27140;
const JUDGE_APP_ID = "question-judge";
const JUDGE_API_VERSION = 1;
const JUDGE_BASE_URL_STORAGE_KEY = "question-judge:base-url";
const JUDGE_CLIENT_HEADER = "X-QuestionJudge-Client";
const JUDGE_CLIENT_VALUE = "web";

export const DEFAULT_JUDGE_BASE_URL = `http://127.0.0.1:${DEFAULT_JUDGE_PORT_START}`;

export async function checkJudgeHealth(
  baseUrl?: string
): Promise<JudgeHealth> {
  try {
    const resolvedBaseUrl = baseUrl ?? (await discoverJudgeBaseUrl());
    if (!resolvedBaseUrl) {
      return {
        online: false,
        baseUrl: DEFAULT_JUDGE_BASE_URL,
        message: "无法发现本地 JudgeApp。",
      };
    }

    const body = await fetchJudgeHealthBody(resolvedBaseUrl);
    const version = readString(body, ["version", "agentVersion"]);
    const languages = readStringArray(body, [
      "languages",
      "supportedLanguages",
    ]);
    const toolchains = readToolchains(body);
    const update = readUpdateState(body);
    const autostart = readAutostartState(body);
    const message =
      version
        ? `JudgeApp 在线 · ${version}`
        : "JudgeApp 在线";

    rememberBaseUrl(resolvedBaseUrl);
    return {
      online: true,
      baseUrl: resolvedBaseUrl,
      version,
      languages,
      toolchains,
      update,
      autostart,
      message,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "无法连接到本地 JudgeApp。";

    return {
      online: false,
      baseUrl: baseUrl ?? DEFAULT_JUDGE_BASE_URL,
      message,
    };
  }
}

export async function runSamplesOnJudge(
  request: JudgeRunSampleRequest
): Promise<JudgeSubmitResult> {
  const baseUrl = request.baseUrl ?? (await requireJudgeBaseUrl());
  const normalizedQuestionId = normalizeJudgeQuestionId(request.questionId);
  const response = await fetch(`${baseUrl}/run-sample`, {
    method: "POST",
    headers: buildJudgeHeaders(),
    body: JSON.stringify({
      questionId: normalizedQuestionId,
      manifestUrl: request.manifestUrl,
      kind: request.kind,
      language: request.language,
      answer: request.answer,
      samples: request.samples,
    }),
  });

  const body = await parseResponseBody(response);
  ensureJudgeResponseOk(response, body, "JudgeApp 运行样例失败");
  rememberBaseUrl(baseUrl);
  return extractJudgeResult(body);
}

export async function submitToJudge(
  request: JudgeSubmitRequest
): Promise<JudgeSubmitResult> {
  const baseUrl = request.baseUrl ?? (await requireJudgeBaseUrl());
  const normalizedQuestionId = normalizeJudgeQuestionId(request.questionId);
  const response = await fetch(`${baseUrl}/submit`, {
    method: "POST",
    headers: buildJudgeHeaders(),
    body: JSON.stringify({
      questionId: normalizedQuestionId,
      manifestUrl: request.manifestUrl,
      kind: request.kind,
      language: request.language,
      answer: request.answer,
    }),
  });

  const body = await parseResponseBody(response);
  ensureJudgeResponseOk(response, body, "JudgeApp 提交失败");
  rememberBaseUrl(baseUrl);
  return extractJudgeResult(body);
}

export async function shutdownJudgeApp(baseUrl?: string) {
  const resolvedBaseUrl = baseUrl ?? (await requireJudgeBaseUrl());
  const response = await fetch(`${resolvedBaseUrl}/control/shutdown`, {
    method: "POST",
    headers: buildJudgeHeaders(),
  });

  const body = await parseResponseBody(response);
  ensureJudgeResponseOk(response, body, "JudgeApp 关闭失败");
}

export async function setJudgeAutostart(
  enabled: boolean,
  baseUrl?: string
): Promise<JudgeAutostart | undefined> {
  const resolvedBaseUrl = baseUrl ?? (await requireJudgeBaseUrl());
  const response = await fetch(
    `${resolvedBaseUrl}/control/autostart/${enabled ? "enable" : "disable"}`,
    {
      method: "POST",
      headers: buildJudgeHeaders(),
    }
  );

  const body = asObject(await parseResponseBody(response));
  ensureJudgeResponseOk(response, body, "JudgeApp 自启动更新失败");
  return readAutostartState(body);
}

async function requireJudgeBaseUrl() {
  const baseUrl = await discoverJudgeBaseUrl();
  if (!baseUrl) {
    throw new JudgeClientError("无法发现本地 JudgeApp。");
  }

  return baseUrl;
}

async function discoverJudgeBaseUrl(): Promise<string | null> {
  const candidates = getJudgeCandidates();

  for (const candidate of candidates) {
    try {
      await fetchJudgeHealthBody(candidate);
      rememberBaseUrl(candidate);
      return candidate;
    } catch {
      // try next candidate
    }
  }

  return null;
}

export function buildJudgeManifestUrl(questionId: string, version = 1) {
  const normalizedQuestionId = normalizeJudgeQuestionId(questionId);

  if (typeof window === "undefined") {
    return `/judgeapp/manifests/${normalizedQuestionId}/${version}/manifest.json`;
  }

  return new URL(
    `/judgeapp/manifests/${normalizedQuestionId}/${version}/manifest.json`,
    window.location.origin
  ).toString();
}

function normalizeJudgeQuestionId(questionId: string) {
  return questionId.split("/").at(-1) ?? questionId;
}

function getJudgeCandidates() {
  const saved = readRememberedBaseUrl();
  const candidates = new Set<string>();
  if (saved) {
    candidates.add(saved);
  }

  for (
    let port = DEFAULT_JUDGE_PORT_START;
    port <= DEFAULT_JUDGE_PORT_END;
    port += 1
  ) {
    candidates.add(`http://127.0.0.1:${port}`);
  }

  return Array.from(candidates);
}

async function fetchJudgeHealthBody(baseUrl: string) {
  const response = await fetch(`${baseUrl}/health`, {
    method: "GET",
    headers: {
      Accept: "application/json, text/plain;q=0.9, */*;q=0.8",
    },
  });

  const body = asObject(await parseResponseBody(response));

  if (!response.ok) {
    throw new JudgeClientError(`JudgeApp 响应异常：HTTP ${response.status}`, {
      status: response.status,
      raw: body,
    });
  }

  if (readString(body, ["appId"]) !== JUDGE_APP_ID) {
    throw new JudgeClientError("本地服务不是 QuestionJudge App。", {
      raw: body,
    });
  }

  const apiVersion = readNumber(body, ["apiVersion"]);
  if (apiVersion !== JUDGE_API_VERSION) {
    throw new JudgeClientError(
      `JudgeApp API 版本不兼容：${String(apiVersion ?? "unknown")}`,
      { raw: body }
    );
  }

  return body;
}

function buildJudgeHeaders() {
  return {
    "Content-Type": "application/json",
    Accept: "application/json, text/plain;q=0.9, */*;q=0.8",
    [JUDGE_CLIENT_HEADER]: JUDGE_CLIENT_VALUE,
  };
}

function ensureJudgeResponseOk(
  response: Response,
  body: unknown,
  fallbackMessage: string
) {
  if (response.ok) {
    return;
  }

  throw new JudgeClientError(
    readString(asObject(body), ["message", "error", "detail"]) ??
      `${fallbackMessage}：HTTP ${response.status}`,
    {
      status: response.status,
      raw: body,
    }
  );
}

async function parseResponseBody(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  try {
    return await response.text();
  } catch {
    return null;
  }
}

function extractJudgeResult(raw: unknown): JudgeSubmitResult {
  const root = asObject(raw);
  const result = asObject(root?.result) ?? root;
  const caseResult = findFirstNonAcCase(result);
  const source = caseResult ?? result;

  const verdict = normalizeVerdict(
    readString(source, ["verdict", "status", "code"]) ??
      readString(result, ["verdict", "status", "code"])
  );

  return {
    verdict,
    durationMs: readNumber(source, ["durationMs", "timeMs", "elapsedMs"]),
    expectedOutput: readString(source, [
      "expectedOutput",
      "expected",
      "answer",
    ]),
    actualOutput: readString(source, [
      "actualOutput",
      "actual",
      "stdout",
      "output",
    ]),
    stderr: readString(source, ["stderr", "errorOutput", "compileOutput"]),
    message:
      readString(source, ["message", "detail", "error"]) ??
      readString(result, ["message", "detail", "error"]),
    sampleIndex: readNumber(source, ["sampleIndex", "caseIndex", "testIndex"]),
    raw,
  };
}

function findFirstNonAcCase(
  value: Record<string, unknown> | null
): Record<string, unknown> | null {
  if (!value) return null;

  const arrays = ["cases", "results", "tests", "samples", "caseResults"];

  for (const key of arrays) {
    const candidates = value[key];
    if (!Array.isArray(candidates)) continue;

    const firstFailed = candidates
      .map(item => asObject(item))
      .find(item => normalizeVerdict(readString(item, ["verdict", "status"])) !== "AC");

    if (firstFailed) return firstFailed;
  }

  return null;
}

function readUpdateState(
  value: Record<string, unknown> | null
): JudgeUpdateState | undefined {
  const update = asObject(value?.update);
  if (!update) return undefined;

  return {
    available: Boolean(update.available),
    latestVersion: readString(update, ["latestVersion"]),
    mandatory:
      typeof update.mandatory === "boolean" ? update.mandatory : undefined,
  };
}

function readAutostartState(
  value: Record<string, unknown> | null
): JudgeAutostart | undefined {
  const autostart = asObject(value?.autostart);
  if (!autostart) return undefined;

  return {
    enabled: Boolean(autostart.enabled),
    method: readString(autostart, ["method"]),
    location: readString(autostart, ["location"]),
    error: readString(autostart, ["error"]),
  };
}

function readToolchains(
  value: Record<string, unknown> | null
): Record<string, JudgeToolchainStatus> | undefined {
  const rawToolchains = asObject(value?.toolchains);
  if (!rawToolchains) return undefined;

  const toolchains: Record<string, JudgeToolchainStatus> = {};

  for (const [name, item] of Object.entries(rawToolchains)) {
    const toolchain = asObject(item);
    if (!toolchain) continue;

    toolchains[name] = {
      path: readString(toolchain, ["path"]),
      available: Boolean(toolchain.available),
    };
  }

  return Object.keys(toolchains).length > 0 ? toolchains : undefined;
}

function normalizeVerdict(value: string | undefined): JudgeVerdict {
  const verdict = value?.toUpperCase().trim();

  if (
    verdict === "AC" ||
    verdict === "WA" ||
    verdict === "CE" ||
    verdict === "RE" ||
    verdict === "TLE"
  ) {
    return verdict;
  }

  return "UNKNOWN";
}

function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function readString(
  value: Record<string, unknown> | null,
  keys: string[]
): string | undefined {
  if (!value) return undefined;

  for (const key of keys) {
    const item = value[key];
    if (typeof item === "string" && item.trim().length > 0) {
      return item;
    }
  }

  return undefined;
}

function readNumber(
  value: Record<string, unknown> | null,
  keys: string[]
): number | undefined {
  if (!value) return undefined;

  for (const key of keys) {
    const item = value[key];
    if (typeof item === "number" && Number.isFinite(item)) {
      return item;
    }
  }

  return undefined;
}

function readStringArray(
  value: Record<string, unknown> | null,
  keys: string[]
): string[] | undefined {
  if (!value) return undefined;

  for (const key of keys) {
    const item = value[key];
    if (Array.isArray(item)) {
      return item.filter((entry): entry is string => typeof entry === "string");
    }
  }

  return undefined;
}

function rememberBaseUrl(baseUrl: string) {
  try {
    localStorage.setItem(JUDGE_BASE_URL_STORAGE_KEY, baseUrl);
  } catch {
    // ignore storage failures
  }
}

function readRememberedBaseUrl() {
  try {
    const value = localStorage.getItem(JUDGE_BASE_URL_STORAGE_KEY);
    return value && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}
