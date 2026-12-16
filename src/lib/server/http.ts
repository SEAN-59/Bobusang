import { z } from "zod";
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function check(test: unknown, status: number, message: string): asserts test {
  if (!test) throw new ApiError(status, message);
}
export function json(data: object, status = 200) {
  return Response.json(
    { requestId: crypto.randomUUID(), ...data },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
const codes: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  405: "METHOD_NOT_ALLOWED",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  429: "TOO_MANY_REQUESTS",
  500: "INTERNAL_SERVER_ERROR",
  503: "SERVICE_UNAVAILABLE",
};
export function failure(error: unknown) {
  if (error instanceof z.ZodError) {
    const errors = error.issues.map((i) => ({ field: i.path.join("."), reason: i.message }));
    return json({ code: codes[400], message: "입력값을 확인해주세요. " + errors[0].field, errors }, 400);
  }
  if (error instanceof Error && "code" in error && error.code === "23505") {
    error = new ApiError(409, "이미 등록된 이름, 번들 ID 또는 버전입니다.");
  }
  if (!(error instanceof ApiError)) {
    console.error(
      "Request failed",
      error instanceof Error ? error.name : "unknown",
      error instanceof Error && "code" in error ? error.code : "",
    );
    return json({ code: codes[500], message: "서버 요청을 처리하지 못했습니다.", errors: [] }, 500);
  }
  return json({ code: codes[error.status], message: error.message, errors: [] }, error.status);
}
export async function readBytes(request: Request, limit: number) {
  check(Number(request.headers.get("content-length") || 0) <= limit, 413, "요청이 너무 큽니다.");
  const reader = request.body?.getReader();
  check(reader, 400, "요청 본문이 필요합니다.");
  const parts: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      throw new ApiError(413, "요청이 너무 큽니다.");
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}
export async function body(request: Request) {
  check(
    request.headers.get("content-type")?.split(";")[0].trim() === "application/json",
    400,
    "JSON 요청이 필요합니다.",
  );
  const data = await readBytes(request, 65536);
  try {
    return JSON.parse(data.toString("utf8")) as unknown;
  } catch {
    throw new ApiError(400, "올바른 JSON이 아닙니다.");
  }
}
export const platform = z.enum(["android", "ios"]);
export const mode = z.enum(["release", "debug"]);
export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  size: z.coerce.number().int().min(1).max(100).default(6),
});
export function offset({ page, size }: { page: number; size: number }) {
  return (page - 1) * size;
}
export const id = z.uuid();
