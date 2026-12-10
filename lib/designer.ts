import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { serverEnv } from "./env";

/**
 * Link to the 3D model designer project.
 * - The designer pulls customer ideas from GET /api/designer/requests (Bearer DESIGNER_API_KEY).
 * - The designer pushes each day's models to POST /api/designer/models for the home page.
 * - Optionally, each new idea/change is pushed to DESIGNER_WEBHOOK_URL as it happens.
 */
export function designerAuthorized(req: Request): boolean {
  return bearerMatches(req, serverEnv.designerApiKey);
}

/** For the 3DPAS slicer on the shop PC (SLICER_API_KEY, or DESIGNER_API_KEY if that's unset). */
export function slicerAuthorized(req: Request): boolean {
  return bearerMatches(req, serverEnv.slicerApiKey);
}

function bearerMatches(req: Request, key: string): boolean {
  if (key.length < 24) return false; // feed is off until a strong key is set
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(got), b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type DesignerEvent = {
  type: "request.created" | "request.revised";
  request_id: string;
  revision: number;
  customer_id: string;
  prompt: string;
  generation_id: string;
  created_at: string;
};

/** Best-effort push; the designer can always catch up by pulling /api/designer/requests. */
export async function notifyDesigner(event: DesignerEvent): Promise<void> {
  const url = serverEnv.designerWebhookUrl;
  const key = serverEnv.designerApiKey;
  if (!url || !key) return;
  const body = JSON.stringify(event);
  const sig = createHmac("sha256", key).update(body).digest("hex");
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Filamint-Signature": `sha256=${sig}` },
      body,
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
  } catch (e) {
    console.error("designer webhook", (e as Error).message);
  }
}
