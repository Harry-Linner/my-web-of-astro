const BUSUANZI_SCRIPT_ID = "busuanzi-script";
const BUSUANZI_SRC =
  "https://busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js";
const COUNTER_SELECTOR = "[data-busuanzi-counter]";
const COUNTER_VALUE_SELECTOR = "#busuanzi_value_site_uv";
const LOAD_TIMEOUT_MS = 5000;

let busuanziObserver: MutationObserver | null = null;
let busuanziTimeoutId: number | null = null;

function getCounterRoot(): HTMLElement | null {
  return document.querySelector<HTMLElement>(COUNTER_SELECTOR);
}

function getCounterValue(): HTMLElement | null {
  return document.querySelector<HTMLElement>(COUNTER_VALUE_SELECTOR);
}

function clearBusuanziWatchers(): void {
  busuanziObserver?.disconnect();
  busuanziObserver = null;

  if (busuanziTimeoutId !== null) {
    window.clearTimeout(busuanziTimeoutId);
    busuanziTimeoutId = null;
  }
}

function hideCounter(): void {
  getCounterRoot()?.setAttribute("hidden", "");
}

function showCounter(): void {
  getCounterRoot()?.removeAttribute("hidden");
}

function hasValidCounterValue(value: string | null | undefined): boolean {
  const text = value?.trim() ?? "";
  return text !== "" && text !== "--" && /\d/.test(text);
}

function watchBusuanziCounter(): void {
  const counterRoot = getCounterRoot();
  const counterValue = getCounterValue();

  if (!counterRoot || !counterValue) {
    clearBusuanziWatchers();
    return;
  }

  const syncVisibility = () => {
    if (hasValidCounterValue(counterValue.textContent)) {
      showCounter();
      return;
    }

    hideCounter();
  };

  clearBusuanziWatchers();
  syncVisibility();

  busuanziObserver = new MutationObserver(syncVisibility);
  busuanziObserver.observe(counterValue, {
    characterData: true,
    childList: true,
    subtree: true,
  });

  busuanziTimeoutId = window.setTimeout(() => {
    hideCounter();
  }, LOAD_TIMEOUT_MS);
}

function reloadBusuanzi(): void {
  if (!getCounterRoot()) {
    clearBusuanziWatchers();
    return;
  }

  const counterValue = getCounterValue();
  if (counterValue) {
    counterValue.textContent = "--";
  }

  hideCounter();
  watchBusuanziCounter();
  document.getElementById(BUSUANZI_SCRIPT_ID)?.remove();

  const script = document.createElement("script");
  script.id = BUSUANZI_SCRIPT_ID;
  script.async = true;
  script.src = BUSUANZI_SRC;
  script.onerror = () => {
    hideCounter();
  };
  document.body.append(script);
}

reloadBusuanzi();
document.addEventListener("astro:page-load", reloadBusuanzi);
