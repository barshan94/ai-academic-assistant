import { afterEach, describe, expect, it, vi } from "vitest";

const { createServerClientMock, cookiesMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
  cookiesMock: vi.fn(async () => ({
    getAll: () => [],
    set: vi.fn(),
  })),
}));

vi.mock("@supabase/ssr", () => ({ createServerClient: createServerClientMock }));
vi.mock("next/headers", () => ({ cookies: cookiesMock }));
vi.mock("@/lib/supabase/env", () => ({
  getPublicSupabaseEnv: () => ({
    NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-test-key",
  }),
}));

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { supabaseFetch } from "@/lib/supabase/fetch";

describe("cookie-backed Supabase server client", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("uses the shared redirect-rejecting transport", async () => {
    createServerClientMock.mockReturnValue({} as never);

    await createSupabaseServerClient();

    const options = createServerClientMock.mock.calls[0][2] as {
      global: { fetch: typeof fetch };
    };
    expect(options.global.fetch).toBe(supabaseFetch);
  });

  it("applies the shared request deadline when one is supplied", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    createServerClientMock.mockReturnValue({} as never);

    await createSupabaseServerClient({
      deadlineAt: Date.now() + 5_000,
      requestTimeoutMs: 1_000,
    });

    const options = createServerClientMock.mock.calls[0][2] as {
      global: { fetch: typeof fetch };
    };
    expect(options.global.fetch).not.toBe(supabaseFetch);

    await options.global.fetch("https://project.supabase.co/rest/v1/profiles", {});
    const requestInit = fetchMock.mock.calls[0]?.[1];
    expect(requestInit?.redirect).toBe("error");
    expect(requestInit?.signal).toBeInstanceOf(AbortSignal);
  });
});
