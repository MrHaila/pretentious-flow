import { describe, expect, it, vi } from "vitest";
import { createRenderClient, type WorkerTransport } from "./client";
import type { Config, Dims } from "./schemas";
import type { FrameMsg, WorkerRequest, WorkerResponse } from "./gpu/protocol";

const config: Config = {
  seed: "t",
  subSeeds: { flow: "t:flow", color: "t:color", post: "t:post" },
  flowField: {
    noise: "value",
    scale: 3,
    bend: 1,
    octaves: 2,
    persistence: 0.65,
    angleOffsetDeg: 0,
  },
  seedPoints: { count: 50 },
  pathTracing: { maxWidth: 12 },
  mask: {
    shape: "oval",
    size: 0.45,
    aspect: 1.15,
    falloff: "smoothstep",
    softness: 0.5,
    endVariance: 0.35,
    originCull: 0.97,
  },
  coloring: {
    hueBase: 210,
    hueRange: 120,
    mapScale: 2,
    saturation: 70,
    lightness: 60,
    widthBoost: 0,
    turnBoost: 0,
    turnSharpness: 5,
  },
  post: {
    bloomIntensity: 0.5,
    bloomRadius: 8,
    bloomThreshold: 0.58,
    toneContrast: 1.25,
    tonePivot: 0.5,
  },
  dither: { algorithm: "none", grid: 0.5, levels: 6 },
  background: { hue: 230, lightness: 5.5 },
};

const dims: Dims = { width: 64, height: 36 };

function fakeBitmap(): ImageBitmap {
  return { close: vi.fn() } as unknown as ImageBitmap;
}

class FakeTransport implements WorkerTransport {
  sent: WorkerRequest[] = [];
  terminated = false;
  private listeners: Array<(e: MessageEvent<WorkerResponse>) => void> = [];

  postMessage(msg: WorkerRequest): void {
    this.sent.push(msg);
  }

  addEventListener(_type: "message", cb: (e: MessageEvent<WorkerResponse>) => void): void {
    this.listeners.push(cb);
  }

  terminate(): void {
    this.terminated = true;
  }

  receive(msg: WorkerResponse): void {
    for (const cb of this.listeners) cb({ data: msg } as MessageEvent<WorkerResponse>);
  }
}

function frame(version: number, bitmap = fakeBitmap()): FrameMsg {
  return {
    type: "frame",
    version,
    dims,
    image: bitmap,
    post: null,
    dither: null,
    stats: { instances: 1, cpuMs: 1, submitMs: 1, gpuMs: 1 },
    geo: null,
  };
}

async function booted() {
  const transport = new FakeTransport();
  const client = createRenderClient(() => transport);
  const ready = client.boot();
  transport.receive({ type: "ready" });
  await ready;
  return { client, transport };
}

describe("render client boot", () => {
  it("warms the worker up and resolves on ready", async () => {
    const { transport } = await booted();
    expect(transport.sent).toEqual([{ type: "warmup" }]);
  });

  it("rejects on worker error and terminates the worker", async () => {
    const transport = new FakeTransport();
    const client = createRenderClient(() => transport);
    const ready = client.boot();
    transport.receive({ type: "error", error: "boom" });
    await expect(ready).rejects.toThrow("boom");
    expect(transport.terminated).toBe(true);
  });

  it("boot is idempotent — one worker for concurrent boots", async () => {
    const factory = vi.fn(() => new FakeTransport());
    const client = createRenderClient(factory);
    const a = client.boot();
    const b = client.boot();
    // both warmups share one transport; ready satisfies both
    const transport = factory.mock.results[0]!.value as FakeTransport;
    transport.receive({ type: "ready" });
    await Promise.all([a, b]);
    expect(factory).toHaveBeenCalledTimes(1);
  });
});

