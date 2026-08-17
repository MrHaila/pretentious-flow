import { describe, expect, it } from "vitest";
import type { Config } from "../pipeline/schemas";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  decodeConfigPayload,
  encodeConfigPayload,
} from "./link";

function config(overrides: Record<string, unknown> = {}): Config {
  return {
    seed: "lambent-velleity",
    subSeeds: {
      flow: "lambent-velleity:flow",
      lines: "lambent-velleity:lines",
      color: "lambent-velleity:color",
      post: "lambent-velleity:post",
    },
    flowField: {
      noise: "perlin",
      scale: 3,
      bend: 1.2,
      octaves: 3,
      persistence: 0.6,
      angleOffsetDeg: 15,
    },
    seedPoints: { count: 420 },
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
      hueBase: 200,
      hueRange: 60,
      mapScale: 2,
      saturation: 70,
      lightness: 55,
      widthBoost: 0,
      turnBoost: 0,
      turnSharpness: 5,
    },
    background: { hue: 230, lightness: 5.5 },
    post: {
      bloomIntensity: 0.5,
      bloomRadius: 8,
      bloomThreshold: 0.6,
      toneContrast: 1,
      tonePivot: 0.5,
    },
    ...overrides,
  } as Config;
}

describe("config payload codec", () => {
  it("roundtrips a config through encode → decode", async () => {
    const original = config();
    const payload = await encodeConfigPayload(original);
    expect(await decodeConfigPayload(payload)).toEqual(original);
  });

  it("payload is base64url — no +, /, or padding", async () => {
    const payload = await encodeConfigPayload(config());
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("a typical config stays well under 1KB", async () => {
    const payload = await encodeConfigPayload(config());
    expect(payload.length).toBeLessThan(1000);
  });

  it("rejects garbage payloads as null, never a throw", async () => {
    expect(await decodeConfigPayload("")).toBeNull();
    expect(await decodeConfigPayload("!!!not-base64!!!")).toBeNull();
    // valid base64url of bytes that are not a gzip stream
    const notGzip = bytesToBase64Url(new TextEncoder().encode("definitely not gzip"));
    expect(await decodeConfigPayload(notGzip)).toBeNull();
  });

  it("rejects a truncated real payload", async () => {
    const payload = await encodeConfigPayload(config());
    expect(await decodeConfigPayload(payload.slice(0, 10))).toBeNull();
    expect(await decodeConfigPayload(payload.slice(0, payload.length - 4))).toBeNull();
  });

  it("rejects valid gzip of non-config JSON", async () => {
    const stream = new Blob([new TextEncoder().encode('"just a string"')])
      .stream()
      .pipeThrough(new CompressionStream("gzip"));
    const gzipped = new Uint8Array(await new Response(stream).arrayBuffer());
    expect(await decodeConfigPayload(bytesToBase64Url(gzipped))).toBeNull();
  });

  it("decoded configs pass through the legacy normalize/upgrade path", async () => {
    // a legacy config: retired `rasterize` field + missing Coloring glow knobs
    const legacy = config({
      rasterize: { scale: 2 },
      coloring: { hueBase: 10, hueRange: 20, mapScale: 1, saturation: 50, lightness: 40 },
      post: {
        bloomIntensity: 1,
        bloomRadius: 4,
        bloomThreshold: 0.5,
        toneContrast: 1,
        tonePivot: 0.5,
        lineOpacity: 0.8,
      },
    }) as unknown as Record<string, unknown>;
    const decoded = (await decodeConfigPayload(
      await encodeConfigPayload(legacy as unknown as Config),
    )) as unknown as Record<string, unknown>;
    expect("rasterize" in decoded).toBe(false);
    expect((decoded.post as Record<string, unknown>).lineOpacity).toBeUndefined();
    const coloring = decoded.coloring as Record<string, unknown>;
    expect(coloring.widthBoost).toBe(0);
    expect(coloring.turnBoost).toBe(0);
    expect(coloring.turnSharpness).toBe(5);
  });
});

describe("base64url bytes", () => {
  it("roundtrips every byte value, including +//producing triples", async () => {
    const all = new Uint8Array(256);
    for (let i = 0; i < 256; i++) all[i] = i;
    const encoded = bytesToBase64Url(all);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Array.from(base64UrlToBytes(encoded))).toEqual(Array.from(all));
  });

  it("decodes unpadded and padded forms alike", () => {
    const bytes = new TextEncoder().encode("any old bytes");
    const encoded = bytesToBase64Url(bytes);
    const padded = encoded + "";
    expect(Array.from(base64UrlToBytes(padded))).toEqual(Array.from(bytes));
  });
});
