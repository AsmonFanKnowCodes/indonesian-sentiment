import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createBridge, InferenceError } from "./bridge.mjs";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".png": "image/png", ".ttf": "font/ttf", ".woff2": "font/woff2",
};
const maxBytes = 24576;

function json(response, status, value, extra = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra,
  });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  if (request.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
    request.resume();
    throw new InferenceError(415, "Kirim input prediksi dalam format JSON.");
  }
  return new Promise((ok, fail) => {
    const chunks = [];
    let total = 0;
    request.on("data", (chunk) => {
      total += chunk.length;
      if (total <= maxBytes) chunks.push(chunk);
      else fail(new InferenceError(413, "Input prediksi terlalu panjang."));
    });
    request.on("error", fail);
    request.on("end", () => {
      if (total > maxBytes) return;
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
        ok(body);
      } catch {
        fail(new InferenceError(400, "Masukkan objek JSON yang valid."));
      }
    });
  });
}

async function staticFile(req, res, pathname) {
  if (["/", "/sentiment", "/sentiment/", "/benchmark", "/benchmark/"].includes(pathname)) pathname = "/index.html";
  const decoded = decodeURIComponent(pathname);
  if (decoded.includes("\\") || decoded.includes("\0") || decoded.includes(":")) {
    throw new InferenceError(400, "Alamat tidak valid.");
  }
  const root = await realpath(dist);
  const file = await realpath(resolve(root, "." + decoded));
  const rel = relative(root, file);
  if (isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep)) {
    throw new InferenceError(404, "Page not found.");
  }
  const type = types[extname(file).toLowerCase()];
  const size = await stat(file);
  if (!type || !size.isFile()) throw new InferenceError(404, "Page not found.");
  res.writeHead(200, {
    "Content-Type": type, "Content-Length": size.size,
    "Cache-Control": type.startsWith("text/html") ? "no-cache" : "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  });
  if (req.method === "HEAD") return res.end();
  const stream = createReadStream(file);
  stream.on("error", () => res.destroy());
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}

export function createPredictionServer() {
  const bridge = createBridge();
  const app = createServer({ requestTimeout: 15000 }, async (request, response) => {
    try {
      const { pathname } = new URL(request.url, "http://127.0.0.1");
      const api = /^\/api\/(sentiment)\/(meta|predict)$/.exec(pathname);
      if (api) {
        const [, task, action] = api;
        const method = action === "meta" ? "GET" : "POST";
        if (request.method !== method) {
          request.resume();
          return json(response, 405, { error: "Metode tersebut tidak tersedia." }, { Allow: method });
        }
        const body = action === "predict" ? await readJson(request) : undefined;
        const prediction = await bridge.query(task, action, body);
        return json(response, 200, prediction);
      }
      if (pathname.startsWith("/api/")) return json(response, 404, { error: "Endpoint prediksi tidak ditemukan." });
      if (!["GET", "HEAD"].includes(request.method)) {
        request.resume();
        return json(response, 405, { error: "Metode tersebut tidak tersedia." }, { Allow: "GET, HEAD" });
      }
      await staticFile(request, response, pathname);
    } catch (error) {
      if (response.headersSent) response.destroy();
      else if (error instanceof InferenceError) json(response, error.status, { error: error.message });
      else if (error instanceof URIError) json(response, 400, { error: "Alamat tidak valid." });
      else if (["ENOENT", "ENOTDIR"].includes(error.code)) json(response, 404, { error: "Page not found. Build the site with npm run build." });
      else json(response, 500, { error: "Server lokal mengalami kesalahan." });
    }
  });
  app.on("close", () => bridge.close());
  return app;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = createPredictionServer();
  const port = Number(process.env.PORT ?? 4431);
  const host = process.env.HOST ?? "127.0.0.1";
  app.listen(port, host, () => console.log("Indonesian Sentiment at http://" + host + ":" + port));
  process.on("SIGINT", () => app.close());
  process.on("SIGTERM", () => app.close());
}
