type WarmupRequest = {
  id: number;
  kind: "warmup";
};

type RunRequest = {
  id: number;
  kind: "run";
  code: string;
  input: string;
};

type WorkerRequest = WarmupRequest | RunRequest;

type WorkerResponse =
  | {
      id: number;
      kind: "warmup";
      ok: true;
    }
  | {
      id: number;
      kind: "run";
      ok: true;
      stdout: string;
      stderr: string;
      durationMs: number;
    }
  | {
      id: number;
      kind: "warmup" | "run";
      ok: false;
      error: string;
      stdout?: string;
      stderr?: string;
      durationMs?: number;
    };

type PyodideRuntime = {
  setStdin: (options?: unknown) => void;
  setStdout: (options?: unknown) => void;
  setStderr: (options?: unknown) => void;
  loadPackagesFromImports: (code: string) => Promise<void>;
  runPythonAsync: (
    code: string,
    options?: {
      globals?: unknown;
    }
  ) => Promise<unknown>;
  globals: {
    get: (name: string) => {
      (): {
        set: (key: string, value: unknown) => void;
        destroy?: () => void;
      };
      destroy?: () => void;
    };
  };
};

const PYODIDE_BASE_URL = "https://cdn.jsdelivr.net/pyodide/v0.29.3/full/";
const PYODIDE_MODULE_URL = `${PYODIDE_BASE_URL}pyodide.mjs`;

let pyodidePromise: Promise<PyodideRuntime> | null = null;

self.addEventListener("message", async event => {
  const message = event.data as WorkerRequest;

  if (message.kind === "warmup") {
    await handleWarmup(message.id);
    return;
  }

  await handleRun(message);
});

async function handleWarmup(id: number) {
  try {
    await getPyodide();
    postMessage({
      id,
      kind: "warmup",
      ok: true,
    } satisfies WorkerResponse);
  } catch (error) {
    postMessage({
      id,
      kind: "warmup",
      ok: false,
      error: formatError(error),
    } satisfies WorkerResponse);
  }
}

async function handleRun(message: RunRequest) {
  let stdout = "";
  let stderr = "";
  let durationMs = 0;

  try {
    const pyodide = await getPyodide();
    const startTime = performance.now();
    let inputConsumed = false;

    pyodide.setStdin({
      stdin: () => {
        if (inputConsumed) return null;

        inputConsumed = true;
        return message.input;
      },
    });

    pyodide.setStdout({
      batched: (value: string) => {
        stdout += `${value}\n`;
      },
    });

    pyodide.setStderr({
      batched: (value: string) => {
        stderr += `${value}\n`;
      },
    });

    await pyodide.loadPackagesFromImports(message.code);

    const dictFactory = pyodide.globals.get("dict");
    const globals = dictFactory();
    globals.set("__name__", "__main__");

    try {
      await pyodide.runPythonAsync(message.code, { globals });
    } finally {
      globals.destroy?.();
      dictFactory.destroy?.();
      pyodide.setStdin();
      pyodide.setStdout();
      pyodide.setStderr();
      durationMs = Math.round(performance.now() - startTime);
    }

    postMessage({
      id: message.id,
      kind: "run",
      ok: true,
      stdout: stdout.replace(/\r\n/g, "\n"),
      stderr: stderr.replace(/\r\n/g, "\n"),
      durationMs,
    } satisfies WorkerResponse);
  } catch (error) {
    postMessage({
      id: message.id,
      kind: "run",
      ok: false,
      error: formatError(error),
      stdout: stdout.replace(/\r\n/g, "\n"),
      stderr: stderr.replace(/\r\n/g, "\n"),
      durationMs,
    } satisfies WorkerResponse);
  }
}

async function getPyodide() {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const pyodideModule = (await import(
        /* @vite-ignore */ PYODIDE_MODULE_URL
      )) as {
        loadPyodide: (options: { indexURL: string }) => Promise<PyodideRuntime>;
      };

      return pyodideModule.loadPyodide({
        indexURL: PYODIDE_BASE_URL,
      });
    })();
  }

  return pyodidePromise;
}

function formatError(error: unknown) {
  if (error instanceof Error) return error.message;
  return String(error);
}
