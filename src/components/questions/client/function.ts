import {
  buildJudgeManifestUrl,
  checkJudgeHealth,
  runSamplesOnJudge,
  submitToJudge,
  type JudgeSubmitResult,
  type JudgeVerdict,
} from "./judge-client";
import { createModeSwitch, type RunMode } from "./mode-switch";
import { createRuntimePanel } from "./result-history";
import {
  loadQuestionState,
  saveQuestionState,
} from "./storage";
import {
  getPythonRunner,
  PythonRunnerError,
} from "./python-runner";

type SupportedLanguage = "c" | "cpp" | "python";

type FunctionSample = {
  input: string;
  output: string;
  explanation?: string;
};

type FunctionQuestionPayload = {
  id: string;
  languages: SupportedLanguage[];
  defaultLanguage: SupportedLanguage;
  timeLimitMs: number;
  visibleTemplate: Partial<Record<SupportedLanguage, string>>;
  hiddenPrefix: Partial<Record<SupportedLanguage, string>>;
  hiddenSuffix: Partial<Record<SupportedLanguage, string>>;
  samples: FunctionSample[];
};

type Verdict = JudgeVerdict | "UNKNOWN";

type ResultCard = {
  label: string;
  verdict: Verdict;
  durationMs?: number;
  expectedOutput?: string;
  actualOutput?: string;
  stderr?: string;
  errorMessage?: string;
};

type FunctionDraftState = {
  mode: RunMode;
  language: SupportedLanguage;
  drafts: Partial<Record<SupportedLanguage, string>>;
};

const SETUP_FLAG = "__questionJudgeFunctionSetup";
const DRAFT_KEY = "function-draft";

export function setupFunctionQuestions() {
  const win = window as typeof window & {
    __questionJudgeFunctionSetup?: boolean;
  };

  if (!win[SETUP_FLAG]) {
    win[SETUP_FLAG] = true;
    document.addEventListener("astro:page-load", initFunctionQuestions);
  }

  initFunctionQuestions();
}

function initFunctionQuestions() {
  document
    .querySelectorAll<HTMLElement>("[data-function-question]")
    .forEach(root => {
      if (root.dataset.functionMounted === "true") return;

      root.dataset.functionMounted = "true";
      mountFunctionQuestion(root);
    });
}

