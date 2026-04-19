export type RunMode = "browser" | "agent";
export type HealthStatus = "checking" | "online" | "offline";

type Options = {
  initialMode?: RunMode;
  onModeChange?: (mode: RunMode) => void;
  onRefresh?: () => void;
};

export function createModeSwitch(root: HTMLElement, options: Options = {}) {
  const switchRoot = root.querySelector<HTMLElement>("[data-mode-switch]");
  const tabs = Array.from(
    root.querySelectorAll<HTMLButtonElement>("[data-mode-value]")
  );
  const refreshButton = root.querySelector<HTMLButtonElement>("[data-mode-refresh]");
  const healthBadge = root.querySelector<HTMLElement>("[data-mode-health]");

  let currentMode: RunMode = options.initialMode ?? "browser";

  const syncTabs = () => {
    tabs.forEach(tab => {
      const isActive = tab.dataset.modeValue === currentMode;
      tab.dataset.active = String(isActive);
      tab.setAttribute("aria-pressed", String(isActive));
    });

    if (switchRoot) {
      switchRoot.dataset.mode = currentMode;
    }
  };

  const setMode = (mode: RunMode, emit = true) => {
    currentMode = mode;
    syncTabs();

    if (emit) {
      options.onModeChange?.(mode);
    }
  };

  const setBusy = (busy: boolean) => {
    tabs.forEach(tab => {
      tab.disabled = busy;
    });

    if (refreshButton) {
      refreshButton.disabled = busy;
    }
  };

  const setHealth = (status: HealthStatus, message: string) => {
    if (!healthBadge) return;

    healthBadge.dataset.state = status;
    healthBadge.textContent = message;
  };

  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      const mode = tab.dataset.modeValue;
      if (mode === "browser" || mode === "agent") {
        setMode(mode);
      }
    });
  });

  refreshButton?.addEventListener("click", () => {
    options.onRefresh?.();
  });

  syncTabs();

  return {
    getMode: () => currentMode,
    setMode,
    setBusy,
    setHealth,
  };
}
