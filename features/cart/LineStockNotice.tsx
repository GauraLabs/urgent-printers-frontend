import { lineStockMessage, type LineStockState } from "./stock";

export function LineStockNotice({ state, unitLabel, compact = false }: { state: LineStockState | undefined; unitLabel?: string | null; compact?: boolean }) {
  if (!state) return null;
  return (
    <p role="status" className={`text-xs font-medium text-destructive ${compact ? "mt-1" : ""}`}>
      {lineStockMessage(state, unitLabel)}
    </p>
  );
}
