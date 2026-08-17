import { describe, expect, it, vi } from "vitest";
import { createRenderClient, type WorkerTransport } from "./client";
import type { Config, Dims } from "./schemas";
import type { FrameMsg, WorkerRequest, WorkerResponse } from "./gpu/protocol";

const config: Config = {
  seed: "t",
  subSeeds: { flow: "t:flow", lines: "t:lines", color: "t:color", post: "t:post" },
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
    stats: { instances: 1, cpuMs: 1, submitMs: 1, gpuMs: 1 },
    geo: null,
  };
}

type RenderMsg = Extract<WorkerRequest, { type: "render" }>;

function renderMsgs(transport: FakeTransport): RenderMsg[] {
  return transport.sent.filter((m): m is RenderMsg => m.type === "render");
}

/** Answer a render send the way the worker does: same version, echoed tag. */
function reply(
  transport: FakeTransport,
  msg: RenderMsg,
  image = fakeBitmap(),
  post: ImageBitmap | null = null,
): void {
  transport.receive({ ...frame(msg.version, image), post, tag: msg.tag });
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
    client.subscribe().request(config, { dims });
    const msg = transport.sent.at(-1) as RenderMsg;
    expect(msg.type).toBe("render");
    expect(msg.version).toBe(1);
    expect(msg.config).toEqual(config);
    expect(msg.outputs).toEqual(["image"]);
    expect(msg.geo).toBe(false);
    // the subscription's identity rides the wire as the tag — the client mints it
    expect(typeof msg.tag).toBe("string");
  });

  it("coalesces drafts: one in flight, latest pending wins", async () => {
    const { client, transport } = await booted();
    const sub = client.subscribe();
    sub.request(config, { dims, draft: true }); // v1 in flight
    sub.request(config, { dims, draft: true }); // pending
    sub.request(config, { dims, draft: true }); // pending (replaces)
    expect(renderMsgs(transport)).toHaveLength(1);
    reply(transport, renderMsgs(transport)[0]!);
    // pending latest flushed as v2
    const sent = renderMsgs(transport);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.version).toBe(2);
  });

  it("a full render supersedes a pending draft", async () => {
    const { client, transport } = await booted();
    const sub = client.subscribe();
    sub.request(config, { dims, draft: true }); // v1 in flight
    sub.request(config, { dims }); // v2 full — sent immediately
    reply(transport, renderMsgs(transport)[0]!); // stale draft frame arrives
    // no pending draft was queued → nothing new sent
    expect(renderMsgs(transport)).toHaveLength(2);
  });

  it("a full render drops a queued pending draft so it cannot supersede the full", async () => {
    const { client, transport } = await booted();
    const sub = client.subscribe();
    sub.request(config, { dims, draft: true }); // v1 in flight
    sub.request(config, { dims, draft: true }); // queued pending (no version bump)
    sub.request(config, { dims }); // v2 full — pending must be discarded
    reply(transport, renderMsgs(transport)[0]!); // in-flight draft resolves; nothing flushes
    const sent = renderMsgs(transport);
    expect(sent).toHaveLength(2); // draft v1 + full v2 only
    expect(sent[1]!.version).toBe(2);
    const seen: number[] = [];
    sub.onFrame((f) => seen.push(f.version));
    reply(transport, sent[1]!); // full is current → displayed
    expect(seen).toEqual([2]);
  });

  it("delivers frames to the subscriber and closes stale bitmaps", async () => {
    const { client, transport } = await booted();
    const sub = client.subscribe();
    const seen: number[] = [];
    sub.onFrame((f) => seen.push(f.version));
    sub.request(config, { dims, draft: true }); // v1
    sub.request(config, { dims }); // v2
    const [draft, full] = renderMsgs(transport);
    const close = vi.fn();
    reply(transport, draft!, { close } as unknown as ImageBitmap); // stale
    expect(seen).toEqual([]);
    expect(close).toHaveBeenCalled();
    reply(transport, full!);
    expect(seen).toEqual([2]);
  });

  it("closes a stale post bitmap alongside image", async () => {
    const { client, transport } = await booted();
    const sub = client.subscribe();
    sub.request(config, { dims, draft: true, outputs: ["post", "image"] }); // v1
    sub.request(config, { dims }); // v2 supersedes
    const closes = [vi.fn(), vi.fn()];
    reply(
      transport,
      renderMsgs(transport)[0]!,
      { close: closes[0] } as unknown as ImageBitmap,
      { close: closes[1] } as unknown as ImageBitmap,
    );
    for (const close of closes) expect(close).toHaveBeenCalled();
  });

  it("passes outputs and geo flags through", async () => {
    const { client, transport } = await booted();
    client.subscribe().request(config, { dims, outputs: ["post", "image"], geo: true });
    const msg = transport.sent.at(-1) as RenderMsg;
    expect(msg.outputs).toEqual(["post", "image"]);
    expect(msg.geo).toBe(true);
  });

  it("records render events for the perf gate", async () => {
    const { client, transport } = await booted();
    client.subscribe().request(config, { dims, draft: true });
    reply(transport, renderMsgs(transport)[0]!);
    const events = client.renderEvents();
    expect(events.map((e) => e.kind)).toEqual(["request", "frame"]);
    expect(events[0]!.dims).toEqual(dims);
  });
});

