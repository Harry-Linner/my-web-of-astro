export type PythonExecutionRequest = {
  code: string;
  input: string;
  timeLimitMs: number;
};

export type PythonExecutionResult = {
  stdout: string;
  stderr: string;
  durationMs: number;
};

type WorkerRequest =
  | {
      id: number;
      kind: "warmup";
    }
  | {
      id: number;
      kind: "run";
      code: string;
      input: string;
    };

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

type PendingRequest = {
  resolve: (value: WorkerResponse) => void;
  reject: (reason?: unknown) => void;
  timeoutId: number;
};

type RunnerErrorCode = "TIMEOUT" | "RUNTIME" | "WORKER";

export class PythonRunnerError extends Error {
  code: RunnerErrorCode;
  details?: Partial<PythonExecutionResult>;

  constructor(
    code: RunnerErrorCode,
    message: string,
    details?: Partial<PythonExecutionResult>
  ) {
    super(message);
    this.name = "PythonRunnerError";
    this.code = code;
    this.details = details;
  }
}

class PythonRunner {
  private worker = this.createWorker();
  private nextId = 0;
  private pending = new Map<number, PendingRequest>();
  private queue = Promise.resolve();
  private ready = false;
  private readyPromise: Promise<void> | null = null;

  warmup() {
    if (this.ready) return Promise.resolve();
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = this.request(
      {
        id: this.getNextId(),
        kind: "warmup",
      },
      30000
    )
      .then(response => {
        if (!response.ok) {
          throw new PythonRunnerError("WORKER", response.error);
        }

        this.ready = true;
      })
      .catch(error => {
        this.readyPromise = null;
        throw error;
      });

    return this.readyPromise;
  }

  run(request: PythonExecutionRequest) {
    const runTask = this.queue
      .catch(() => undefined)
      .then(async () => {
        await this.warmup();

        const response = await this.request(
          {
            id: this.getNextId(),
            kind: "run",
            code: request.code,
            input: request.input,
          },
          request.timeLimitMs
        );

        if (!response.ok) {
          throw new PythonRunnerError("RUNTIME", response.error, {
            stdout: response.stdout,
            stderr: response.stderr,
            durationMs: response.durationMs,
          });
        }

        if (response.kind !== "run") {
          throw new PythonRunnerError(
            "WORKER",
            "Python 运行时返回了无效的执行结果。"
          );
        }

        return {
          stdout: response.stdout,
          stderr: response.stderr,
          durationMs: response.durationMs,
        } satisfies PythonExecutionResult;
      });

    this.queue = runTask.then(
      () => undefined,
      () => undefined
    );

    return runTask;
  }

  private request(message: WorkerRequest, timeoutMs: number) {
    return new Promise<WorkerResponse>((resolve, reject) => {
      const timeoutId = window.setTimeout(() => {
        this.pending.delete(message.id);
        this.restartWorker();
        reject(
          new PythonRunnerError(
            "TIMEOUT",
            `执行超时：超过 ${timeoutMs} ms。`
          )
        );
      }, timeoutMs);

      this.pending.set(message.id, {
        resolve,
        reject,
        timeoutId,
      });

      this.worker.postMessage(message);
    });
  }

  private createWorker() {
    const worker = new Worker(new URL("./python-worker.ts", import.meta.url), {
      type: "module",
    });

    worker.addEventListener("message", this.handleMessage);
    worker.addEventListener("error", this.handleWorkerError);

    return worker;
  }

  private restartWorker() {
    this.rejectAllPending(
      new PythonRunnerError("WORKER", "Python 运行时已重置，请重试。")
    );

    this.ready = false;
    this.readyPromise = null;

    this.worker.removeEventListener("message", this.handleMessage);
    this.worker.removeEventListener("error", this.handleWorkerError);
    this.worker.terminate();
    this.worker = this.createWorker();
  }

  private rejectAllPending(reason: unknown) {
    for (const [id, pending] of this.pending) {
      window.clearTimeout(pending.timeoutId);
      pending.reject(reason);
      this.pending.delete(id);
    }
  }

  private handleMessage = (event: MessageEvent<WorkerResponse>) => {
    const response = event.data;
    const pending = this.pending.get(response.id);

    if (!pending) return;

    window.clearTimeout(pending.timeoutId);
    this.pending.delete(response.id);
    pending.resolve(response);
  };

  private handleWorkerError = () => {
    this.restartWorker();
  };

  private getNextId() {
    this.nextId += 1;
    return this.nextId;
  }
}

let runner: PythonRunner | null = null;

export function getPythonRunner() {
  if (!runner) {
    runner = new PythonRunner();
  }

  return runner;
}
