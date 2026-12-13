import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, renameSync, rmSync, statSync } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { setTimeout as sleep } from "node:timers/promises";

/** Download helpers for scripts/osrm/prepare.ts. */

/** Attempts in a row that bring no new bytes before a download gives up. */
const MAX_EMPTY_ATTEMPTS = 5;
/** How often a running download shows how far it is. */
const PROGRESS_EVERY_MS = 30_000;

/** An HTTP error answer: trying again would not help. */
class HttpStatusError extends Error {}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const sizeOf = (path: string) => (existsSync(path) ? statSync(path).size : 0);
/** fetch reports a dropped connection as "terminated" or "fetch failed"; the cause says why. */
const reason = (e: unknown) => (e instanceof Error ? [e.message, (e.cause as Error | undefined)?.message].filter(Boolean).join(": ") : String(e));

/** The MD5 published next to an extract: `<url>.md5` holds "<hash>  <file name>". */
export async function fetchMd5(url: string): Promise<string> {
  const res = await fetch(`${url}.md5`);
  if (!res.ok) throw new Error(`${url}.md5: HTTP ${res.status}`);
  const hash = /^([0-9a-f]{32})\b/i.exec((await res.text()).trim())?.[1];
  if (!hash) throw new Error(`${url}.md5: no MD5 in it`);
  return hash.toLowerCase();
}

export async function md5Of(path: string): Promise<string> {
  const hash = createHash("md5");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

/**
 * Downloads `url` to `dest`. The bytes go to `dest.part` first. A dropped
 * connection is resumed where it stopped, and so is a part left by an
 * interrupted run, when the server allows it. The file is checked against `md5`
 * before it is renamed to `dest`; on a mismatch the part is deleted, so the
 * next run starts over.
 */
export async function downloadFile(
  url: string,
  dest: string,
  md5: string,
  log: (line: string) => void = console.log,
  retryDelayMs = 3000,
): Promise<void> {
  const part = `${dest}.part`;
  for (let empty = 0; ; ) {
    const before = sizeOf(part);
    try {
      await downloadRest(url, part, log);
      break;
    } catch (e) {
      if (e instanceof HttpStatusError) throw e;
      empty = sizeOf(part) > before ? 0 : empty + 1;
      if (empty >= MAX_EMPTY_ATTEMPTS) throw new Error(`The download stopped at ${mb(sizeOf(part))} (${reason(e)}). Run again to resume.`);
      log(`  The connection dropped (${reason(e)}). Trying again in ${retryDelayMs / 1000} s.`);
      await sleep(retryDelayMs);
    }
  }

  const actual = await md5Of(part);
  if (actual !== md5) {
    rmSync(part);
    throw new Error(`MD5 does not match (got ${actual}, expected ${md5}). The extract may have been updated during the download: run again.`);
  }
  renameSync(part, dest);
}

/** Fetches what `part` still lacks, appending to it when the server can resume. */
async function downloadRest(url: string, part: string, log: (line: string) => void): Promise<void> {
  const have = sizeOf(part);
  const res = await fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {} });
  if (res.status === 416) {
    log(`  ${mb(have)} already downloaded.`);
    return;
  }
  if (!res.ok || !res.body) throw new HttpStatusError(`${url}: HTTP ${res.status}`);
  const resumed = res.status === 206;
  if (resumed) log(`  Resuming after ${mb(have)}.`);
  else if (have) log("  The server cannot resume this download: starting over.");
  let done = resumed ? have : 0;
  const total = done + Number(res.headers.get("content-length") ?? 0);
  // Shown by time, not by share: a slow server can take minutes per 10%, which looks stuck.
  let last = { at: 0, done };
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      done += chunk.length;
      const now = Date.now();
      if (now - last.at >= PROGRESS_EVERY_MS) {
        const rate = last.at ? (done - last.done) / ((now - last.at) / 1000) : 0; // bytes per second
        const eta = total > 0 && rate > 0 ? `, about ${Math.ceil((total - done) / rate / 60)} min left` : "";
        log(`  ${mb(done)}${total > 0 ? ` / ${mb(total)} (${Math.floor((done / total) * 100)}%)` : ""}${rate ? ` at ${(rate / 1024).toFixed(0)} KB/s${eta}` : ""}`);
        last = { at: now, done };
      }
      callback(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(res.body as WebReadableStream<Uint8Array>), meter, createWriteStream(part, { flags: resumed ? "a" : "w" }));
}
