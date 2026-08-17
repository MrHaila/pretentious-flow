import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Connect, ViteDevServer } from "vite";
import type { ServerResponse } from "node:http";
import { ADJECTIVES, NOUNS } from "./src/lib/names.js";
import { snapshotsPlugin } from "./vite-plugin-snapshots.js";

/** Injected dirs: a throwaway snapshots dir plus a fake bundled-defaults dir. */
interface TestDirs {
  dir: string;
  defaultsDir: string;
}

function makeDirs(): TestDirs {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pf-mint-"));
  const dir = path.join(root, "snapshots");
  const defaultsDir = path.join(root, "defaults");
  fs.mkdirSync(dir);
  fs.mkdirSync(defaultsDir);
  return { dir, defaultsDir };
}

const dirsStack: TestDirs[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const { dir } of dirsStack.splice(0)) {
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  }
});

function freshDirs(): TestDirs {
  const dirs = makeDirs();
  dirsStack.push(dirs);
  return dirs;
}

/** Fake Connect request: method/url + a body delivered on the next microtask. */
function fakeReq(method: string, url: string, body?: string): Connect.IncomingMessage {
  const req = new EventEmitter() as unknown as Connect.IncomingMessage;
  req.method = method;
  req.url = url;
  queueMicrotask(() => {
    if (body !== undefined) req.emit("data", Buffer.from(body));
    req.emit("end");
  });
  return req;
}

/** Invoke the middleware; resolve with its status + parsed JSON on end(). */
function call(
  handler: Connect.NextHandleFunction,
  req: Connect.IncomingMessage,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 0,
      setHeader: () => undefined,
      end: (payload: string) => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(payload) });
        } catch (e) {
          reject(e);
        }
      },
    };
    handler(req, res as unknown as ServerResponse, () => reject(new Error("next() called")));
  });
}

/** Extract the mounted /api/snapshots middleware for direct invocation. */
function middleware(dirs: TestDirs): Connect.NextHandleFunction {
  let handler: Connect.NextHandleFunction | undefined;
  const server = {
    middlewares: {
      use: (_route: string, h: Connect.NextHandleFunction) => {
        handler = h;
      },
    },
  } as unknown as ViteDevServer;
  const plugin = snapshotsPlugin({ dir: dirs.dir, defaultsDir: dirs.defaultsDir });
  (plugin.configureServer as (server: ViteDevServer) => void)(server);
  if (!handler) throw new Error("middleware not registered");
  return handler;
}

async function postSave(dirs: TestDirs, payload: object = { config: {} }): Promise<string> {
  const { status, body } = await call(
    middleware(dirs),
    fakeReq("POST", "/", JSON.stringify(payload)),
  );
  expect(status).toBe(200);
  return (body as { name: string }).name;
}

/** Math.random()=0.5 picks the dictionary middle: deterministic second roll. */
function secondRoll(): string {
  const adjective = ADJECTIVES[Math.floor(0.5 * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(0.5 * NOUNS.length)];
  return `${adjective}-${noun}`;
}

/** Math.random() draws in order: two draws per two-word roll. */
function pinDraws(...draws: number[]): void {
  const spy = vi.spyOn(Math, "random");
  for (const draw of draws) spy.mockReturnValueOnce(draw);
}

describe("dev-server snapshot middleware minting", () => {
  it("mints a fresh two-word name; name == seed in the written file", async () => {
    const dirs = freshDirs();
    const name = await postSave(dirs);
    expect(name).toMatch(/^[a-z]+-[a-z]+$/);
    const snapshot = JSON.parse(fs.readFileSync(path.join(dirs.dir, `${name}.json`), "utf8")) as {
      name: string;
      config: { seed: string };
    };
    expect(snapshot.name).toBe(name);
    expect(snapshot.config.seed).toBe(name);
  });

  it("re-rolls a mint past a name already taken in the snapshots dir", async () => {
    const dirs = freshDirs();
    fs.writeFileSync(path.join(dirs.dir, "luminous-light.json"), "{}");
    // roll 1 (random=0 twice) mints "luminous-light" → file exists → re-roll
    pinDraws(0, 0, 0.5, 0.5);
    const name = await postSave(dirs);
    expect(name).not.toBe("luminous-light");
    expect(name).toBe(secondRoll());
  });

  it("re-rolls a mint past reserved bundled-default names, not just dir files", async () => {
    const dirs = freshDirs();
    // reserved via the bundled defaults dir — no such file in the snapshots dir
    fs.writeFileSync(path.join(dirs.defaultsDir, "luminous-light.json"), "{}");
    pinDraws(0, 0, 0.5, 0.5); // first roll "luminous-light" (reserved) → re-roll
    const name = await postSave(dirs);
    expect(name).toBe(secondRoll());
    expect(fs.existsSync(path.join(dirs.dir, "luminous-light.json"))).toBe(false);
  });

  it("never mints a reserved name even when every roll collides", async () => {
    const dirs = freshDirs();
    fs.writeFileSync(path.join(dirs.defaultsDir, "luminous-light.json"), "{}");
    vi.spyOn(Math, "random").mockReturnValue(0); // every roll is "luminous-light"
    const name = await postSave(dirs);
    expect(name).not.toBe("luminous-light");
    expect(name).toBe("luminous-light-2");
    expect(fs.existsSync(path.join(dirs.dir, `${name}.json`))).toBe(true);
  });
});
