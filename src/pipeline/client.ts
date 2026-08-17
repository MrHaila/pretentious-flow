// Render client (wayfinder decisions, .scratch/render-perf/issues/06):
// boots the worker, versions render requests, coalesces drafts one-in-flight,
// and recreates the worker when stage-module HMR invalidates its code.
// The main thread holds config and receives transferred ImageBitmaps.
// Consumers (viewer, each thumbnail) subscribe; frames route back to the
// requesting subscription alone — the tag echo is this module's business.

import type { Config, Dims } from "./schemas";
import type { FrameMsg, RenderOutput, WorkerRequest, WorkerResponse } from "./gpu/protocol";

/** Continuous-control draft resolution (ticket 06 Q4). */
export const DRAFT_DIMS: Dims = { width: 512, height: 288 };

const READY_TIMEOUT_MS = 5_000;
const MAX_EVENTS = 1000;

export interface WorkerTransport {
  postMessage(msg: WorkerRequest, transfer?: Transferable[]): void;
  addEventListener(type: "message", cb: (e: MessageEvent<WorkerResponse>) => void): void;
  terminate(): void;
}

export type TransportFactory = () => WorkerTransport;

function defaultTransport(): WorkerTransport {
  const worker = new Worker(new URL("./gpu/worker.ts", import.meta.url), { type: "module" });
  return {
    postMessage: (msg, transfer) => worker.postMessage(msg, transfer ?? []),
    addEventListener: (type, cb) =>
      worker.addEventListener(type, (e) => cb(e as MessageEvent<WorkerResponse>)),
    terminate: () => worker.terminate(),
  };
}

/** Vue reactive proxies fail structured clone — configs are plain JSON data. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export interface RequestOptions {
  dims: Dims;
  outputs?: RenderOutput[];
  /** Draft: coalesced one-in-flight while a render is pending (slider drags). */
  draft?: boolean;
  /** Include geometry intermediates in the frame (Stage Editor open). */
  geo?: boolean;
}

/** Bounded event log the perf gate correlates input timing against. */
export interface RenderEvent {
  kind: "request" | "frame";
  version: number;
  at: number;
  dims: Dims;
  stale: boolean;
}

/** A consumer's private frame channel — the only way to receive frames. */
export interface FrameSubscription {
  /** Request a render; the returning frame routes to this subscription alone. */
  request(config: Config, opts: RequestOptions): void;
  onFrame(cb: (frame: FrameMsg) => void): () => void;
  /** Retire the consumer: its late frames are closed, never delivered. */
  dispose(): void;
}

export interface RenderClient {
  /** Boot the worker (idempotent): warmup + ready handshake with timeout. */
  boot(): Promise<void>;
  /** Register a frame consumer — the viewer, each thumbnail, one each. */
  subscribe(): FrameSubscription;
  exportPng(config: Config): Promise<Blob>;
  stats(): Promise<{ submits: number }>;
  onLost(cb: (reason: string) => void): () => void;
  onError(cb: (error: string) => void): () => void;
  renderEvents(): RenderEvent[];
  dispose(): void;
}

interface PendingRequest {
  config: Config;
  outputs: RenderOutput[];
  geo: boolean;
  dims: Dims;
  consumer: string;
}

/** Per-consumer routing state; the key doubles as the wire tag the worker echoes. */
interface Consumer {
  frameCbs: Set<(frame: FrameMsg) => void>;
  /** Latest version sent for this consumer — a frame is stale only within its own consumer (thumbnails render concurrently). */
  version: number;
}

