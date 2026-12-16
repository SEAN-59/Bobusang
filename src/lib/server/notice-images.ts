import sharp from "sharp";
import { imageLimit } from "../notices";
import { transaction } from "./db";
import { ApiError, check, id, json, readBytes } from "./http";

export async function uploadNoticeImage(request: Request, serviceId: string) {
  id.parse(serviceId);
  const type = request.headers.get("content-type");
  check(type && type.startsWith("multipart/form-data;"), 400, "이미지 파일이 필요합니다.");
  const data = await readBytes(request, imageLimit + 16384);
  const form = await new Response(data, { headers: { "Content-Type": type } }).formData().catch(() => null);
  const file = form?.get("file");
  check(file instanceof File && form && [...form.keys()].length === 1, 400, "이미지는 한 장만 등록해주세요.");
  check(file.size > 0, 400, "빈 이미지 파일입니다.");
  check(file.size <= imageLimit, 413, "이미지는 5MB 이하로 등록해주세요.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const decoded = sharp(bytes, { limitInputPixels: 24000000 });
  const metadata = await decoded.metadata().catch(() => null);
  check(
    metadata && ["jpeg", "png", "webp"].includes(metadata.format) && (metadata.pages ?? 1) === 1,
    400,
    "JPG, PNG, WebP 이미지를 확인해주세요.",
  );
  const image = await decoded
    .rotate()
    .resize({ width: 1920, height: 2560, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer()
    .catch(() => {
      throw new ApiError(400, "이미지를 읽을 수 없습니다.");
    });
  const uploaded = await transaction(async (c) => {
    const service = await c.query('SELECT 1 FROM services WHERE "serviceId"=$1 FOR UPDATE', [serviceId]);
    check(service.rowCount, 404, "서비스가 없습니다.");
    // Discard abandoned uploads without touching any attached image.
    await c.query(
      `DELETE FROM notice_images i WHERE "serviceId"=$1 AND "createdAt"<now()-interval '24 hours'
        AND NOT EXISTS (SELECT 1 FROM notices n WHERE n."imageId"=i."imageId")`,
      [serviceId],
    );
    return (
      await c.query('INSERT INTO notice_images ("serviceId",data) VALUES ($1,$2) RETURNING "imageId"', [
        serviceId,
        image,
      ])
    ).rows[0];
  });
  return json(uploaded, 201);
}

export function imageResponse(row?: { data: Buffer }) {
  check(row, 404, "이미지가 없습니다.");
  return new Response(new Uint8Array(row.data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
