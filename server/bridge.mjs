import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const workerPath = join(root, "server", "worker.py");
const localPython = process.platform === "win32"
  ? join(root, ".venv", "Scripts", "python.exe")
  : join(root, ".venv", "bin", "python");
const python = process.env.INDO_PREDICT_PYTHON || (existsSync(localPython) ? localPython : "python");

export class InferenceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createBridge() {
  let worker;
  let sequence = 0;
  const pending = new Map();
  const unavailable = () => new InferenceError(503, "Layanan prediksi lokal belum tersedia.");
  function disconnect(child, error) {
    if (worker !== child) return;
    worker = undefined;
    for (const request of pending.values()) {
      clearTimeout(request.timeout);
      request.reject(error);
    }
    pending.clear();
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }

  function start() {
    const child = spawn(python, ["-u", workerPath], {
      cwd: root,
      env: { ...process.env, PYTHONIOENCODING: "utf-8", OMP_NUM_THREADS: "1", OPENBLAS_NUM_THREADS: "1", MKL_NUM_THREADS: "1" },
      stdio: ["pipe", "pipe", "inherit"],
      windowsHide: true,
    });
    worker = child;
    child.once("error", () => disconnect(child, unavailable()));
    child.once("exit", () => disconnect(child, unavailable()));
    child.stdin.on("error", () => disconnect(child, unavailable()));
    createInterface({ input: child.stdout }).on("line", (line) => {
      let response;
      try {
        response = JSON.parse(line);
      } catch {
        disconnect(child, unavailable());
        return;
      }
      const request = pending.get(response.id);
      if (!request) return;
      pending.delete(response.id);
      clearTimeout(request.timeout);
      if (response.error) request.reject(new InferenceError(response.status, response.error));
      else request.resolve(response.data);
    });
    return child;
  }

  return {
    query(task, action, payload) {
      if (pending.size >= 32) {
        return Promise.reject(new InferenceError(503, "Model sedang sibuk. Coba lagi sebentar."));
      }
      const child = worker || start();
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          disconnect(child, new InferenceError(504, "Model terlalu lama merespons. Coba lagi."));
        }, 30000);
        pending.set(id, { resolve, reject, timeout });
        child.stdin.write(JSON.stringify({ id, task, action, payload }) + "\n");
      });
    },
    close() {
      if (worker) disconnect(worker, unavailable());
    },
  };
}
