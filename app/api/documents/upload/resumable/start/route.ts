import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { logSafeOperationalEvent } from "@/lib/observability/safe-log";
import { getDriveAccessToken, initiateResumablePdfUpload } from "@/lib/drive/google";
import { encryptDriveUploadSession } from "@/lib/drive/crypto";
import { MAX_UPLOAD_BYTES, MAX_DOCUMENT_PAGES, safeFileName } from "@/lib/documents/upload-limits";
import { getRemainingRequestTimeoutMs } from "@/lib/http/request-deadline";

export const runtime = "nodejs";
export const maxDuration = 60;

const UPLOAD_START_BUDGET_MS = 45_000;
const UPLOAD_START_SUPABASE_TIMEOUT_MS = 8_000;
const UPLOAD_START_BODY_TIMEOUT_MS = 8_000;

function jsonNoStore(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "private, no-store, max-age=0");
  headers.set("Pragma", "no-cache");
  return NextResponse.json(body, { ...init, headers });
}

const MAX_START_BODY_BYTES = 16 * 1024;

async function readStartRequestBody(request: Request, signal?: AbortSignal) {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_START_BODY_BYTES)) {
    throw new Error("Upload session request is too large.");
  }
  if (!request.body) throw new Error("Upload session request body is missing.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const cancelReader = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener("abort", cancelReader, { once: true });
  try {
    if (signal?.aborted) {
      await reader.cancel().catch(() => undefined);
      throw new Error("Upload session request read timed out.");
    }
    while (true) {
      if (signal?.aborted) throw new Error("Upload session request read timed out.");
      const { done, value } = await reader.read();
      if (signal?.aborted) throw new Error("Upload session request read timed out.");
      if (done) break;
      total += value.byteLength;
      if (total > MAX_START_BODY_BYTES) {
        await reader.cancel();
        throw new Error("Upload session request is too large.");
      }
      chunks.push(value);
    }
  } finally {
    signal?.removeEventListener("abort", cancelReader);
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Upload session request must be a JSON object.");
  }
  return parsed as {
    fileName?: string;
    fileSizeBytes?: number;
    sha256?: string;
    pageCount?: number | null;
  };
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return jsonNoStore({ error: "Forbidden" }, { status: 403 });
  }

  const processingDeadlineAt = Date.now() + UPLOAD_START_BUDGET_MS;

  let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  let authenticatedUserId: string;
  try {
    supabase = await createSupabaseServerClient({
      deadlineAt: processingDeadlineAt,
      requestTimeoutMs: UPLOAD_START_SUPABASE_TIMEOUT_MS,
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return jsonNoStore({ error: "Sign in to upload documents." }, { status: 401 });
    authenticatedUserId = user.id;
  } catch {
    logSafeOperationalEvent("document_upload_auth_unavailable", { route: "/api/documents/upload/resumable/start", errorCode: "UPLOAD_AUTH_UNAVAILABLE" });
    return jsonNoStore({ error: "Sign-in verification is temporarily unavailable. Try again shortly." }, { status: 503 });
  }

  try {
    const body = await readStartRequestBody(
      request,
      AbortSignal.timeout(getRemainingRequestTimeoutMs(UPLOAD_START_BODY_TIMEOUT_MS, processingDeadlineAt)),
    );
    const fileSizeBytes = body.fileSizeBytes;
    const sha256 = body.sha256;
    if (!Number.isSafeInteger(fileSizeBytes) || !fileSizeBytes || fileSizeBytes < 1 || fileSizeBytes > MAX_UPLOAD_BYTES) {
      return jsonNoStore({ error: "Files must be between 1 byte and 50 MB." }, { status: 400 });
    }
    if (typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256)) {
      return jsonNoStore({ error: "The file checksum is invalid." }, { status: 400 });
    }
    if (body.pageCount !== null && body.pageCount !== undefined &&
        (!Number.isInteger(body.pageCount) || body.pageCount < 1 || body.pageCount > MAX_DOCUMENT_PAGES)) {
      return jsonNoStore({ error: "Documents must contain no more than 100 pages." }, { status: 400 });
    }

    const fileName = safeFileName(typeof body.fileName === "string" ? body.fileName : "");
    if (!fileName.toLowerCase().endsWith(".pdf")) {
      return jsonNoStore({ error: "Only normalized PDF documents can be archived." }, { status: 400 });
    }

    let duplicate: { id: string } | null = null;
    try {
      const result = await supabase
        .from("documents").select("id").eq("owner_id", authenticatedUserId).eq("sha256", sha256).maybeSingle();
      if (result.error) {
        logSafeOperationalEvent("document_upload_duplicate_check_failed", { route: "/api/documents/upload/resumable/start", errorCode: "UPLOAD_DUPLICATE_CHECK_FAILED" });
        return jsonNoStore({ error: "Could not check for duplicate documents." }, { status: 503 });
      }
      duplicate = result.data;
    } catch {
      logSafeOperationalEvent("document_upload_duplicate_check_failed", { route: "/api/documents/upload/resumable/start", errorCode: "UPLOAD_DUPLICATE_CHECK_FAILED" });
      return jsonNoStore({ error: "Could not check for duplicate documents. Try again shortly." }, { status: 503 });
    }
    if (duplicate) return jsonNoStore({ duplicate: true }, { status: 409 });

    const accessToken = await getDriveAccessToken({ ownerId: authenticatedUserId, deadlineAt: processingDeadlineAt });

    let uploadAllowed: boolean | null = null;
    try {
      const quota = await supabase.rpc("consume_document_upload_quota");
      if (quota.error) throw new Error("quota rpc returned an error");
      uploadAllowed = quota.data;
    } catch {
      logSafeOperationalEvent("document_upload_quota_unavailable", { route: "/api/documents/upload/resumable/start", errorCode: "UPLOAD_QUOTA_RPC_FAILED" });
      return jsonNoStore({ error: "Upload protection is temporarily unavailable. Try again shortly." }, { status: 503 });
    }
    if (!uploadAllowed) {
      logSafeOperationalEvent("document_upload_quota_exhausted", { route: "/api/documents/upload/resumable/start", errorCode: "UPLOAD_QUOTA_REACHED" });
      return jsonNoStore({ error: "Upload limit reached: no more than 10 new documents per hour or 50 per day. Try again later." }, { status: 429 });
    }

    const sessionUri = await initiateResumablePdfUpload({ accessToken, fileName, fileSizeBytes, deadlineAt: processingDeadlineAt });
    const sessionToken = encryptDriveUploadSession(JSON.stringify({
      ownerId: authenticatedUserId,
      sessionUri,
      fileName,
      fileSizeBytes,
      sha256,
      pageCount: body.pageCount ?? null,
      expiresAt: Date.now() + 6 * 24 * 60 * 60 * 1000,
    }));

    return jsonNoStore({ sessionToken, chunkSize: 1024 * 1024 });
  } catch (error) {
    if (error instanceof Error && error.message === "Upload session request is too large.") {
      return jsonNoStore({ error: error.message }, { status: 413 });
    }
    if (error instanceof Error && error.message === "Upload session request read timed out.") {
      return jsonNoStore({ error: "Upload session request timed out. Try again." }, { status: 503 });
    }
    if (error instanceof SyntaxError || error instanceof TypeError ||
        (error instanceof Error && (
          error.message === "Upload session request must be a JSON object." ||
          error.message === "Upload session request body is missing."
        ))) {
      return jsonNoStore({ error: "Upload session request is invalid." }, { status: 400 });
    }
    logSafeOperationalEvent("upload_session_start_failed", { route: "/api/documents/upload/resumable/start", errorCode: "UPLOAD_SESSION_START_FAILED" });
    return jsonNoStore({ error: "Could not start the Google Drive upload. Check your connection and try again." }, { status: 500 });
  }
}