describe("request scheduling", () => {
  it("sends a full render immediately when idle", async () => {
    const { client, transport } = await booted();
    client.request(config, { dims });
    const msg = transport.sent.at(-1) as Extract<WorkerRequest, { type: "render" }>;
    expect(msg.type).toBe("render");
    expect(msg.version).toBe(1);
    expect(msg.config).toEqual(config);
    expect(msg.outputs).toEqual(["image"]);
    expect(msg.geo).toBe(false);
  });

  it("coalesces drafts: one in flight, latest pending wins", async () => {
    const { client, transport } = await booted();
    client.request(config, { dims, draft: true }); // v1 in flight
    client.request(config, { dims, draft: true }); // pending
    client.request(config, { dims, draft: true }); // pending (replaces)
    expect(transport.sent.filter((m) => m.type === "render")).toHaveLength(1);
    transport.receive(frame(1));
    // pending latest flushed as v2
    const sent = transport.sent.filter((m) => m.type === "render");
    expect(sent).toHaveLength(2);
    expect(sent[1].version).toBe(2);
  });

  it("a full render supersedes a pending draft", async () => {
    const { client, transport } = await booted();
    client.request(config, { dims, draft: true }); // v1 in flight
    client.request(config, { dims }); // v2 full — sent immediately
    transport.receive(frame(1)); // stale draft frame arrives
    // no pending draft was queued → nothing new sent
    expect(transport.sent.filter((m) => m.type === "render")).toHaveLength(2);
  });

  it("a full render drops a queued pending draft so it cannot supersede the full", async () => {
    const { client, transport } = await booted();
    client.request(config, { dims, draft: true }); // v1 in flight
    client.request(config, { dims, draft: true }); // queued pending (no version bump)
    client.request(config, { dims }); // v2 full — pending must be discarded
    transport.receive(frame(1)); // in-flight draft resolves; nothing pending flushes
    const sent = transport.sent.filter((m) => m.type === "render");
    expect(sent).toHaveLength(2); // draft v1 + full v2 only
    expect(sent[1].version).toBe(2);
    const fresh = fakeBitmap();
    const seen: number[] = [];
    client.onFrame((f) => seen.push(f.version));
    transport.receive(frame(2, fresh)); // full is current → displayed
    expect(seen).toEqual([2]);
  });

  it("delivers frames to subscribers and closes stale bitmaps", async () => {
    const { client, transport } = await booted();
    const seen: number[] = [];
    client.onFrame((f) => seen.push(f.version));
    client.request(config, { dims, draft: true }); // v1
    client.request(config, { dims }); // v2
    const close = vi.fn();
    const stale = frame(1, { close } as unknown as ImageBitmap);
    transport.receive(stale); // stale
    expect(seen).toEqual([]);
    expect(close).toHaveBeenCalled();
    const fresh = frame(2);
    transport.receive(fresh);
    expect(seen).toEqual([2]);
  });

  it("closes a stale dither bitmap alongside image and post", async () => {
    const { client, transport } = await booted();
    client.onFrame(() => {});
    client.request(config, { dims, draft: true, outputs: ["post", "dither", "image"] }); // v1
    client.request(config, { dims }); // v2 supersedes
    const closes = [vi.fn(), vi.fn(), vi.fn()];
    transport.receive({
      ...frame(1, { close: closes[0] } as unknown as ImageBitmap),
      post: { close: closes[1] } as unknown as ImageBitmap,
      dither: { close: closes[2] } as unknown as ImageBitmap,
    });
    for (const close of closes) expect(close).toHaveBeenCalled();
  });

  it("delivers every tagged thumbnail frame — tags are independent consumers", async () => {
    const { client, transport } = await booted();
    const got: string[] = [];
    const closes: Record<string, ReturnType<typeof vi.fn>> = {};
    client.onFrame((f) => got.push(f.tag!));
    // gallery mount: every SnapshotThumb requests in the same tick
    for (const name of ["a", "b", "c"]) {
      client.request(config, { dims, tag: `thumb:${name}` });
    }
    // worker serializes renders — frames return in send order
    for (const m of transport.sent.filter((m) => m.type === "render")) {
      const close = vi.fn();
      closes[m.tag!] = close;
      transport.receive({ ...frame(m.version, { close } as unknown as ImageBitmap), tag: m.tag });
    }
    expect(got).toEqual(["thumb:a", "thumb:b", "thumb:c"]);
    for (const [tag, close] of Object.entries(closes)) {
      expect(close, `${tag} bitmap must not be closed`).not.toHaveBeenCalled();
    }
  });

  it("a tagged re-request stales only that tag's older frame", async () => {
    const { client, transport } = await booted();
    const got: string[] = [];
    client.onFrame((f) => got.push(f.tag!));
    client.request(config, { dims, tag: "thumb:a" }); // v1
    client.request(config, { dims, tag: "thumb:a" }); // v2 supersedes v1
    client.request(config, { dims, tag: "thumb:b" }); // v3 independent
    const staleClose = vi.fn();
    transport.receive({
      ...frame(1, { close: staleClose } as unknown as ImageBitmap),
      tag: "thumb:a",
    });
    transport.receive({ ...frame(2), tag: "thumb:a" });
    transport.receive({ ...frame(3), tag: "thumb:b" });
    expect(staleClose).toHaveBeenCalled();
    expect(got).toEqual(["thumb:a", "thumb:b"]);
  });

  it("tagged sends do not stale-date an in-flight untagged frame", async () => {
    const { client, transport } = await booted();
    const seen: number[] = [];
    client.onFrame((f) => {
      if (!f.tag) seen.push(f.version); // the viewer ignores tagged frames
    });
    client.request(config, { dims }); // v1 viewer full, untagged
    client.request(config, { dims, tag: "thumb:x" }); // v2 tagged
    transport.receive(frame(1)); // viewer frame must still land
    transport.receive({ ...frame(2), tag: "thumb:x" });
    expect(seen).toEqual([1]);
  });

  it("passes outputs and geo flags through", async () => {
    const { client, transport } = await booted();
    client.request(config, { dims, outputs: ["post", "dither", "image"], geo: true });
    const msg = transport.sent.at(-1) as Extract<WorkerRequest, { type: "render" }>;
    expect(msg.outputs).toEqual(["post", "dither", "image"]);
    expect(msg.geo).toBe(true);
  });

  it("records render events for the perf gate", async () => {
    const { client, transport } = await booted();
    client.request(config, { dims, draft: true });
    transport.receive(frame(1));
    const events = client.renderEvents();
    expect(events.map((e) => e.kind)).toEqual(["request", "frame"]);
    expect(events[0]!.dims).toEqual(dims);
  });
});

