import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Service, OS } from "../versions";
import { db, transaction } from "./db";
import { body, check, id, json, offset, pagination } from "./http";
const bundle = z
  .string()
  .trim()
  .max(255)
  .regex(/^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/)
  .nullish();
export const url = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .nullish();
const fields = z
  .object({
    name: z.string().trim().min(1).max(120),
    androidBundleId: bundle,
    iosBundleId: bundle,
    managementUrl: url,
    memo: z.string().trim().max(4000).default(""),
  })
  .refine((s) => s.androidBundleId || s.iosBundleId, {
    path: ["bundleId"],
    message: "번들 ID를 하나 이상 입력해주세요.",
  });

function key(serviceId: string) {
  const secret = process.env.API_KEY_PEPPER;
  check(secret && secret.length >= 32, 500, "서비스 키 설정을 확인해주세요.");
  const mac = createHmac("sha256", secret).update(serviceId).digest("base64url");
  return "bbs." + serviceId + "." + mac;
}
function withKey(row: Service) {
  return { ...row, apiKey: key(row.serviceId) };
}
export async function identify(request: Request): Promise<Service> {
  const value = request.headers.get("x-api-key") ?? "";
  const serviceId = value.split(".")[1];
  const message = "유효한 서비스 API Key가 필요합니다.";
  check(id.safeParse(serviceId).success, 401, message);
  const expected = Buffer.from(key(serviceId)),
    supplied = Buffer.from(value);
  check(expected.length === supplied.length && timingSafeEqual(expected, supplied), 401, message);
  const { rows } = await db.query('SELECT * FROM services WHERE "serviceId"=$1', [serviceId]);
  check(rows[0], 401, message);
  return rows[0];
}
export function requirePlatform(s: Service, os: OS) {
  const bundleId = os === "ios" ? s.iosBundleId : s.androidBundleId;
  check(bundleId, 400, "등록되지 않은 플랫폼입니다.");
  return bundleId;
}
export async function listServices(query: object) {
  const q = pagination.extend({ keyword: z.string().trim().max(120).default("") }).parse(query);
  const where = " FROM services WHERE strpos(lower(name),lower($1))>0";
  const total = await db.query("SELECT count(*)::int AS n" + where, [q.keyword]);
  const { rows } = await db.query(
    "SELECT *" + where + ' ORDER BY lower(name)=lower($1) DESC,"createdAt" DESC,"serviceId" LIMIT $2 OFFSET $3',
    [q.keyword, q.size, offset(q)],
  );
  return json({ page: q.page, size: q.size, totalCount: total.rows[0].n, services: rows.map(withKey) });
}
export async function saveService(request: Request, serviceId?: string) {
  const data = z.record(z.string(), z.unknown()).parse(await body(request));
  if (serviceId) id.parse(serviceId);
  const service = await transaction(async (c) => {
    const old = serviceId
      ? (await c.query('SELECT * FROM services WHERE "serviceId"=$1 FOR UPDATE', [serviceId])).rows[0]
      : null;
    check(!serviceId || old, 404, "서비스가 없습니다.");
    const s = fields.parse({ ...old, ...data });
    const values = [s.name, s.androidBundleId, s.iosBundleId, s.managementUrl, s.memo];
    if (!serviceId) {
      const result = await c.query(
        'INSERT INTO services(name,"androidBundleId","iosBundleId","managementUrl",memo) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        values,
      );
      return withKey(result.rows[0]);
    }
    const versions = await c.query('SELECT DISTINCT platform FROM app_versions WHERE "serviceId"=$1', [serviceId]);
    for (const { platform } of versions.rows) {
      check(
        platform === "ios" ? s.iosBundleId : s.androidBundleId,
        409,
        "배포 버전이 있는 플랫폼은 삭제할 수 없습니다.",
      );
    }
    const result = await c.query(
      'UPDATE services SET name=$1,"androidBundleId"=$2,"iosBundleId"=$3,"managementUrl"=$4,memo=$5,"updatedAt"=now() WHERE "serviceId"=$6 RETURNING *',
      [...values, serviceId],
    );
    return withKey(result.rows[0]);
  });
  return json({ service }, serviceId ? 200 : 201);
}
export async function toggleService(request: Request, serviceId: string) {
  const { isActive } = z.object({ isActive: z.boolean() }).parse(await body(request));
  const { rows } = await db.query(
    'UPDATE services SET "isActive"=$2,"updatedAt"=now() WHERE "serviceId"=$1 RETURNING "serviceId","isActive","updatedAt"',
    [id.parse(serviceId), isActive],
  );
  check(rows[0], 404, "서비스가 없습니다.");
  return json(rows[0]);
}