export function createRenderClient(factory: TransportFactory = defaultTransport): RenderClient {
  let transport: WorkerTransport | null = null;
  let bootPromise: Promise<void> | null = null;
  let lost = false;
  let disposed = false;
  let version = 0;
  /** Routing state per subscription, keyed by the consumer id sent as the wire tag. */
  const consumers = new Map<string, Consumer>();
  let nextConsumerId = 0;
  /** Export ids live in their own space — an export must not stale-date in-flight frames. */
  let exportVersion = 0;
  let inFlight = false;
  let pendingDraft: PendingRequest | null = null;
  let lastFull: (PendingRequest & { version: number }) | null = null;
  const lostSubs = new Set<(reason: string) => void>();
  const errorSubs = new Set<(error: string) => void>();
  const exportResolvers = new Map<number, (blob: Blob) => void>();
  let statsResolver: ((s: { submits: number }) => void) | null = null;
  let rejectBoot: ((e: Error) => void) | null = null;
  const events: RenderEvent[] = [];

  const record = (e: RenderEvent): void => {
    events.push(e);
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
  };

  const closeBitmaps = (frame: FrameMsg): void => {
    frame.image.close();
    frame.post?.close();
  };

  function onMessage(e: MessageEvent<WorkerResponse>): void {
    const msg = e.data;
    if (msg.type === "ready") {
      return; // boot resolves via its own listener below
    }
    if (msg.type === "frame") {
      const consumer = consumers.get(msg.tag ?? "");
      const stale = !consumer || msg.version < consumer.version;
      record({ kind: "frame", version: msg.version, at: performance.now(), dims: msg.dims, stale });
      if (consumer && !stale) {
        for (const cb of consumer.frameCbs) cb(msg);
      } else {
        closeBitmaps(msg);
      }
      inFlight = false;
      const p = pendingDraft;
      pendingDraft = null;
      if (p) send(p, true);
      return;
    }
    if (msg.type === "exported") {
      exportResolvers.get(msg.version)?.(msg.blob);
      exportResolvers.delete(msg.version);
      return;
    }
    if (msg.type === "stats-reply") {
      statsResolver?.({ submits: msg.submits });
      statsResolver = null;
      return;
    }
    if (msg.type === "device-lost") {
      lost = true;
      for (const cb of lostSubs) cb(msg.reason);
      return;
    }
    if (msg.type === "error") {
      if (rejectBoot) {
        rejectBoot(new Error(msg.error));
        rejectBoot = null;
      } else {
        for (const cb of errorSubs) cb(msg.error);
      }
    }
  }

  function send(p: PendingRequest, draft: boolean): void {
    if (!transport || lost || disposed) return;
    const consumer = consumers.get(p.consumer);
    if (!consumer) return; // subscription disposed — nobody to route the frame to
    version++;
    inFlight = true;
    consumer.version = version;
    record({ kind: "request", version, at: performance.now(), dims: p.dims, stale: false });
    const msg: WorkerRequest = {
      type: "render",
      version,
      config: plain(p.config),
      dims: p.dims,
      outputs: p.outputs,
      geo: p.geo,
      tag: p.consumer,
    };
    transport.postMessage(msg);
    if (!draft) lastFull = { ...p, version };
  }

  async function recreate(): Promise<void> {
    transport?.terminate();
    transport = null;
    bootPromise = null;
    lost = false;
    await bootImpl();
    // refresh the view with the last full render's request under the new worker
    if (lastFull) send(lastFull, false);
  }

  function bootImpl(): Promise<void> {
    if (bootPromise) return bootPromise;
    if (disposed) return Promise.reject(new Error("client disposed"));
    const t = factory();
    t.addEventListener("message", onMessage);
    t.postMessage({ type: "warmup" });
    transport = t;
    bootPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = (err?: Error): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        rejectBoot = null;
        if (err) {
          t.terminate();
          if (transport === t) transport = null;
          bootPromise = null;
          reject(err);
        } else {
          resolve();
        }
      };
      const timer = setTimeout(
        () => done(new Error("worker ready handshake timed out")),
        READY_TIMEOUT_MS,
      );
      rejectBoot = (e: Error) => done(e);
      const onBootMsg = (e: MessageEvent<WorkerResponse>): void => {
        if (e.data.type === "ready") done();
        else if (e.data.type === "error") done(new Error(e.data.error));
      };
      t.addEventListener("message", onBootMsg);
    });
    return bootPromise;
  }

  const client: RenderClient = {
    boot: () => bootImpl(),
    subscribe() {
      const id = `c${++nextConsumerId}`;
      const consumer: Consumer = { frameCbs: new Set(), version: 0 };
      consumers.set(id, consumer);
      return {
        request(config, opts) {
          const p: PendingRequest = {
            config,
            dims: opts.dims,
            outputs: opts.outputs ?? ["image"],
            geo: opts.geo ?? false,
            consumer: id,
          };
          if (opts.draft && inFlight) {
            pendingDraft = p; // latest draft wins
            return;
          }
          if (!opts.draft) pendingDraft = null; // a full supersedes any pending draft
          send(p, opts.draft ?? false);
        },
        onFrame(cb) {
          consumer.frameCbs.add(cb);
          return () => consumer.frameCbs.delete(cb);
        },
        dispose() {
          consumers.delete(id);
          consumer.frameCbs.clear();
        },
      };
    },
    exportPng(config) {
      return new Promise<Blob>((resolve, reject) => {
        if (!transport || lost) {
          reject(new Error(lost ? "GPU device lost" : "worker not booted"));
          return;
        }
        exportVersion++;
        const msg: Extract<WorkerRequest, { type: "export" }> = {
          type: "export",
          version: exportVersion,
          config: plain(config),
        };
        exportResolvers.set(exportVersion, resolve);
        transport.postMessage(msg);
      });
    },
    stats() {
      return new Promise((resolve) => {
        if (!transport) {
          resolve({ submits: -1 });
          return;
        }
        statsResolver = resolve;
        transport.postMessage({ type: "stats" });
      });
    },
    onLost(cb) {
      lostSubs.add(cb);
      return () => lostSubs.delete(cb);
    },
    onError(cb) {
      errorSubs.add(cb);
      return () => errorSubs.delete(cb);
    },
    renderEvents: () => [...events],
    dispose() {
      disposed = true;
      transport?.terminate();
      transport = null;
    },
  };

  // dev-only: stage/lib module edits invalidate the worker's bundled code —
  // recreate it so edits land without a manual reload
  if (import.meta.hot) {
    import.meta.hot.on(
      "vite:afterUpdate",
      (payload: { updates?: Array<{ acceptedPath?: string }> }) => {
        const touched = (payload.updates ?? []).some(
          (u) =>
            u.acceptedPath?.includes("/src/pipeline/") || u.acceptedPath?.includes("/src/lib/"),
        );
        if (touched) void recreate().catch(console.error);
      },
    );
  }

  return client;
}

/** App-wide render client — one worker for the whole app. */
export const renderClient = createRenderClient();
