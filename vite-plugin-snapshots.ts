import fs from "node:fs";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import type { ServerResponse } from "node:http";
import { randomName } from "./src/lib/names.js";

const SNAPSHOTS_DIR = path.resolve(import.meta.dirname, "snapshots");
const DEFAULT_SNAPSHOT_NAME = "first-light";

interface SnapshotPayload {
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
 * A Snapshot's name is its seed. Sanitize to a filename-safe form.
 */
function sanitizeName(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/**
 * Dev-server middleware exposing Snapshots as JSON files under `snapshots/`.
 * GET /api/snapshots → names; GET /api/snapshots/:name → snapshot;
 * POST /api/snapshots → save (mints a fresh two-word name);
 * PUT /api/snapshots/:name {name} → rename (name is the seed).
 * Seeds a default snapshot on first run.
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
            const config = payload.config as { seed?: string } | undefined;
            // a save mints a fresh pretentious name; a taken name rerolls,
            // and only pathological collisions fall back to number suffixes
            let base = sanitizeName(randomName());
            for (let i = 0; i < 8 && fs.existsSync(path.join(SNAPSHOTS_DIR, `${base}.json`)); i++) {
              base = sanitizeName(randomName());
            }
            let saveName = base;
            let file = path.join(SNAPSHOTS_DIR, `${saveName}.json`);
            for (let i = 2; fs.existsSync(file); i++) {
              saveName = `${base}-${i}`;
              file = path.join(SNAPSHOTS_DIR, `${saveName}.json`);
            }
            // name == seed: keep the stored seed in sync with any sanitizing
            const snapshot = {
              name: saveName,
              createdAt: new Date().toISOString(),
              config: { ...config, seed: saveName },
            };
            fs.writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`);
            send(res, 200, { name: saveName });
            return;
          }
          if (req.method === "PUT" && name) {
            const body = JSON.parse(await readBody(req)) as { name?: string };
            const newName = sanitizeName(String(body.name ?? ""));
            if (!newName) {
              send(res, 400, { error: "invalid name" });
              return;
            }
            const oldFile = path.join(SNAPSHOTS_DIR, `${name}.json`);
            if (!fs.existsSync(oldFile)) {
              send(res, 404, { error: "not found" });
              return;
            }
            if (newName !== name) {
              const newFile = path.join(SNAPSHOTS_DIR, `${newName}.json`);
              if (fs.existsSync(newFile)) {
                send(res, 409, { error: "name already taken" });
                return;
              }
              const snapshot = JSON.parse(fs.readFileSync(oldFile, "utf8"));
              snapshot.name = newName;
              snapshot.config.seed = newName;
              fs.writeFileSync(newFile, `${JSON.stringify(snapshot, null, 2)}\n`);
              fs.unlinkSync(oldFile);
            }
            send(res, 200, { name: newName });
            return;
          }
          next();
        })().catch((err: unknown) => send(res, 500, { error: String(err) }));
      });
    },
  };
}
