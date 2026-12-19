import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { clearPageCache, useCachedState } from "@/lib/hooks/useCachedState";

describe("useCachedState", () => {
  it("starts from the initial value and reports no cache", () => {
    clearPageCache();
    const { result } = renderHook(() => useCachedState("page:a", [] as number[]));
    expect(result.current[0]).toEqual([]);
    expect(result.current[2]).toBe(false);
  });

  it("shows the last value instantly when the screen is opened again", () => {
    clearPageCache();
    const first = renderHook(() => useCachedState("page:b", 0));
    act(() => first.result.current[1](5));
    act(() => first.result.current[1]((n) => n + 1));
    first.unmount();

    const again = renderHook(() => useCachedState("page:b", 0));
    expect(again.result.current[0]).toBe(6);
    expect(again.result.current[2]).toBe(true);
  });

  it("keeps screens apart and forgets everything on sign-out", () => {
    clearPageCache();
    const a = renderHook(() => useCachedState("page:c", "x"));
    act(() => a.result.current[1]("cached"));
    expect(renderHook(() => useCachedState("page:d", "fresh")).result.current[0]).toBe("fresh");
    clearPageCache();
    expect(renderHook(() => useCachedState("page:c", "x")).result.current[0]).toBe("x");
  });
});
