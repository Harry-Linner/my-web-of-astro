const SETUP_FLAG = "__questionJudgePackSetup";

export function setupJudgePackPanels() {
  const win = window as typeof window & {
    __questionJudgePackSetup?: boolean;
  };

  if (!win[SETUP_FLAG]) {
    win[SETUP_FLAG] = true;
    document.addEventListener("astro:page-load", initJudgePackPanels);
  }

  initJudgePackPanels();
}

function initJudgePackPanels() {
  document
    .querySelectorAll<HTMLElement>("[data-judge-pack]")
    .forEach(root => {
      if (root.dataset.judgePackMounted === "true") return;

      root.dataset.judgePackMounted = "true";
      mountJudgePackPanel(root);
    });
}

function mountJudgePackPanel(root: HTMLElement) {
  const buttons = Array.from(
    root.querySelectorAll<HTMLButtonElement>("[data-pack-download]")
  );

  buttons.forEach(button => {
    button.addEventListener("click", () => {
      const inputPath = button.dataset.inputPath;
      const outputPath = button.dataset.outputPath;

      if (!inputPath || !outputPath) return;

      triggerDownload(inputPath);
      window.setTimeout(() => triggerDownload(outputPath), 60);
    });
  });
}

function triggerDownload(path: string) {
  const anchor = document.createElement("a");
  anchor.href = path;
  anchor.download = path.split("/").at(-1) ?? "";
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
