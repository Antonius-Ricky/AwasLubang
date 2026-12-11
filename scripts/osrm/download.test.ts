import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { downloadFile } from "./download";

const body = Buffer.from(Array.from({ length: 300_000 }, (_, i) => (i * 7) % 256));
const md5 = createHash("md5").update(body).digest("hex");

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/** A local server; `answer` gets the byte the client asked to start from and the request number. */
async function serve(answer: (res: ServerResponse, from: number, call: number) => void) {
  let calls = 0;
  const server = createServer((req, res) => answer(res, Number(/bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0), ++calls));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))));
  const dir = mkdtempSync(join(tmpdir(), "osrm-download-"));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/area.osm.pbf`, dest: join(dir, "area.osm.pbf"), calls: () => calls };
}

/** Sends the body from byte `from`, like a server that can resume, and drops the connection at byte `dropAt`. */
function send(res: ServerResponse, from: number, dropAt = body.length) {
  res.writeHead(from ? 206 : 200, { "Content-Length": String(body.length - from) });
  if (dropAt >= body.length) return res.end(body.subarray(from));
  // Give the client time to save what arrived before the connection drops.
  res.write(body.subarray(from, dropAt), () => setTimeout(() => res.socket?.destroy(), 50));
}

describe("downloadFile", () => {
  it("resumes by itself where the connection dropped, then checks the MD5", async () => {
    const s = await serve((res, from, call) => send(res, from, call === 1 ? 100_000 : undefined));
    const lines: string[] = [];
    await downloadFile(s.url, s.dest, md5, (line) => lines.push(line), 10);
    expect(readFileSync(s.dest).equals(body)).toBe(true);
    expect(existsSync(`${s.dest}.part`)).toBe(false);
    expect(s.calls()).toBe(2);
    expect(lines.join("\n")).toMatch(/connection dropped \(terminated[\s\S]*Resuming after 0\.1 MB/);
  });

  it("gives up after five attempts in a row without new bytes, keeping the part for the next run", async () => {
    const s = await serve((res, from, call) => (call === 1 ? send(res, from, 50_000) : res.socket?.destroy()));
    await expect(downloadFile(s.url, s.dest, md5, () => {}, 10)).rejects.toThrow(/^The download stopped at 0\.0 MB \(.+\)\. Run again to resume\.$/);
    expect(s.calls()).toBe(6);
    const part = readFileSync(`${s.dest}.part`);
    expect(part.length).toBeGreaterThan(0);
    expect(part.equals(body.subarray(0, part.length))).toBe(true);
  });

  it("does not try again after an HTTP error", async () => {
    const s = await serve((res) => res.writeHead(404).end());
    await expect(downloadFile(s.url, s.dest, md5, () => {}, 10)).rejects.toThrow(/HTTP 404$/);
    expect(s.calls()).toBe(1);
  });
});
