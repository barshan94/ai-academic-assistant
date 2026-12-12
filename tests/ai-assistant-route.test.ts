import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  createSupabaseServerClientMock,
  getUserMock,
  fromMock,
  rpcMock,
  fetchMock,
} = vi.hoisted(() => ({
  createSupabaseServerClientMock: vi.fn(),
  getUserMock: vi.fn(),
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

import { POST } from "@/app/api/ai/assistant/route";

const originalEnv = {
  aiEnabled: process.env.AI_ENABLED,
  apiKey: process.env.AI_API_KEY,
  model: process.env.AI_MODEL,
  baseUrl: process.env.AI_BASE_URL,
};

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function makeRequest(body: Record<string, unknown> = {
  task: "solve",
  questionText: "Explain the principle of moments.",
}) {
  return new Request("https://academic.example/api/ai/assistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  getUserMock.mockReset().mockResolvedValue({
    data: { user: { id: "13000000-0000-4000-8000-000000000001" } },
    error: null,
  });
  fromMock.mockReset();
  rpcMock.mockReset();
  fetchMock.mockReset();
  createSupabaseServerClientMock.mockReset().mockResolvedValue({
    auth: { getUser: getUserMock },
    from: fromMock,
    rpc: rpcMock,
  });
  vi.stubGlobal("fetch", fetchMock);

  process.env.AI_ENABLED = "false";
  process.env.AI_API_KEY = "test-provider-key";
  process.env.AI_MODEL = "test-model";
  process.env.AI_BASE_URL = "https://provider.example/v1";
});

afterEach(() => {
  restoreEnv("AI_ENABLED", originalEnv.aiEnabled);
  restoreEnv("AI_API_KEY", originalEnv.apiKey);
  restoreEnv("AI_MODEL", originalEnv.model);
  restoreEnv("AI_BASE_URL", originalEnv.baseUrl);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AI assistant route cost gate", () => {
  it.each([undefined, "", "false", "TRUE", "True", " true ", "1", "yes"])(
    "fails closed when AI_ENABLED is %s even if provider credentials exist",
    async (enabled) => {
      if (enabled === undefined) delete process.env.AI_ENABLED;
      else process.env.AI_ENABLED = enabled;

      const response = await POST(makeRequest());

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "AI generation is disabled. No provider request was made.",
        code: "AI_DISABLED",
      });
      expect(fromMock).not.toHaveBeenCalled();
      expect(rpcMock).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("requires authentication before returning the AI-disabled response", async () => {
    getUserMock.mockResolvedValue({
      data: { user: null },
      error: null,
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Authentication required." });
    expect(fromMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still requires provider credentials after the explicit opt-in", async () => {
    process.env.AI_ENABLED = "true";
    delete process.env.AI_API_KEY;
    delete process.env.AI_MODEL;
    delete process.env.AI_BASE_URL;

    const response = await POST(makeRequest());

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      code: "AI_PROVIDER_NOT_CONFIGURED",
    });
    expect(fromMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks an unapproved saved question before quota consumption or provider access", async () => {
    process.env.AI_ENABLED = "true";
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          question_text: "Explain the principle of moments.",
          subject: "Physics",
          qualification: "O Level",
          chapter: "Moments",
          topic: "Principle of moments",
          review_status: "pending",
        },
        error: null,
      }),
    };
    fromMock.mockReturnValue(query);

    const response = await POST(makeRequest({
      task: "solve",
      questionId: "23000000-0000-4000-8000-000000000001",
      language: "english",
    }));

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: "QUESTION_NOT_APPROVED" });
    expect(fromMock).toHaveBeenCalledOnce();
    expect(query.eq).toHaveBeenCalledWith("id", "23000000-0000-4000-8000-000000000001");
    expect(query.eq).toHaveBeenCalledWith("owner_id", "13000000-0000-4000-8000-000000000001");
    expect(rpcMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not reveal or process a saved question outside the authenticated owner's scope", async () => {
    process.env.AI_ENABLED = "true";
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    fromMock.mockReturnValue(query);

    const response = await POST(makeRequest({
      task: "solve",
      questionId: "23000000-0000-4000-8000-000000000099",
      language: "english",
    }));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Question not found in your library." });
    expect(query.eq).toHaveBeenCalledWith("id", "23000000-0000-4000-8000-000000000099");
    expect(query.eq).toHaveBeenCalledWith("owner_id", "13000000-0000-4000-8000-000000000001");
    expect(rpcMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
