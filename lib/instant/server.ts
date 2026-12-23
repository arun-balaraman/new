import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Engine } from "./engine";
import { buildDesign, type Params, type Tool } from "./tools";
import { packDesign } from "./pack";

let engine: Promise<Engine> | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** Builds the files on our own server from the settings alone, so nothing a browser sends is ever stored. */
export function makeDesignZip(tool: Tool, params: Params): Promise<Uint8Array> {
  engine ??= Engine.create(async (name) => {
    const b = await readFile(join(process.cwd(), "public", "instant", name));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }).catch((e) => { engine = null; throw e; });
  // One at a time: designs share the engine's memory, which is cleared after each one.
  const run = queue.then(async () => packDesign(tool, params, await buildDesign(await engine!, tool, params)));
  queue = run.catch(() => {});
  return run;
}
