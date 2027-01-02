import "server-only";
import http from "node:http";
import https from "node:https";
import { pipeline } from "node:stream";
import zlib from "node:zlib";

import { OUTBOUND_BLOCKED, guardedLookup, isSafeOutboundUrl } from "@/lib/server/http";

// Reads a public web address: no private hosts, only the usual web ports, with size and time caps.
export class FetchRefused extends Error {}

const PORTS = new Set(["", "80", "443"]);
const HEADERS = { accept: "*/*", "accept-encoding": "gzip, br", "user-agent": "node" };

// What the address itself says. Where a name leads is checked while connecting.
function guard(url) {
  if (!isSafeOutboundUrl(url)) throw new FetchRefused("That address can't be opened from here.");
  const target = new URL(url);
  if (!PORTS.has(target.port)) throw new FetchRefused("Addresses must use the standard web ports, 80 or 443.");
  target.username = "";
  target.password = "";
  return target;
}

// A connection of its own every time: a shared one could have been opened without the check on connect.
function send(target, { headers, signal }) {
  const { request } = target.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    request(target, { method: "GET", headers, signal, agent: false, lookup: guardedLookup }, resolve).on("error", reject).end();
  });
}

// An answer that ends a little early is still read, as browsers do.
const { Z_SYNC_FLUSH, BROTLI_OPERATION_FLUSH } = zlib.constants;
const gunzip = () => zlib.createGunzip({ flush: Z_SYNC_FLUSH, finishFlush: Z_SYNC_FLUSH });
const DECODERS = {
  gzip: gunzip,
  "x-gzip": gunzip,
  deflate: () => zlib.createInflate({ flush: Z_SYNC_FLUSH, finishFlush: Z_SYNC_FLUSH }),
  br: () => zlib.createBrotliDecompress({ flush: BROTLI_OPERATION_FLUSH, finishFlush: BROTLI_OPERATION_FLUSH }),
};

function decoded(response) {
  const encodings = (response.headers["content-encoding"] ?? "").toLowerCase().split(",").map((name) => name.trim()).filter((name) => name && name !== "identity");
  if (!encodings.length) return response;
  if (encodings.length > 3 || encodings.some((name) => !Object.hasOwn(DECODERS, name))) throw new FetchRefused("The answer is packed in a way we can't read.");
  // A failure reaches the last stream, which is the one being read.
  return pipeline([response, ...encodings.reverse().map((name) => DECODERS[name]())], () => {});
}

async function readCapped(response, maxBytes, truncate) {
  const tooLarge = () => new FetchRefused(`The response is larger than ${Math.round(maxBytes / 1024)} KB.`);
  if (Number(response.headers["content-length"] ?? 0) > maxBytes && !truncate) throw tooLarge();
  const chunks = [];
  let room = maxBytes;
  for await (const chunk of decoded(response)) {
    if (chunk.length > room && !truncate) throw tooLarge();
    chunks.push(chunk.subarray(0, room));
    room -= chunks.at(-1).length;
    if (chunk.length > chunks.at(-1).length) break;
  }
  return new Uint8Array(Buffer.concat(chunks));
}

// Follows up to 3 redirects, re-checking each hop. `timeoutMs` covers each hop up to its last byte, and `truncate` keeps the first `maxBytes` of a longer body.
export async function safeFetch(url, { headers = {}, maxBytes = 1024 * 1024, timeoutMs = 8000, redirects = 3, truncate = false } = {}) {
  const sent = { ...HEADERS, ...headers };
  let target = guard(url);
  for (let hop = 0; ; hop += 1) {
    const signal = AbortSignal.timeout(timeoutMs);
    let response;
    try {
      response = await send(target, { headers: sent, signal });
      const { statusCode: status, headers: got } = response;
      if (status < 300 || status >= 400 || !got.location) {
        const bytes = await readCapped(response, maxBytes, truncate);
        return { status, ok: status >= 200 && status < 300, contentType: (got["content-type"] ?? "").toLowerCase(), url: target.href, bytes };
      }
      if (hop >= redirects) throw new FetchRefused(`Redirected (HTTP ${status}).`);
      target = guard(new URL(got.location, target).href);
    } catch (error) {
      if (error instanceof FetchRefused) throw error;
      if (signal.aborted) throw new FetchRefused(`No answer within ${timeoutMs / 1000} seconds.`);
      if (error?.code === OUTBOUND_BLOCKED) throw new FetchRefused("That address points at a private network.");
      throw new FetchRefused(`${response ? "The answer broke off" : "Couldn't connect"}: ${error?.code || "network error"}.`);
    } finally {
      response?.destroy();
    }
  }
}
