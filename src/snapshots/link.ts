import { normalizeConfig } from "../pipeline/normalize";
import type { Config } from "../pipeline/schemas";

/** Deep-link payload codec: config JSON → gzip (web-standard streams) → base64url. */

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function base64UrlToBytes(payload: string): Uint8Array {
  const base64 = payload.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function pipe(
  bytes: Uint8Array,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  // Uint8Array<ArrayBuffer> cast: BlobParts demand a non-shared backing buffer
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Vue reactive proxies and exotic values collapse to plain JSON data first. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Encode a Config into the URL-safe payload string of a `?c=` deep link. */
export async function encodeConfigPayload(config: Config): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(plain(config)));
  return bytesToBase64Url(await pipe(json, new CompressionStream("gzip")));
}

/**
 * Decode a `?c=` payload back into a Config, passing it through the same
 * legacy normalize/upgrade path as fetched Snapshots. Any malformed,
 * truncated, or non-config payload yields null — never a throw.
 */
export async function decodeConfigPayload(payload: string): Promise<Config | null> {
  try {
    const json = await pipe(base64UrlToBytes(payload), new DecompressionStream("gzip"));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(json));
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof (parsed as { seed?: unknown }).seed !== "string"
    ) {
      return null;
    }
    return normalizeConfig(parsed as Record<string, unknown>);
  } catch {
    return null;
  }
}

/** The full shareable URL for a Config: `…/#/view/<seed>?c=<payload>`. */
export async function deepLinkUrl(config: Config): Promise<string> {
  const payload = await encodeConfigPayload(config);
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/view/${encodeURIComponent(config.seed)}?c=${payload}`;
}
