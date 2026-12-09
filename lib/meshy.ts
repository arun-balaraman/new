import "server-only";
import { serverEnv } from "./env";

// Meshy AI (https://www.meshy.ai) text-to-3D and image-to-3D API.
const BASE = "https://api.meshy.ai/openapi";

type Kind = "text" | "image";
const path = (k: Kind) => (k === "text" ? "/v2/text-to-3d" : "/v1/image-to-3d");

async function call(url: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${serverEnv.meshyApiKey}`, "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new MeshyError(res.status, body.slice(0, 300));
  }
  return res.json();
}

/** Meshy said no. status 401 = bad key, 402 = no credits or plan has no API access, 429 = busy. */
export class MeshyError extends Error {
  constructor(public status: number, public body: string) { super(`Meshy ${status}: ${body}`); }
}

/** Plain-English reason for the site owner (logs and /api/health). */
export function meshyProblem(e: unknown): string {
  if (e instanceof Error && e.message.includes("MESHY_API_KEY")) return "MESHY_API_KEY is not set in Vercel";
  if (e instanceof MeshyError) {
    if (e.status === 401) return "Meshy rejected the API key (401): check MESHY_API_KEY";
    if (e.status === 402) return "Meshy says no credits, or the plan has no API access (402): API keys need Meshy Pro or higher";
    if (e.status === 429) return "Meshy is busy or the task queue is full (429)";
    return `Meshy error ${e.status}`;
  }
  return "Could not reach Meshy";
}

/** Credits left on the Meshy account. Throws like any other call. */
export async function getBalance(): Promise<number> {
  const json = await call(`${BASE}/v2/balance`);
  return Number(json.balance ?? json.credits ?? NaN);
}

export async function startTask(kind: Kind, input: { prompt?: string; imageDataUri?: string }) {
  const body = kind === "text"
    ? { mode: "preview", prompt: input.prompt, should_remesh: true }
    : { image_url: input.imageDataUri, should_remesh: true, should_texture: false };
  const json = await call(BASE + path(kind), { method: "POST", body: JSON.stringify(body) });
  return String(json.result);
}

export async function getTask(kind: Kind, taskId: string) {
  if (!/^[A-Za-z0-9-]{1,100}$/.test(taskId)) throw new Error("bad task id");
  const json = await call(`${BASE}${path(kind)}/${taskId}`);
  const urls = json.model_urls ?? json.output?.model_urls ?? {};
  return {
    status: String(json.status) as "PENDING" | "IN_PROGRESS" | "SUCCEEDED" | "FAILED" | "CANCELED" | "EXPIRED",
    stl: urls.stl as string | undefined,
    glb: urls.glb as string | undefined,
    obj: urls.obj as string | undefined,
  };
}

/** Only download model files from Meshy's own hosts (prevents SSRF via a tampered URL). */
export function isTrustedAssetUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return url.protocol === "https:" && (url.hostname === "meshy.ai" || url.hostname.endsWith(".meshy.ai"));
  } catch { return false; }
}
