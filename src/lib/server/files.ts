import busboy from "busboy";
import { createWriteStream } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { db } from "./db";
import { ApiError, check, id, json, platform } from "./http";
import { requirePlatform } from "./services";

const folder = join(/* turbopackIgnore: true */ process.cwd(), "private/uploads");
const maxSize = 512 * 1024 * 1024;
export function filePath(fileId: string) {
  return join(/* turbopackIgnore: true */ folder, id.parse(fileId));
}
// Allow retries after an interrupted registration. Published files are never expired.
async function expireUploads(serviceId: string) {
  const { rows } = await db.query(
    `
    DELETE FROM app_files f WHERE "serviceId"=$1 AND "uploadedAt"<now()-interval '1 day'
    AND NOT EXISTS (SELECT FROM app_versions v WHERE v."fileId"=f."fileId")
    RETURNING "fileId"`,
    [serviceId],
  );
  for (const file of rows) await rm(filePath(file.fileId), { force: true });
}
export async function upload(request: Request, serviceId: string) {
  const result = await db.query('SELECT * FROM services WHERE "serviceId"=$1', [id.parse(serviceId)]);
  check(result.rowCount, 404, "서비스가 없습니다.");
  await expireUploads(serviceId).catch(() => console.error("Could not expire unused files"));
  const contentType = request.headers.get("content-type");
  check(contentType && contentType.startsWith("multipart/form-data") && request.body, 400, "파일이 필요합니다.");
  const fileId = crypto.randomUUID();
  const dest = filePath(fileId);
  await mkdir(folder, { recursive: true });
  const tooLarge = new ApiError(413, "파일은 최대 512MB까지 업로드할 수 있습니다.");
  const invalid = new ApiError(400, "APK 또는 IPA 파일 하나를 선택해주세요.");
  let parser;
  try {
    parser = busboy({
      headers: { "content-type": contentType },
      defParamCharset: "utf8",
      limits: { files: 1, fields: 2, fieldSize: 64, fileSize: maxSize + 1 },
    });
  } catch {
    throw invalid;
  }
  let os: string | undefined,
    name = "",
    size = 0,
    error: unknown;
  let write: Promise<void> | undefined;
  parser.on("field", (field, value) => {
    if (field === "platform") os = value;
  });
  parser.on("filesLimit", () => {
    error = invalid;
  });
  parser.on("file", (field, file, info) => {
    if (field !== "file" || !info.filename || !/^.{1,220}\.(apk|ipa)$/i.test(info.filename)) {
      error = invalid;
      file.resume();
      return;
    }
    name = info.filename;
    file.on("limit", () => {
      error = tooLarge;
    });
    file.on("data", (chunk) => {
      size += chunk.length;
    });
    write = pipeline(file, createWriteStream(dest, { flags: "wx", mode: 0o600 })).catch((e) => {
      error = e;
      parser.destroy(e);
    });
  });
  let bytes = 0;
  const limit = new Transform({
    transform(chunk, _, done) {
      bytes += chunk.length;
      done(bytes > maxSize + 65536 ? tooLarge : null, chunk);
    },
  });
  try {
    try {
      await pipeline(Readable.fromWeb(request.body as import("node:stream/web").ReadableStream), limit, parser);
    } catch (e) {
      throw error ?? (e === tooLarge ? e : invalid);
    }
    await write;
    if (error) throw error;
    if (!size) throw invalid;
    if (size > maxSize) throw tooLarge;
    const android = name.toLowerCase().endsWith(".apk");
    const target = platform.parse(os ?? (android ? "android" : "ios"));
    check((target === "android") === android, 400, "플랫폼과 파일 형식이 다릅니다.");
    requirePlatform(result.rows[0], target);
    const mime = android ? "application/vnd.android.package-archive" : "application/octet-stream";
    const { rows } = await db.query(
      'INSERT INTO app_files("fileId","serviceId",platform,"fileName","fileSize","contentType") VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [fileId, serviceId, target, name, size, mime],
    );
    return json({ file: { ...rows[0], downloadUrl: "/api/v1/app/download/" + fileId } }, 201);
  } catch (e) {
    await write;
    await rm(dest, { force: true });
    throw e;
  }
}
export async function download(serviceId: string, fileId: string) {
  const { rows } = await db.query(
    'SELECT f.* FROM app_files f JOIN app_versions v USING ("fileId","serviceId") WHERE f."serviceId"=$1 AND f."fileId"=$2 LIMIT 1',
    [serviceId, id.parse(fileId)],
  );
  const file = rows[0];
  check(file, 404, "배포 파일이 없습니다.");
  const handle = await open(filePath(fileId), "r").catch(() => null);
  check(handle, 404, "배포 파일이 없습니다.");
  return new Response(Readable.toWeb(handle.createReadStream()) as ReadableStream, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.fileSize),
      "Content-Disposition":
        "attachment; filename*=UTF-8''" + encodeURIComponent(file.fileName).replaceAll("'", "%27"),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
