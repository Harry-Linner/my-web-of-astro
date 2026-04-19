import { createRuntimePanel } from "./result-history";
import {
  loadQuestionState,
  removeQuestionState,
  saveQuestionState,
} from "./storage";

type ChoiceMode = "single" | "multiple";

type ChoicePayload = {
  id: string;
  mode: ChoiceMode;
  correctOptionIds: string[];
  hasExplanation: boolean;
};

type PersistedChoiceState = {
  selectedIds: string[];
  submitted: boolean;
  submittedAt?: string;
};

const SETUP_FLAG = "__questionJudgeChoiceSetup";
const STATE_KEY = "choice-answer";

export function setupChoiceQuestions() {
  const win = window as typeof window & {
    __questionJudgeChoiceSetup?: boolean;
  };

  if (!win[SETUP_FLAG]) {
    win[SETUP_FLAG] = true;
    document.addEventListener("astro:page-load", initChoiceQuestions);
  }

  initChoiceQuestions();
}

function initChoiceQuestions() {
  document
    .querySelectorAll<HTMLElement>("[data-choice-question]")
    .forEach(root => {
      if (root.dataset.choiceMounted === "true") return;

      root.dataset.choiceMounted = "true";
      mountChoiceQuestion(root);
    });
}

function mountChoiceQuestion(root: HTMLElement) {
  const payload = parsePayload(root.dataset.payload);
  if (!payload) return;

  const form = root.querySelector<HTMLFormElement>("[data-choice-form]");
  const submitButton = root.querySelector<HTMLButtonElement>(
    "[data-choice-submit]"
  );
  const resetButton = root.querySelector<HTMLButtonElement>("[data-choice-reset]");
  const feedback = root.querySelector<HTMLElement>("[data-choice-feedback]");
  const explanationPanel = root.querySelector<HTMLElement>(
    "[data-choice-explanation-panel]"
  );
  const stateText = root.querySelector<HTMLElement>("[data-choice-state]");
  const optionCards = Array.from(
    root.querySelectorAll<HTMLElement>("[data-choice-option]")
  );
  const inputs = Array.from(
    root.querySelectorAll<HTMLInputElement>("[data-choice-input]")
  );

  if (!form || !submitButton || !resetButton || !feedback || !stateText) return;

  const runtime = createRuntimePanel(root, { questionId: payload.id });
  const correctSet = new Set(payload.correctOptionIds);


  const getSelectedIds = () =>
    inputs.filter(input => input.checked).map(input => input.value);

  const setSelectedIds = (selectedIds: string[]) => {
    const selectedSet = new Set(selectedIds);
    inputs.forEach(input => {
      input.checked = selectedSet.has(input.value);
    });
  };

  const readState = () =>
    loadQuestionState<PersistedChoiceState>(payload.id, STATE_KEY);

  const saveState = (state: PersistedChoiceState | null) => {
    if (!state) {
      removeQuestionState(payload.id, STATE_KEY);
      return;
    }

    saveQuestionState(payload.id, STATE_KEY, state);
  };

  const formatOptionIds = (optionIds: string[]) =>
    optionIds.length > 0 ? optionIds.join("、") : "未作答";

  const isCorrectAnswer = (selectedIds: string[]) =>
    selectedIds.length === correctSet.size &&
    selectedIds.every(optionId => correctSet.has(optionId));

  const resetOptionStates = () => {
    optionCards.forEach(card => {
      card.classList.remove("is-selected", "is-correct", "is-wrong", "is-missed");
    });
  };

  const applyOptionStates = (selectedIds: string[], submitted: boolean) => {
    const selectedSet = new Set(selectedIds);
    resetOptionStates();

    optionCards.forEach(card => {
      const optionId = card.dataset.optionId ?? "";
      const selected = selectedSet.has(optionId);
      const correct = correctSet.has(optionId);

      if (selected) card.classList.add("is-selected");
      if (!submitted) return;

      if (selected && correct) card.classList.add("is-correct");
      if (selected && !correct) card.classList.add("is-wrong");
      if (!selected && correct) card.classList.add("is-missed");
    });
  };

  const syncActionState = (selectedIds: string[]) => {
    submitButton.disabled = selectedIds.length === 0;
  };

  const hideExplanation = () => {
    if (explanationPanel) explanationPanel.hidden = true;
  };

  const showExplanation = () => {
    if (explanationPanel) explanationPanel.hidden = false;
  };

  const renderDraftState = (selectedIds: string[]) => {
    root.dataset.result = "draft";
    feedback.hidden = true;
    feedback.textContent = "";
    feedback.dataset.state = "";
    hideExplanation();
    applyOptionStates(selectedIds, false);
    syncActionState(selectedIds);
    runtime.setWarning(null);
    runtime.setResult("最近结果：未提交", "idle");

    if (selectedIds.length > 0) {
      stateText.textContent = "已自动保存当前选择，点击“提交答案”即可判题。";
      return;
    }

    stateText.textContent =
      payload.mode === "multiple"
        ? "多选题支持自动保存；请至少选择一个答案后提交。"
        : "单选题支持自动保存；请选择一个答案后提交。";
  };

  const renderValidationState = () => {
    root.dataset.result = "warning";
    feedback.hidden = false;
    feedback.dataset.state = "warning";
    feedback.textContent =
      payload.mode === "multiple"
        ? "请至少选择一个选项后再提交。"
        : "请选择一个选项后再提交。";
    runtime.setWarning("请先选择答案再提交。");
    syncActionState([]);
  };

  const renderSubmittedState = (
    selectedIds: string[],
    options: { recordHistory?: boolean } = {}
  ) => {
    const correct = isCorrectAnswer(selectedIds);
    const correctAnswerText = formatOptionIds([...correctSet]);
    const selectedAnswerText = formatOptionIds(selectedIds);

    root.dataset.result = correct ? "success" : "error";
    feedback.hidden = false;
    feedback.dataset.state = correct ? "success" : "error";
    feedback.textContent = correct
      ? `回答正确。你的答案：${selectedAnswerText}。`
      : `回答不正确。你的答案：${selectedAnswerText}；正确答案：${correctAnswerText}。`;

    applyOptionStates(selectedIds, true);
    showExplanation();
    syncActionState(selectedIds);
    stateText.textContent = "";
    runtime.setWarning(null);
    runtime.setResult(`最近结果：${correct ? "AC" : "WA"}`, correct ? "success" : "error");

    if (options.recordHistory !== false) {
      runtime.pushHistory({
        verdict: correct ? "AC" : "WA",
        summary: correct ? "浏览器判题通过" : "浏览器判题未通过",
        mode: "浏览器判题",
      });
    }
  };

  const submitCurrentAnswer = () => {
    const selectedIds = getSelectedIds();
    if (selectedIds.length === 0) {
      renderValidationState();
      return;
    }

    saveState({
      selectedIds,
      submitted: true,
      submittedAt: new Date().toISOString(),
    });

    renderSubmittedState(selectedIds, { recordHistory: true });
  };

  const resetCurrentAnswer = () => {
    form.reset();
    saveState(null);
    renderDraftState([]);
  };

  form.addEventListener("change", () => {
    const selectedIds = getSelectedIds();

    if (selectedIds.length === 0) {
      saveState(null);
      renderDraftState([]);
      return;
    }

    saveState({
      selectedIds,
      submitted: false,
    });

    renderDraftState(selectedIds);
  });

  submitButton.addEventListener("click", submitCurrentAnswer);
  resetButton.addEventListener("click", resetCurrentAnswer);

  const savedState = readState();
  if (savedState) {
    setSelectedIds(savedState.selectedIds);

    if (savedState.submitted) {
      renderSubmittedState(savedState.selectedIds, { recordHistory: false });
    } else {
      renderDraftState(savedState.selectedIds);
    }
    return;
  }

  renderDraftState([]);
}

function parsePayload(value: string | undefined) {
  if (!value) return null;

  try {
    const parsed = JSON.parse(value) as Partial<ChoicePayload>;

    if (typeof parsed.id !== "string") return null;
    if (parsed.mode !== "single" && parsed.mode !== "multiple") return null;
    if (!Array.isArray(parsed.correctOptionIds)) return null;
    if (typeof parsed.hasExplanation !== "boolean") return null;

    return {
      id: parsed.id,
      mode: parsed.mode,
      correctOptionIds: parsed.correctOptionIds.filter(
        (item): item is string => typeof item === "string"
      ),
      hasExplanation: parsed.hasExplanation,
    } satisfies ChoicePayload;
  } catch {
    return null;
  }
}
