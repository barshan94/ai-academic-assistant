import { afterEach, describe, expect, it, vi } from "vitest";
import { initiateResumablePdfUpload } from "@/lib/drive/google";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Google Drive upload-start deadline", () => {
  it("does not create a Drive session after the shared deadline expires", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    await expect(initiateResumablePdfUpload({
      accessToken: "access-token",
      fileName: "Physics.pdf",
      fileSizeBytes: 1234,
      deadlineAt: Date.now() - 1,
    })).rejects.toThrow("REQUEST_DEADLINE_EXCEEDED");

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