function mountFunctionQuestion(root: HTMLElement) {
  const payload = parsePayload(root.dataset.payload);
  if (!payload) return;

  const languageSelect = root.querySelector<HTMLSelectElement>(
    "[data-function-language]"
  );
  const editor = root.querySelector<HTMLTextAreaElement>(
    "[data-function-editor]"
  );
  const restoreButton = root.querySelector<HTMLButtonElement>(
    "[data-function-restore]"
  );
  const runButton = root.querySelector<HTMLButtonElement>(
    "[data-function-run]"
  );
  const submitButton = root.querySelector<HTMLButtonElement>(
    "[data-function-submit]"
  );
  const status = root.querySelector<HTMLElement>("[data-function-status]");
  const verdict = root.querySelector<HTMLElement>("[data-function-verdict]");
  const results = root.querySelector<HTMLElement>("[data-function-results]");
  const modeCopy = root.querySelector<HTMLElement>("[data-function-mode-copy]");

  if (
    !languageSelect ||
    !editor ||
    !restoreButton ||
    !runButton ||
    !submitButton ||
    !status ||
    !verdict ||
    !results ||
    !modeCopy
  ) {
    return;
  }

  const runner = getPythonRunner();
  const runtime = createRuntimePanel(root, { questionId: payload.id });
  const drafts = new Map<SupportedLanguage, string>();
  payload.languages.forEach(language => {
    drafts.set(language, payload.visibleTemplate[language] ?? "");
  });

  const savedDraft = loadQuestionState<FunctionDraftState>(payload.id, DRAFT_KEY);
  if (savedDraft?.drafts) {
    Object.entries(savedDraft.drafts).forEach(([language, code]) => {
      if (
        (language === "python" || language === "c" || language === "cpp") &&
        typeof code === "string"
      ) {
        drafts.set(language, code);
      }
    });
  }

  let currentLanguage =
    savedDraft?.language && payload.languages.includes(savedDraft.language)
      ? savedDraft.language
      : payload.defaultLanguage;
  let currentMode: RunMode = savedDraft?.mode === "agent" ? "agent" : "browser";
  let busy = false;
  let agentOnline = false;

  const persistDraftState = () => {
    saveQuestionState<FunctionDraftState>(payload.id, DRAFT_KEY, {
      mode: currentMode,
      language: currentLanguage,
      drafts: Object.fromEntries(drafts),
    });
  };

  const modeSwitch = createModeSwitch(root, {
    initialMode: currentMode,
    onModeChange: mode => {
      currentMode = mode;
      clearRunOutput();
      persistDraftState();
      syncUi();
      if (mode === "agent") void refreshJudgeHealth();
    },
    onRefresh: () => {
      void refreshJudgeHealth();
    },
  });

  const setBusy = (nextBusy: boolean) => {
    busy = nextBusy;
    languageSelect.disabled = nextBusy;
    editor.disabled = nextBusy;
    restoreButton.disabled = nextBusy;
    modeSwitch.setBusy(nextBusy);
    syncActionButtons();
  };

  const setStatus = (message: string) => {
    status.textContent = message;
  };

  const clearRunOutput = () => {
    verdict.hidden = true;
    verdict.dataset.verdict = "";
    verdict.innerHTML = "";
    results.hidden = true;
    results.innerHTML = "";
  };

  const renderVerdict = (
    summaryVerdict: Verdict,
    options?: { title?: string; copy?: string }
  ) => {
    verdict.hidden = false;
    verdict.dataset.verdict = summaryVerdict;

    if (summaryVerdict === "AC") {
      verdict.innerHTML = `
        <div class="code-question__verdict-head">
          <span class="code-question__verdict-chip">AC</span>
        </div>
      `;
      return;
    }

    verdict.innerHTML = `
      <div class="code-question__verdict-head">
        <span class="code-question__verdict-chip">${summaryVerdict}</span>
        ${
          options?.title
            ? `<strong class="code-question__verdict-title">${escapeHtml(
                options.title
              )}</strong>`
            : ""
        }
      </div>
      ${
        options?.copy
          ? `<p class="code-question__verdict-copy">${escapeHtml(options.copy)}</p>`
          : ""
      }
    `;
  };

  const renderResults = (cards: ResultCard[]) => {
    results.hidden = false;
    results.innerHTML = cards
      .map(card => {
        const expectedOutput = formatBlock(card.expectedOutput ?? "");
        const actualOutput = formatBlock(card.actualOutput ?? "");
        const stderr = card.stderr ? formatBlock(card.stderr) : "";
        const errorMessage = card.errorMessage
          ? `<p class="code-question__result-error">${escapeHtml(card.errorMessage)}</p>`
          : "";

        return `
          <article class="code-question__result-card" data-verdict="${card.verdict}">
            <div class="code-question__result-head">
              <span class="code-question__result-chip">${escapeHtml(card.label)} · ${card.verdict}</span>
              <span class="code-question__result-time">${card.durationMs ?? 0} ms</span>
            </div>
            ${errorMessage}
            <div class="code-question__result-grid">
              <div class="code-question__result-block">
                <p class="code-question__result-label">期望输出</p>
                <pre>${expectedOutput}</pre>
              </div>
              <div class="code-question__result-block">
                <p class="code-question__result-label">实际输出</p>
                <pre>${actualOutput}</pre>
              </div>
            </div>
            ${
              stderr
                ? `
                  <div class="code-question__result-block">
                    <p class="code-question__result-label">stderr</p>
                    <pre>${stderr}</pre>
                  </div>
                `
                : ""
            }
          </article>
        `;
      })
      .join("");
  };

  const buildProgram = (language: SupportedLanguage) => {
    const prefix = payload.hiddenPrefix[language] ?? "";
    const body = drafts.get(language) ?? "";
    const suffix = payload.hiddenSuffix[language] ?? "";
    return [prefix, body, suffix].filter(Boolean).join("\n\n");
  };

  const syncActionButtons = () => {
    submitButton.hidden = currentMode !== "agent";

    if (currentMode === "agent") {
      runButton.textContent = "运行样例";
      runButton.disabled = busy || !agentOnline || payload.samples.length === 0;
      submitButton.disabled = busy || !agentOnline;
      return;
    }

    runButton.textContent = "运行样例";
    runButton.disabled = busy || currentLanguage !== "python";
    submitButton.disabled = true;
  };

  const syncUi = () => {
    if (currentMode === "agent") {
      modeCopy.textContent = agentOnline
        ? "本地判题 App 模式：由 JudgeApp 在本机完成判题。"
        : "本地判题 App 模式：需要先在本机启动 JudgeApp。";
      runtime.setWarning(
        agentOnline ? null : "JudgeApp 未连接，请先启动本地判题 App。"
      );
    } else if (currentLanguage !== "python") {
      modeCopy.textContent =
        "当前语言在零安装模式下不可运行，请切换到本地判题 App。";
      runtime.setWarning(
        "当前语言在零安装模式下不可运行，请切换到本地判题 App。"
      );
    } else {
      modeCopy.textContent = "零安装模式：在浏览器内直接运行 Python 样例。";
      runtime.setWarning(null);
    }

    syncActionButtons();
  };

  const refreshJudgeHealth = async () => {
    modeSwitch.setHealth("checking", "JudgeApp 检测中…");
    const health = await checkJudgeHealth();
    agentOnline = health.online;
    modeSwitch.setHealth(
      health.online ? "online" : "offline",
      health.message
    );
    syncUi();
  };

  const restoreStarterCode = () => {
    const starterCode = payload.visibleTemplate[currentLanguage] ?? "";
    drafts.set(currentLanguage, starterCode);
    editor.value = starterCode;
    persistDraftState();
    clearRunOutput();
    setStatus(
      currentLanguage === "python"
        ? "已恢复函数模板代码。"
        : `已恢复 ${currentLanguage} 函数模板代码。`
    );
  };

  const updateEditorForLanguage = (language: SupportedLanguage) => {
    currentLanguage = language;
    editor.value = drafts.get(language) ?? "";
    persistDraftState();
    clearRunOutput();
    syncUi();
  };

  const recordResult = (
    verdictValue: Verdict,
    summary: string,
    modeLabel: string
  ) => {
    runtime.setResult(
      `最近结果：${verdictValue}`,
      verdictValue === "AC"
        ? "success"
        : verdictValue === "WA"
          ? "warning"
          : "error"
    );
    runtime.pushHistory({
      verdict: verdictValue,
      summary,
      mode: modeLabel,
      language: currentLanguage,
    });
  };

  const runInBrowser = async () => {
    if (currentLanguage !== "python") {
      clearRunOutput();
      renderVerdict("RE", {
        title: "当前语言不能在零安装模式下运行",
        copy: "请切换到 Python，或改用本地判题 App 运行样例或正式提交。",
      });
      runtime.setWarning("当前语言不能在零安装模式下运行。");
      setStatus("当前语言不能在零安装模式下运行。");
      return;
    }

    setBusy(true);
    clearRunOutput();
    setStatus("正在运行函数题样例，请稍候…");

    try {
      await runner.warmup();

      let passedCount = 0;
      const program = buildProgram(currentLanguage);

      for (const [index, sample] of payload.samples.entries()) {
        setStatus(`正在执行 Sample ${index + 1} / ${payload.samples.length}…`);

        try {
          const execution = await runner.run({
            code: program,
            input: sample.input,
            timeLimitMs: payload.timeLimitMs,
          });

          const passed =
            normalizeOutput(execution.stdout) === normalizeOutput(sample.output);

          if (!passed) {
            renderVerdict("WA", {
              title: `第 ${index + 1} 个样例未通过`,
              copy: `已通过 ${passedCount} / ${payload.samples.length} 个样例。`,
            });
            renderResults([
              {
                label: `Sample ${index + 1}`,
                verdict: "WA",
                durationMs: execution.durationMs,
                expectedOutput: sample.output,
                actualOutput: execution.stdout,
                stderr: execution.stderr,
              },
            ]);
            recordResult("WA", "零安装模式样例未通过", "零安装模式");
            setStatus("函数题样例运行结束：存在输出不匹配的情况。");
            return;
          }

          passedCount += 1;
        } catch (error) {
          const runnerError =
            error instanceof PythonRunnerError
              ? error
              : new PythonRunnerError("RUNTIME", String(error));

          const verdictValue: Verdict =
            runnerError.code === "TIMEOUT" ? "TLE" : "RE";

          renderVerdict(verdictValue, {
            title:
              verdictValue === "TLE"
                ? `第 ${index + 1} 个样例执行超时`
                : `第 ${index + 1} 个样例执行出错`,
            copy: `已通过 ${passedCount} / ${payload.samples.length} 个样例。`,
          });
          renderResults([
            {
              label: `Sample ${index + 1}`,
              verdict: verdictValue,
              durationMs: runnerError.details?.durationMs ?? 0,
              expectedOutput: sample.output,
              actualOutput: runnerError.details?.stdout ?? "",
              stderr: runnerError.details?.stderr,
              errorMessage: runnerError.message,
            },
          ]);
          recordResult(verdictValue, "零安装模式执行失败", "零安装模式");
          setStatus(
            verdictValue === "TLE"
              ? "函数题样例运行结束：程序超时。"
              : "函数题样例运行结束：程序执行出错。"
          );
          return;
        }
      }

      renderVerdict("AC");
      results.hidden = true;
      results.innerHTML = "";
      recordResult("AC", "零安装模式样例通过", "零安装模式");
      setStatus("零安装模式运行完成。");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Python 运行时初始化失败，请稍后重试。";

      renderVerdict("RE", {
        title: "Python 运行时初始化失败",
        copy: message,
      });
      renderResults([
        {
          label: "零安装模式",
          verdict: "RE",
          durationMs: 0,
          errorMessage: message,
        },
      ]);
      recordResult("RE", "零安装模式初始化失败", "零安装模式");
      setStatus("Python 运行时初始化失败。");
    } finally {
      setBusy(false);
      drafts.set(currentLanguage, editor.value);
      persistDraftState();
    }
  };

  const runSamplesWithJudgeApp = async () => {
    if (!agentOnline) {
      clearRunOutput();
      renderVerdict("RE", {
        title: "JudgeApp 未连接",
        copy: "请先在本机启动 JudgeApp，再使用本地判题 App 运行样例。",
      });
      runtime.setWarning("JudgeApp 未连接，请先启动本地判题 App。");
      setStatus("JudgeApp 未连接。");
      return;
    }

    setBusy(true);
    clearRunOutput();
    setStatus("正在通过 JudgeApp 运行样例，请稍候…");

    try {
      const result = await runSamplesOnJudge({
        questionId: payload.id,
        manifestUrl: buildJudgeManifestUrl(payload.id),
        kind: "function",
        language: currentLanguage,
        answer: {
          userCode: drafts.get(currentLanguage) ?? "",
        },
        samples: payload.samples,
      });

      handleJudgeResult(result, "JudgeApp 样例");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "JudgeApp 运行样例失败。";

      renderVerdict("RE", {
        title: "JudgeApp 运行样例失败",
        copy: message,
      });
      renderResults([
        {
          label: "JudgeApp 样例",
          verdict: "RE",
          durationMs: 0,
          errorMessage: message,
        },
      ]);
      recordResult("RE", "JudgeApp 样例运行失败", "本地判题 App");
      setStatus("JudgeApp 运行样例失败。");
    } finally {
      setBusy(false);
      drafts.set(currentLanguage, editor.value);
      persistDraftState();
    }
  };

  const submitWithJudgeApp = async () => {
    if (!agentOnline) {
      clearRunOutput();
      renderVerdict("RE", {
        title: "JudgeApp 未连接",
        copy: "请先在本机启动 JudgeApp，再使用本地判题 App 正式提交。",
      });
      runtime.setWarning("JudgeApp 未连接，请先启动本地判题 App。");
      setStatus("JudgeApp 未连接。");
      return;
    }

    setBusy(true);
    clearRunOutput();
    setStatus("正在提交到 JudgeApp，请稍候…");

    try {
      const result = await submitToJudge({
        questionId: payload.id,
        manifestUrl: buildJudgeManifestUrl(payload.id),
        kind: "function",
        language: currentLanguage,
        answer: {
          userCode: drafts.get(currentLanguage) ?? "",
        },
      });

      handleJudgeResult(result, "JudgeApp 正式提交");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "提交到 JudgeApp 失败。";

      renderVerdict("RE", {
        title: "JudgeApp 提交失败",
        copy: message,
      });
      renderResults([
        {
          label: "JudgeApp 提交",
          verdict: "RE",
          durationMs: 0,
          errorMessage: message,
        },
      ]);
      recordResult("RE", "JudgeApp 正式提交失败", "本地判题 App");
      setStatus("JudgeApp 提交失败。");
    } finally {
      setBusy(false);
      drafts.set(currentLanguage, editor.value);
      persistDraftState();
    }
  };

  const handleJudgeResult = (result: JudgeSubmitResult, label = "JudgeApp") => {
    const verdictValue: Verdict = result.verdict;

    if (verdictValue === "AC") {
      renderVerdict("AC");
      results.hidden = true;
      results.innerHTML = "";
      recordResult("AC", `${label} 返回 AC`, "本地判题 App");
      setStatus(`${label} 返回：AC。`);
      return;
    }

    renderVerdict(verdictValue, {
      title: getJudgeVerdictTitle(verdictValue, result.sampleIndex),
      copy: result.message,
    });
    renderResults([
      {
        label:
          typeof result.sampleIndex === "number"
            ? `Case ${result.sampleIndex}`
            : label,
        verdict: verdictValue,
        durationMs: result.durationMs,
        expectedOutput: result.expectedOutput,
        actualOutput: result.actualOutput,
        stderr: result.stderr,
        errorMessage: result.message,
      },
    ]);
    recordResult(
      verdictValue,
      `${label} 返回 ${verdictValue}`,
      "本地判题 App"
    );
    setStatus(`${label} 返回：${verdictValue}。`);
  };

  languageSelect.addEventListener("change", () => {
    drafts.set(currentLanguage, editor.value);
    persistDraftState();
    updateEditorForLanguage(languageSelect.value as SupportedLanguage);
  });

  editor.addEventListener("input", () => {
    drafts.set(currentLanguage, editor.value);
    persistDraftState();
    if (!busy) setStatus("已自动保存当前函数草稿。");
  });

  restoreButton.addEventListener("click", restoreStarterCode);

  runButton.addEventListener("click", async () => {
    drafts.set(currentLanguage, editor.value);
    persistDraftState();

    if (currentMode === "agent") {
      await runSamplesWithJudgeApp();
      return;
    }

    await runInBrowser();
  });

  submitButton.addEventListener("click", async () => {
    drafts.set(currentLanguage, editor.value);
    persistDraftState();
    await submitWithJudgeApp();
  });

  updateEditorForLanguage(currentLanguage);
  clearRunOutput();
  syncUi();
  setStatus("正在检测 JudgeApp，并预热零安装运行环境…");

  void refreshJudgeHealth();

  runner
    .warmup()
    .then(() => {
      if (currentMode === "browser" && currentLanguage === "python") {
        setStatus("Python 运行时预热完成，可以直接运行样例。");
      }
    })
    .catch(() => {
      if (currentMode === "browser") {
        setStatus("Pyodide 预热失败，运行样例时会再次尝试加载。");
      }
    });
}