describe("export", () => {
  it("resolves with the blob from the matching exported message", async () => {
    const { client, transport } = await booted();
    const blob = new Blob(["png"]);
    const p = client.exportPng(config);
    const msg = transport.sent.at(-1) as Extract<WorkerRequest, { type: "export" }>;
    expect(msg.type).toBe("export");
    transport.receive({
      type: "exported",
      version: msg.version,
      blob,
      stats: { instances: 1, cpuMs: 1, submitMs: 1, gpuMs: 1, readMs: 1, encodeMs: 1, bytes: 3 },
    });
    await expect(p).resolves.toBe(blob);
  });
});

describe("device loss + lifecycle", () => {
  it("reports device loss", async () => {
    const { client, transport } = await booted();
    const lost = vi.fn();
    client.onLost(lost);
    transport.receive({ type: "device-lost", reason: "destroyed" });
    expect(lost).toHaveBeenCalledWith("destroyed");
  });

  it("stats queries the worker", async () => {
    const { client, transport } = await booted();
    const p = client.stats();
    transport.receive({ type: "stats-reply", submits: 4 });
    await expect(p).resolves.toEqual({ submits: 4 });
  });

  it("dispose terminates the worker", async () => {
    const { client, transport } = await booted();
    client.dispose();
    expect(transport.terminated).toBe(true);
  });
});
