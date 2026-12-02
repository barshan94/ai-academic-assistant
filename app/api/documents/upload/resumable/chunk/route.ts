import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/service-role";
import { logSafeOperationalEvent } from "@/lib/observability/safe-log";
import { decryptDriveUploadSession } from "@/lib/drive/crypto";
import { getDriveAccessToken, sendResumablePdfChunk, deleteDriveFile, downloadOriginalPdfFromDrive, isGoogleDriveUploadSessionUri } from "@/lib/drive/google";
import { isValidDriveChunk, parseDriveUploadOffset, readDriveUploadChunk } from "@/lib/drive/resumable-upload";
import { MAX_UPLOAD_BYTES, MAX_DOCUMENT_PAGES, safeFileName } from "@/lib/documents/upload-limits";
import { getRemainingRequestTimeoutMs } from "@/lib/http/request-deadline";

export const runtime = "nodejs";
export const maxDuration = 60;

// Bound authentication, body reading, OAuth, Drive transfer and original-PDF
// verification to 45 seconds. Keep a separate 12-second window for registration
// or safe cleanup, leaving a small response margin inside the 60-second limit.
const UPLOAD_PROCESSING_BUDGET_MS = 45_000;
const UPLOAD_FINALIZATION_RESERVE_MS = 12_000;
const UPLOAD_SUPABASE_REQUEST_TIMEOUT_MS = 8_000;
const UPLOAD_BODY_READ_TIMEOUT_MS = 8_000;

function jsonNoStore(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "private, no-store, max-age=0");
  headers.set("Pragma", "no-cache");
  return NextResponse.json(body, { ...init, headers });
}

type UploadSession = {
  ownerId: string;
  sessionUri: string;
  fileName: string;
  fileSizeBytes: number;
  sha256: string;
  pageCount: number | null;
  expiresAt: number;
};

async function saveCompletedUpload(
  session: UploadSession,
  file: { id?: string; webViewLink?: string; mimeType?: string; size?: string },
  accessToken: string,
  processingDeadlineAt: number,
  finalizationDeadlineAt: number,
) {
  if (!file.id) throw new Error("Google Drive completed the upload without returning a file ID.");
  if (file.mimeType !== "application/pdf" || Number(file.size) !== session.fileSizeBytes) {
    await deleteDriveFile(accessToken, file.id, finalizationDeadlineAt);
    throw new Error("Google Drive returned a file with an unexpected type or size. The incomplete archive was removed.");
  }

  // Reuse the already refreshed owner token. The original bytes must be
  // verified within the same processing deadline before trusted metadata is
  // registered; a timeout leaves the Drive object available for status retry.
  await downloadOriginalPdfFromDrive({
    accessToken,
    driveFileId: file.id,
    expectedSizeBytes: session.fileSizeBytes,
    expectedSha256: session.sha256,
    deadlineAt: processingDeadlineAt,
  });

  // Registration gets a bounded finalization window. If its response is lost,
  // preserve the Drive object and let a later status query reconcile the RPC.
  const serviceRoleSupabase = createSupabaseServiceRoleClient({
    deadlineAt: finalizationDeadlineAt,
    requestTimeoutMs: UPLOAD_SUPABASE_REQUEST_TIMEOUT_MS,
  });
  const { data: registrations, error: registrationError } = await serviceRoleSupabase.rpc("register_uploaded_document", {
    p_owner_id: session.ownerId,
    p_file_name: session.fileName,
    p_file_size_bytes: session.fileSizeBytes,
    p_sha256: session.sha256,
    p_drive_file_id: file.id,
    p_drive_web_view_link: file.webViewLink ?? null,
    p_page_count: session.pageCount,
  });
  const registration = registrations?.[0];

  if (
    registrationError ||
    !registration?.document_id ||
    typeof registration.duplicate !== "boolean"
  ) {
    // The database may have committed even if the response was lost. Do not
    // delete the Drive object here: that could leave a committed row dangling.
    throw new Error("The uploaded file could not be registered safely. Retry the upload to reconcile its status.");
  }

  if (registration.duplicate && registration.stored_drive_file_id !== file.id) {
    await deleteDriveFile(accessToken, file.id, finalizationDeadlineAt);
  }

  return {
    documentId: registration.document_id,
    duplicate: registration.duplicate,
  };
}

