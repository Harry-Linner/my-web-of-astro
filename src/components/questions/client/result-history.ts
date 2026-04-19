import {
  loadQuestionState,
  saveQuestionState,
} from "./storage";

export type RuntimeHistoryEntry = {
  verdict: string;
  summary: string;
  mode: string;
  language?: string;
  timestamp: string;
};

type RuntimeSnapshot = {
  resultText?: string;
  resultState?: string;
  warningText?: string | null;
};

type RuntimePanelOptions = {
  questionId: string;
};

const HISTORY_KEY = "history";
const SNAPSHOT_KEY = "runtime";
const HISTORY_LIMIT = 8;

export function createRuntimePanel(
  root: HTMLElement,
  options: RuntimePanelOptions
) {
  const resultNode = root.querySelector<HTMLElement>("[data-runtime-result]");
  const warningNode = root.querySelector<HTMLElement>("[data-runtime-warning]");
  const historyWrap = root.querySelector<HTMLElement>("[data-runtime-history]");
  const historyList = root.querySelector<HTMLElement>("[data-runtime-history-list]");
  const historyToggle = root.querySelector<HTMLButtonElement>(
    "[data-runtime-history-toggle]"
  );

  let snapshot: RuntimeSnapshot =
    loadQuestionState<RuntimeSnapshot>(options.questionId, SNAPSHOT_KEY) ?? {};
  let history =
    loadQuestionState<RuntimeHistoryEntry[]>(options.questionId, HISTORY_KEY) ?? [];
  let historyExpanded = false;

  const persistSnapshot = () => {
    saveQuestionState(options.questionId, SNAPSHOT_KEY, snapshot);
  };

  const renderHistory = () => {
    if (!historyWrap || !historyList || !historyToggle) return;

    const previousHistory = history.slice(1);

    if (previousHistory.length === 0) {
      historyWrap.hidden = true;
      historyList.innerHTML = "";
      historyToggle.hidden = true;
      historyToggle.textContent = "展示之前结果";
      return;
    }

    historyToggle.hidden = false;
    historyToggle.textContent = historyExpanded
      ? "隐藏之前结果"
      : `展示之前结果（${previousHistory.length}）`;
    historyWrap.hidden = !historyExpanded;

    historyList.innerHTML = previousHistory
      .map(
        entry => `
          <li class="question-runtime__history-item">
            <span class="question-runtime__history-chip" data-state="${escapeHtml(
              normalizeVerdict(entry.verdict)
            )}">${escapeHtml(entry.verdict)}</span>
            <div class="question-runtime__history-copy">
              <p>${escapeHtml(entry.summary)}</p>
              <p>${escapeHtml(entry.mode)}${
                entry.language ? ` · ${escapeHtml(entry.language)}` : ""
              } · ${escapeHtml(formatTimestamp(entry.timestamp))}</p>
            </div>
          </li>
        `
      )
      .join("");
  };

  const applySnapshot = () => {
    if (resultNode && snapshot.resultText) {
      resultNode.textContent = snapshot.resultText;
      resultNode.dataset.state = snapshot.resultState ?? "idle";
    }
    if (warningNode) {
      if (snapshot.warningText) {
        warningNode.hidden = false;
        warningNode.textContent = snapshot.warningText;
      } else {
        warningNode.hidden = true;
        warningNode.textContent = "";
      }
    }
  };

  const setResult = (text: string, state = "idle") => {
    snapshot.resultText = text;
    snapshot.resultState = state;
    if (resultNode) {
      resultNode.textContent = text;
      resultNode.dataset.state = state;
    }
    persistSnapshot();
  };

  const setWarning = (text?: string | null) => {
    snapshot.warningText = text ?? null;
    if (warningNode) {
      if (text) {
        warningNode.hidden = false;
        warningNode.textContent = text;
      } else {
        warningNode.hidden = true;
        warningNode.textContent = "";
      }
    }
    persistSnapshot();
  };

  const pushHistory = (entry: Omit<RuntimeHistoryEntry, "timestamp">) => {
    history = [
      {
        ...entry,
        timestamp: new Date().toISOString(),
      },
      ...history,
    ].slice(0, HISTORY_LIMIT);

    saveQuestionState(options.questionId, HISTORY_KEY, history);
    renderHistory();
  };

  applySnapshot();
  historyToggle?.addEventListener("click", () => {
    historyExpanded = !historyExpanded;
    renderHistory();
  });
  renderHistory();

  return {
    setResult,
    setWarning,
    pushHistory,
    getHistory: () => history,
  };
}

function normalizeVerdict(value: string) {
  return value.toUpperCase();
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", {
    hour12: false,
  });
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
