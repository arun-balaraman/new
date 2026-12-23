/**
 * Works out which instant tool fits an idea a customer typed, and fills in what it can
 * ("name sign for Lily, 18 cm wide"). Plain word matching: instant and free. Returns null when
 * nothing fits, and the idea goes to the designer as before.
 */
import { cleanParams, defaults, TOOLS, type Params, type Tool } from "./tools";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, word: string) => new RegExp(`(^|[^a-z])${esc(word)}(s|es)?(?![a-z])`, "i").test(text);

// Asks for something sculpted or custom that a plain tool would get wrong.
const CUSTOM = /\b(shaped like|in the shape of|look(s|ing)? like|like an? |character|figurine|statue|dragon|cat|dog|dinosaur|animal|logo|photo|picture|skull|car)\b/i;

export type Match = { tool: Tool; params: Params; exact: boolean };

export function matchIdea(idea: string): Match | null {
  const text = idea.toLowerCase();
  let best: { tool: Tool; word: string } | null = null;
  for (const tool of TOOLS) for (const word of tool.words) if (has(text, word) && (!best || word.length > best.word.length)) best = { tool, word };
  if (!best) return null;
  const { tool } = best;
  const raw: Record<string, unknown> = { ...defaults(tool) };

  const textField = tool.fields.find((f) => f.type === "text");
  if (textField) {
    const said = idea.match(/["“”']([^"“”']{1,30})["“”']/)?.[1]
      ?? idea.match(/\b(?:saying|says|say|named|called|reading|reads|with the (?:name|word|letter|text)|for|name|letter)\s+((?:[A-Z][\w'-]*)(?:\s+[A-Z][\w'-]*)*)/)?.[1];
    if (said) raw[textField.key] = said;
  }

  // "120 x 80 x 40 mm" fills the box in order; "18 cm wide" goes to the field it names.
  const mm = (v: string, unit?: string) => Number(v) * (unit?.toLowerCase().startsWith("c") ? 10 : 1);
  const ranges = tool.fields.filter((f) => f.type === "range");
  const dims = idea.match(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?(?:\s*[x×]\s*(\d+(?:\.\d+)?))?\s*(mm|cm)?/i);
  if (dims) {
    [dims[1], dims[2], dims[3]].forEach((v, i) => { if (v && ranges[i]?.unit === "mm") raw[ranges[i].key] = mm(v, dims[4]); });
  } else {
    const NAMED: [RegExp, string[]][] = [
      [/^\s*(wide|width|across|diameter|in diameter)/i, ["width", "size"]], [/^\s*(long|length)/i, ["length", "width", "shelf"]],
      [/^\s*(tall|high|height)/i, ["height", "back"]], [/^\s*(deep|depth)/i, ["reach", "height"]], [/^\s*(thick)/i, ["thickness"]],
    ];
    for (const m of idea.matchAll(/(\d+(?:\.\d+)?)\s*(mm|cm|millimetres?|centimetres?)\b/gi)) {
      const after = idea.slice(m.index + m[0].length);
      const keys = NAMED.find(([re]) => re.test(after))?.[1];
      const field = keys ? keys.map((k) => ranges.find((f) => f.key === k)).find(Boolean) : ranges[0]?.unit === "mm" ? ranges[0] : undefined;
      if (field) raw[field.key] = mm(m[1], m[2]);
    }
  }
  for (const f of tool.fields) {
    if (f.type === "select" && f.key !== "font") { const o = f.options.find((o) => has(text, o.value)); if (o) raw[f.key] = o.value; }
    if (f.type === "toggle" && new RegExp(`\\b(no|without)( a| an)? ${f.key}`, "i").test(text)) raw[f.key] = false;
  }
  return { tool, params: cleanParams(tool, raw), exact: !CUSTOM.test(idea) };
}

/** Settings as a link, so a design survives signing in and can be shared. */
export const toolHref = (tool: Tool, params: Params) =>
  `/make/${tool.id}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`;