function isValidUploadSession(value: unknown): value is UploadSession {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const session = value as Partial<UploadSession>;
  if (
    typeof session.ownerId !== "string" || !session.ownerId ||
    typeof session.fileName !== "string" || safeFileName(session.fileName) !== session.fileName ||
    !session.fileName.toLowerCase().endsWith(".pdf") ||
    !Number.isSafeInteger(session.fileSizeBytes) || (session.fileSizeBytes ?? 0) < 1 ||
    (session.fileSizeBytes ?? 0) > MAX_UPLOAD_BYTES ||
    typeof session.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(session.sha256) ||
    !(session.pageCount === null || (typeof session.pageCount === "number" && Number.isInteger(session.pageCount) && session.pageCount >= 1 && session.pageCount <= MAX_DOCUMENT_PAGES)) ||
    !Number.isSafeInteger(session.expiresAt) || (session.expiresAt ?? 0) <= Date.now() ||
    typeof session.sessionUri !== "string"
  ) return false;

  return isGoogleDriveUploadSessionUri(session.sessionUri);
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return jsonNoStore({ error: "Forbidden" }, { status: 403 });
  }

  const processingDeadlineAt = Date.now() + UPLOAD_PROCESSING_BUDGET_MS;
  const finalizationDeadlineAt = processingDeadlineAt + UPLOAD_FINALIZATION_RESERVE_MS;

  let authenticatedUserId: string;
  try {
    const supabase = await createSupabaseServerClient({
      deadlineAt: processingDeadlineAt,
      requestTimeoutMs: UPLOAD_SUPABASE_REQUEST_TIMEOUT_MS,
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return jsonNoStore({ error: "Sign in to continue this upload." }, { status: 401 });
    authenticatedUserId = user.id;
  } catch {
    logSafeOperationalEvent("upload_chunk_auth_unavailable", {
      route: "/api/documents/upload/resumable/chunk",
      errorCode: "UPLOAD_AUTH_UNAVAILABLE",
    });
    return jsonNoStore({ error: "Sign-in verification is temporarily unavailable. Resume this upload shortly." }, { status: 503 });
  }

  const encryptedSession = request.headers.get("x-upload-session");
  if (!encryptedSession) return jsonNoStore({ error: "Upload session is missing." }, { status: 400 });

  let session: UploadSession;
  try {
    const decoded: unknown = JSON.parse(decryptDriveUploadSession(encryptedSession));
    if (!isValidUploadSession(decoded)) throw new Error("Invalid upload session payload.");
    session = decoded;
  } catch {
    return jsonNoStore({ error: "Upload session is invalid or expired." }, { status: 400 });
  }

  if (session.ownerId !== authenticatedUserId) return jsonNoStore({ error: "This upload belongs to another account." }, { status: 403 });
  if (!Number.isSafeInteger(session.fileSizeBytes) || session.fileSizeBytes < 1 ||
      session.fileSizeBytes > MAX_UPLOAD_BYTES || session.expiresAt < Date.now()) {
    return jsonNoStore({ error: "Upload session has expired. Start the upload again." }, { status: 410 });
  }

  const contentRange = request.headers.get("content-range");
  if (!contentRange) return jsonNoStore({ error: "Content-Range is required." }, { status: 400 });

  let bytes: Uint8Array;
  try {
    bytes = await readDriveUploadChunk(
      request.body,
      AbortSignal.timeout(getRemainingRequestTimeoutMs(UPLOAD_BODY_READ_TIMEOUT_MS, processingDeadlineAt)),
    );
  } catch (error) {
    if (error instanceof Error && error.message === "Upload chunk exceeds the 1 MB server limit.") {
      return jsonNoStore({ error: error.message }, { status: 413 });
    }
    logSafeOperationalEvent("upload_chunk_body_read_failed", {
      route: "/api/documents/upload/resumable/chunk",
      errorCode: "UPLOAD_CHUNK_BODY_READ_FAILED",
    });
    return jsonNoStore({ error: "Could not read this upload chunk. Resume the upload and retry." }, { status: 503 });
  }

  const query = contentRange === "bytes */" + session.fileSizeBytes && bytes.byteLength === 0;
  if (!query && !isValidDriveChunk({
    contentRange,
    byteLength: bytes.byteLength,
    totalBytes: session.fileSizeBytes,
  })) {
    return jsonNoStore({ error: "Upload chunk size or byte range is invalid." }, { status: 400 });
  }
  if (!query && contentRange.startsWith("bytes 0-") &&
      new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    return jsonNoStore({ error: "The uploaded content does not have a valid PDF signature." }, { status: 400 });
  }

  try {
    const accessToken = await getDriveAccessToken({
      ownerId: authenticatedUserId,
      deadlineAt: processingDeadlineAt,
    });
    const result = await sendResumablePdfChunk({
      accessToken,
      sessionUri: session.sessionUri,
      contentRange,
      bytes,
      deadlineAt: processingDeadlineAt,
    });

    if (result.status === 308) {
      return jsonNoStore({ nextOffset: parseDriveUploadOffset(result.range, session.fileSizeBytes), complete: false });
    }
    if (result.status === 404 || result.status === 410) {
      return jsonNoStore({ error: "Google Drive upload session expired. Start again." }, { status: 410 });
    }
    if (result.status === 200 || result.status === 201) {
      const saved = await saveCompletedUpload(
        session,
        result.file ?? {},
        accessToken,
        processingDeadlineAt,
        finalizationDeadlineAt,
      );
      return jsonNoStore({ nextOffset: session.fileSizeBytes, complete: true, ...saved });
    }
    if (result.status === 429 || result.status >= 500) {
      return jsonNoStore({ error: "Google Drive is temporarily unavailable. Resume this upload shortly." }, { status: 503 });
    }
    return jsonNoStore({ error: "Google Drive rejected this upload chunk." }, { status: 502 });
  } catch {
    logSafeOperationalEvent("upload_chunk_failed", { route: "/api/documents/upload/resumable/chunk", errorCode: "UPLOAD_CHUNK_FAILED" });
    return jsonNoStore({ error: "The upload could not be completed. Resume the same file to check the last confirmed byte." }, { status: 502 });
  }
}
