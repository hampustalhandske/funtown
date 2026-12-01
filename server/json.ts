/** True for an object with fields: not null, not a list. */
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The JSON object in `text`; throws "input is not a JSON object" when it holds anything else. */
export function parseObject(text: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // Not JSON: `value` stays undefined, which is refused below.
  }
  if (!isObject(value)) throw new Error("input is not a JSON object");
  return value;
}