function getJudgeVerdictTitle(verdict: Verdict, sampleIndex?: number) {
  if (verdict === "CE") return "JudgeApp 返回编译错误";
  if (verdict === "TLE") return "JudgeApp 返回超时";
  if (verdict === "WA") {
    return typeof sampleIndex === "number"
      ? `第 ${sampleIndex} 个测试未通过`
      : "JudgeApp 返回答案错误";
  }
  if (verdict === "RE") return "JudgeApp 返回运行错误";
  return "JudgeApp 返回未知结果";
}

function parsePayload(value: string | undefined) {
  if (!value) return null;

  try {
    const parsed = JSON.parse(value) as Partial<FunctionQuestionPayload>;

    if (!Array.isArray(parsed.languages) || parsed.languages.length === 0) {
      return null;
    }

    if (
      parsed.defaultLanguage !== "python" &&
      parsed.defaultLanguage !== "c" &&
      parsed.defaultLanguage !== "cpp"
    ) {
      return null;
    }

    if (!Array.isArray(parsed.samples)) return null;
    if (typeof parsed.timeLimitMs !== "number") return null;

    return {
      id: typeof parsed.id === "string" ? parsed.id : "function-question",
      languages: parsed.languages.filter(
        (item): item is SupportedLanguage =>
          item === "python" || item === "c" || item === "cpp"
      ),
      defaultLanguage: parsed.defaultLanguage,
      timeLimitMs: parsed.timeLimitMs,
      visibleTemplate: (parsed.visibleTemplate ?? {}) as Partial<
        Record<SupportedLanguage, string>
      >,
      hiddenPrefix: (parsed.hiddenPrefix ?? {}) as Partial<
        Record<SupportedLanguage, string>
      >,
      hiddenSuffix: (parsed.hiddenSuffix ?? {}) as Partial<
        Record<SupportedLanguage, string>
      >,
      samples: parsed.samples.filter(
        (item): item is FunctionSample =>
          typeof item === "object" &&
          item !== null &&
          typeof item.input === "string" &&
          typeof item.output === "string"
      ),
    } satisfies FunctionQuestionPayload;
  } catch {
    return null;
  }
}

function normalizeOutput(value: string) {
  return value
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map(line => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "");
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatBlock(value: string) {
  const normalized = value.trim().length > 0 ? value : "(空)";
  return escapeHtml(normalized);
}