describe("subscription routing", () => {
  it("routes each frame only to its own subscriber — concurrent thumbnails all land", async () => {
    const { client, transport } = await booted();
    const thumbs = { a: client.subscribe(), b: client.subscribe(), c: client.subscribe() };
    const got: Record<string, number> = {};
    const closes: Record<string, ReturnType<typeof vi.fn>> = {};
    // gallery mount: every thumbnail requests in the same tick
    for (const [name, sub] of Object.entries(thumbs)) {
      sub.onFrame((f) => (got[name] = f.version));
      sub.request(config, { dims });
    }
    // worker serializes renders — frames return in send order
    for (const m of renderMsgs(transport)) {
      const close = vi.fn();
      closes[m.tag!] = close;
      reply(transport, m, { close } as unknown as ImageBitmap);
    }
    expect(got).toEqual({ a: 1, b: 2, c: 3 });
    for (const [tag, close] of Object.entries(closes)) {
      expect(close, `${tag} bitmap must not be closed`).not.toHaveBeenCalled();
    }
  });

  it("a re-request stales only that subscriber's older frame", async () => {
    const { client, transport } = await booted();
    const a = client.subscribe();
    const b = client.subscribe();
    const seenA: number[] = [];
    const seenB: number[] = [];
    a.onFrame((f) => seenA.push(f.version));
    b.onFrame((f) => seenB.push(f.version));
    a.request(config, { dims }); // v1
    a.request(config, { dims }); // v2 supersedes v1
    b.request(config, { dims }); // v3 independent
    const [v1, v2, v3] = renderMsgs(transport);
    const staleClose = vi.fn();
    reply(transport, v1!, { close: staleClose } as unknown as ImageBitmap);
    reply(transport, v2!);
    reply(transport, v3!);
    expect(staleClose).toHaveBeenCalled();
    expect(seenA).toEqual([2]);
    expect(seenB).toEqual([3]);
  });

  it("one subscriber's sends never stale-date another's in-flight frame", async () => {
    const { client, transport } = await booted();
    const viewer = client.subscribe();
    const thumb = client.subscribe();
    const viewerSeen: number[] = [];
    const thumbSeen: number[] = [];
    viewer.onFrame((f) => viewerSeen.push(f.version));
    thumb.onFrame((f) => thumbSeen.push(f.version));
    viewer.request(config, { dims }); // v1 viewer full
    thumb.request(config, { dims }); // v2 thumbnail — must not stale v1
    const [v1, v2] = renderMsgs(transport);
    reply(transport, v1!);
    reply(transport, v2!);
    // the viewer frame lands with no tag guard to thank — routing is the client's job
    expect(viewerSeen).toEqual([1]);
    expect(thumbSeen).toEqual([2]);
  });

  it("a disposed subscription's late frames are closed, not delivered", async () => {
    const { client, transport } = await booted();
    const sub = client.subscribe();
    sub.request(config, { dims });
    const msg = renderMsgs(transport)[0]!;
    const close = vi.fn();
    const seen: number[] = [];
    const other = client.subscribe();
    other.onFrame((f) => seen.push(f.version));
    sub.dispose();
    reply(transport, msg, { close } as unknown as ImageBitmap);
    expect(close).toHaveBeenCalled();
    expect(seen).toEqual([]);
  });

  it("onFrame's stop detaches the callback but keeps the subscription routable", async () => {
    const { client, transport } = await booted();
    const sub = client.subscribe();
    const seen: number[] = [];
    const stop = sub.onFrame((f) => seen.push(f.version));
    stop();
    sub.request(config, { dims });
    const msg = renderMsgs(transport)[0]!;
    reply(transport, msg);
    expect(seen).toEqual([]);
    // the frame was fresh — the bitmap is the consumer's to manage, not closed
    expect(msg.tag).toBeDefined();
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
