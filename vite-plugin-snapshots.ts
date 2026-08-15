import fs from "node:fs";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import type { ServerResponse } from "node:http";

const SNAPSHOTS_DIR = path.resolve(import.meta.dirname, "snapshots");
const DEFAULT_SNAPSHOT_NAME = "first-light";

interface SnapshotPayload {
  name?: string;
  createdAt?: string;
  config: unknown;
}

function readBody(req: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

function snapshotNames(): string[] {
  return fs
    .readdirSync(SNAPSHOTS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -".json".length))
    .sort();
}

function writeDefaultSnapshot(): void {
  const file = path.join(SNAPSHOTS_DIR, `${DEFAULT_SNAPSHOT_NAME}.json`);
  if (fs.existsSync(file)) return;
  const config = JSON.parse(
    fs.readFileSync(path.resolve(import.meta.dirname, "src/config/default-snapshot.json"), "utf8"),
  ) as unknown;
  const snapshot = { name: DEFAULT_SNAPSHOT_NAME, createdAt: new Date().toISOString(), config };
  fs.writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`);
}

/**
 * Dev-server middleware exposing Snapshots as JSON files under `snapshots/`.
 * GET /api/snapshots → names; GET /api/snapshots/:name → snapshot;
 * POST /api/snapshots → save. Seeds a default snapshot on first run.
 */
export function snapshotsPlugin(): Plugin {
  return {
    name: "pretentious-flow:snapshots",
    configureServer(server) {
      fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
      writeDefaultSnapshot();
      server.middlewares.use("/api/snapshots", (req, res, next) => {
        void (async () => {
          const url = new URL(req.url ?? "/", "http://localhost");
          const name = url.pathname.replace(/^\/+/, "").replace(/\.json$/, "");
          if (req.method === "GET" && !name) {
            send(res, 200, snapshotNames());
            return;
          }
          if (req.method === "GET") {
            const file = path.join(SNAPSHOTS_DIR, `${name}.json`);
            if (!name || !fs.existsSync(file)) {
              send(res, 404, { error: "not found" });
              return;
            }
            send(res, 200, JSON.parse(fs.readFileSync(file, "utf8")));
            return;
          }
          if (req.method === "POST") {
            const payload = JSON.parse(await readBody(req)) as SnapshotPayload;
            const stamp = new Date().toISOString().replace(/[:.]/g, "-");
            const saveName = payload.name ?? `snap-${stamp}`;
            const file = path.join(SNAPSHOTS_DIR, `${saveName}.json`);
            const snapshot = {
              name: saveName,
              createdAt: payload.createdAt ?? new Date().toISOString(),
              config: payload.config,
            };
            fs.writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`);
            send(res, 200, { name: saveName });
            return;
          }
          next();
        })().catch((err: unknown) => send(res, 500, { error: String(err) }));
      });
    },
  };
}
