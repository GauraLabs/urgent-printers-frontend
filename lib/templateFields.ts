import type { TemplateField } from "@/types";

// Applied when the admin left max_length empty, so a personalisation input can't take unbounded text.
export const DEFAULT_TEMPLATE_FIELD_MAX_LENGTH = 100;

// The server hard-caps multiline fields at 500 characters.
export const MULTILINE_FIELD_MAX_LENGTH = 500;

export function fieldMaxLength(field: Pick<TemplateField, "maxLength" | "type">): number {
  const cap = field.maxLength && field.maxLength > 0 ? field.maxLength : DEFAULT_TEMPLATE_FIELD_MAX_LENGTH;
  return field.type === "multiline" ? Math.min(cap, MULTILINE_FIELD_MAX_LENGTH) : cap;
}

const MINOR_WORDS = new Set(["a", "an", "and", "at", "for", "in", "of", "on", "or", "the", "to"]);

// The admin derives a field id from its label ("Couple Name " -> "couple_name_"), so this reverses it well enough
// for when the product (and so the real label) can't be read.
export function humanizeFieldId(id: string): string {
  const words = id.split(/[_\-\s]+/).filter(Boolean);
  if (words.length === 0) return "Personalisation";
  return words
    .map((w, i) => (i > 0 && MINOR_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

export interface PersonalisationEntry {
  id: string;
  label: string;
  value: string;
}

/** Filled personalisation values, in the product's field order when its fields are known. */
export function personalisationEntries(
  data: Record<string, string> | undefined,
  fields: Pick<TemplateField, "id" | "label">[] = []
): PersonalisationEntry[] {
  if (!data) return [];
  const order = fields.map((f) => f.id);
  const rank = (id: string): number => (order.includes(id) ? order.indexOf(id) : order.length);
  return Object.entries(data)
    .filter(([, value]) => typeof value === "string" && value.trim() !== "")
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([id, value]) => ({
      id,
      label: fields.find((f) => f.id === id)?.label.trim() || humanizeFieldId(id),
      value: value.trim(),
    }));
}

export function trimTemplateData(data: Record<string, string> | undefined): Record<string, string> | undefined {
  if (!data) return data;
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.trim()]));
}
