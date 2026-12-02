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
  if (!res.ok) throw new Error(`Meshy ${res.status}`);
  return res.json();
}

export async function startTask(kind: Kind, input: { prompt?: string; imageDataUri?: string }) {
  const body = kind === "text"
    ? { mode: "preview", prompt: input.prompt, art_style: "realistic", should_remesh: true }
    : { image_url: input.imageDataUri, should_remesh: true, should_texture: false };
  const json = await call(BASE + path(kind), { method: "POST", body: JSON.stringify(body) });
  return String(json.result);
}

export async function getTask(kind: Kind, taskId: string) {
  if (!/^[A-Za-z0-9-]{1,100}$/.test(taskId)) throw new Error("bad task id");
  const json = await call(`${BASE}${path(kind)}/${taskId}`);
  return {
    status: String(json.status) as "PENDING" | "IN_PROGRESS" | "SUCCEEDED" | "FAILED" | "CANCELED" | "EXPIRED",
    stl: json.model_urls?.stl as string | undefined,
    glb: json.model_urls?.glb as string | undefined,
    obj: json.model_urls?.obj as string | undefined,
  };
}

/** Only download model files from Meshy's own hosts (prevents SSRF via a tampered URL). */
export function isTrustedAssetUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return url.protocol === "https:" && (url.hostname === "meshy.ai" || url.hostname.endsWith(".meshy.ai"));
  } catch { return false; }
}
