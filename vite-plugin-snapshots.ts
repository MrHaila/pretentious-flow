import fs from "node:fs";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import type { ServerResponse } from "node:http";
import { mintName } from "./src/snapshots/mint.js";

const SNAPSHOTS_DIR = path.resolve(import.meta.dirname, "snapshots");
const DEFAULTS_DIR = path.resolve(import.meta.dirname, "src/snapshots/defaults");
const DEFAULT_SNAPSHOT_NAME = "mannerist-mist";

/** Test seams: injectable dirs; production defaults to the repo layout. */
export interface SnapshotsPluginOptions {
  /** Snapshot JSON dir the middleware serves. */
  dir?: string;
  /** Bundled-defaults dir whose JSON basenames are the reserved names. */
  defaultsDir?: string;
}

interface SnapshotPayload {
  config: unknown;
  /** Overwrite target: save in place instead of minting. */
  name?: string;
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

function snapshotNames(dir: string): string[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -".json".length))
    .sort();
}

function writeDefaultSnapshot(dir: string): void {
  const file = path.join(dir, `${DEFAULT_SNAPSHOT_NAME}.json`);
  if (fs.existsSync(file)) return;
  const config = JSON.parse(
    fs.readFileSync(path.resolve(import.meta.dirname, "src/config/default-snapshot.json"), "utf8"),
  ) as unknown;
  const snapshot = { name: DEFAULT_SNAPSHOT_NAME, createdAt: new Date().toISOString(), config };
  fs.writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`);
}

/**
 * Reserved names every dev mint must re-roll past: the bundled defaults.
 * Node-side twin of defaults.ts's glob import — a file's basename is its name.
 */
function reservedNames(defaultsDir: string): Set<string> {
  return new Set(snapshotNames(defaultsDir));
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
 * POST /api/snapshots → save (mints a fresh two-word name through the shared
 * mint module; a name in the body overwrites that Snapshot in place).
 * Seeds a default snapshot on first run.
 */
export function snapshotsPlugin(options: SnapshotsPluginOptions = {}): Plugin {
  const snapshotsDir = options.dir ?? SNAPSHOTS_DIR;
  return {
    name: "pretentious-flow:snapshots",
    configureServer(server) {
      fs.mkdirSync(snapshotsDir, { recursive: true });
      writeDefaultSnapshot(snapshotsDir);
      const reserved = reservedNames(options.defaultsDir ?? DEFAULTS_DIR);
      server.middlewares.use("/api/snapshots", (req, res, next) => {
        void (async () => {
          const url = new URL(req.url ?? "/", "http://localhost");
          const name = url.pathname.replace(/^\/+/, "").replace(/\.json$/, "");
          if (req.method === "GET" && !name) {
            send(res, 200, snapshotNames(snapshotsDir));
            return;
          }
          if (req.method === "GET") {
            const file = path.join(snapshotsDir, `${name}.json`);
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
            if (typeof payload.name === "string" && payload.name) {
              // overwrite: upsert under the given name (name == seed)
              const saveName = sanitizeName(payload.name);
              const snapshot = {
                name: saveName,
                createdAt: new Date().toISOString(),
                config: { ...config, seed: saveName },
              };
              fs.writeFileSync(
                path.join(snapshotsDir, `${saveName}.json`),
                `${JSON.stringify(snapshot, null, 2)}\n`,
              );
              send(res, 200, { name: saveName });
              return;
            }
            // a save mints through the shared mint module: taken = a file in
            // this dir OR a bundled default (reserved) — identical rolls
            // reroll, only pathological collisions fall back to suffixes
            const saveName = mintName({
              isTaken: (candidate) =>
                fs.existsSync(path.join(snapshotsDir, `${candidate}.json`)) ||
                reserved.has(candidate),
            });
            const snapshot = {
              name: saveName,
              createdAt: new Date().toISOString(),
              config: { ...config, seed: saveName },
            };
            fs.writeFileSync(
              path.join(snapshotsDir, `${saveName}.json`),
              `${JSON.stringify(snapshot, null, 2)}\n`,
            );
            send(res, 200, { name: saveName });
            return;
          }
          next();
        })().catch((err: unknown) => send(res, 500, { error: String(err) }));
      });
    },
  };
}
