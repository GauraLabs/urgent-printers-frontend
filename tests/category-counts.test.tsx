import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CategoryRail } from "@/features/home/CategoryRail";
import type { Category } from "@/types";

const cat = (id: string, productCount: number): Category => ({
  id, slug: id, name: id, description: "", imageUrl: null, productCount,
});

describe("home category cards", () => {
  it("counts one product in the singular", () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    render(<CategoryRail categories={[cat("a", 1), cat("b", 2)]} />);
    expect(screen.getByText("1 product")).toBeInTheDocument();
    expect(screen.getByText("2 products")).toBeInTheDocument();
  });
});
