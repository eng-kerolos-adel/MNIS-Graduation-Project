import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, clearTabSession, getAccessToken, request, setOnUnauthorized, setSessionTokens } from "@/lib/api/client";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("API client", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let fetchMock: ReturnType<typeof vi.fn<(...args: any[]) => Promise<Response>>>;

  beforeEach(() => {
    clearTabSession();
    fetchMock = vi.fn<(...args: any[]) => Promise<Response>>(); // eslint-disable-line @typescript-eslint/no-explicit-any
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setOnUnauthorized(null);
  });

  it("sends the bearer token and the web client header", async () => {
    setSessionTokens("at-1", "rt-1");
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));
    await expect(request("/me")).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/v1/me");
    expect(init.headers).toMatchObject({ Authorization: "Bearer at-1", "X-Client-Type": "web" });
  });

  it("shares one network call between identical concurrent GETs, each with its own copy", async () => {
    setSessionTokens("at-1");
    fetchMock.mockResolvedValueOnce(json(200, { items: [1] }));
    const [a, b] = await Promise.all([request<{ items: number[] }>("/x"), request<{ items: number[] }>("/x")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });

  it("never merges writes", async () => {
    fetchMock.mockImplementation(async () => json(200, {}));
    await Promise.all([request("/x", { method: "POST", body: {} }), request("/x", { method: "POST", body: {} })]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("refreshes once on 401 and retries with the new token", async () => {
    setSessionTokens("old", "rt-1");
    fetchMock
      .mockResolvedValueOnce(json(401, { message: "Unauthorized" }))
      .mockResolvedValueOnce(json(200, { accessToken: "new", refreshToken: "rt-2" }))
      .mockResolvedValueOnce(json(200, { ok: 1 }));
    await expect(request("/me")).resolves.toEqual({ ok: 1 });
    expect(fetchMock.mock.calls[1]![0]).toBe("/v1/auth/refresh");
    expect(fetchMock.mock.calls[2]![1].headers.Authorization).toBe("Bearer new");
    expect(getAccessToken()).toBe("new");
    expect(window.sessionStorage.getItem("mnis_tab_rt")).toBe("rt-2");
  });

  it("signs out when the refresh fails", async () => {
    setSessionTokens("old", "rt-1");
    const onUnauthorized = vi.fn();
    setOnUnauthorized(onUnauthorized);
    fetchMock
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(401, {}));
    await expect(request("/me")).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBeNull();
  });

  it("does not treat a wrong password or 2FA code as an expired session", async () => {
    const onUnauthorized = vi.fn();
    setOnUnauthorized(onUnauthorized);
    fetchMock.mockResolvedValue(json(401, { message: "INVALID_MFA_CODE" }));
    await expect(request("/auth/mfa/verify", { method: "POST", body: {} })).rejects.toMatchObject({
      status: 401,
      code: "INVALID_MFA_CODE",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("joins validation messages into the error code", async () => {
    fetchMock.mockResolvedValueOnce(json(400, { message: ["a", "b"] }));
    await expect(request("/x", { method: "POST" })).rejects.toMatchObject({ status: 400, code: "a, b" });
  });
});
