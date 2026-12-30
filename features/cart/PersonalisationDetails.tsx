"use client";

import { useEffect, useState } from "react";
import { fetchProductOnce } from "./rateResolver";
import { personalisationEntries } from "@/lib/templateFields";
import { cn } from "@/lib/utils";
import type { TemplateField } from "@/types";

interface PersonalisationDetailsProps {
  data: Record<string, string> | undefined;
  productSlug: string;
  className?: string;
}

/** What the customer typed, as "label: value" lines. Renders nothing when no field was filled. */
export function PersonalisationDetails({ data, productSlug, className }: PersonalisationDetailsProps) {
  const [fields, setFields] = useState<TemplateField[]>([]);
  const filled = personalisationEntries(data).length > 0;

  useEffect(() => {
    if (!filled) return;
    let cancelled = false;
    void fetchProductOnce(productSlug).then((result) => {
      if (!cancelled && result.status === "ok") setFields(result.product.templateFields);
    });
    return () => {
      cancelled = true;
    };
  }, [filled, productSlug]);

  if (!filled) return null;

  return (
    <dl className={cn("text-xs space-y-0.5 [overflow-wrap:anywhere]", className)}>
      {personalisationEntries(data, fields).map((entry) => (
        <div key={entry.id}>
          <dt className="inline text-muted-foreground">{entry.label}: </dt>
          <dd className="inline font-medium text-foreground whitespace-pre-wrap">{entry.value}</dd>
        </div>
      ))}
    </dl>
  );
}
