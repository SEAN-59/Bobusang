import { z } from "zod";
import { projectVersion } from "../project-version";
import type { Service } from "../versions";
import { db } from "./db";
import { body, check, id, json, mode, offset, pagination, platform } from "./http";
import { version } from "./releases";
import { requirePlatform } from "./services";

export async function report(request: Request, service: Service) {
  const u = z
    .object({
      userUuid: z.guid(),
      os: platform,
      mode,
      appVersion: version,
      deviceName: z.string().trim().min(1).max(128),
    })
    .parse(await body(request));
  requirePlatform(service, u.os);
  const { rows } = await db.query(
    `
    INSERT INTO app_users ("serviceId",os,mode,"userUuid","appVersion","deviceName") VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT ("serviceId",os,mode,"userUuid") DO UPDATE SET
      "appVersion"=excluded."appVersion","deviceName"=excluded."deviceName","lastAccessAt"=clock_timestamp()
    RETURNING "lastAccessAt"`,
    [service.serviceId, u.os, u.mode, u.userUuid, u.appVersion, u.deviceName],
  );
  return json({ recorded: true, ...rows[0] });
}

export async function users(query: object, serviceId: string) {
  const q = pagination
    .extend({
      size: z.coerce.number().int().min(1).max(100).default(8),
      keyword: z.string().trim().max(64).default(""),
      os: platform.optional(),
      mode: mode.optional(),
      sort: z
        .string()
        .regex(/^(os,(asc|desc)(;lastAccessAt,desc)?|lastAccessAt,(asc|desc))$/)
        .default("lastAccessAt,desc"),
    })
    .parse(query);
  const order =
    (q.sort.startsWith("os,") ? (q.sort.startsWith("os,asc") ? "os ASC," : "os DESC,") : "") +
    '"lastAccessAt" ' +
    (q.sort === "lastAccessAt,asc" ? "ASC" : "DESC");
  const where = ` FROM app_users WHERE "serviceId"=$1 AND ($2::text IS NULL OR os=$2)
    AND ($3::text IS NULL OR mode=$3) AND strpos("userUuid"::text,lower($4))>0`;
  const args = [id.parse(serviceId), q.os, q.mode, q.keyword];
  const count = await db.query("SELECT count(*)::int AS n" + where, args);
  const { rows } = await db.query(
    `SELECT *,
    (now() AT TIME ZONE 'Asia/Seoul')::date - ("lastAccessAt" AT TIME ZONE 'Asia/Seoul')::date AS days` +
      where +
      " ORDER BY " +
      order +
      ',"userUuid" LIMIT $5 OFFSET $6',
    [...args, q.size, offset(q)],
  );
  const users = rows.map(({ days, ...row }) => ({
    ...row,
    status: days <= 3 ? "normal" : days <= 14 ? "dormant" : "suspended",
    statusLabel: days <= 3 ? "활성" : days <= 14 ? "비활성" : "장기 미접속",
  }));
  return json({
    users,
    totalCount: count.rows[0].n,
    page: q.page,
    size: q.size,
    statusRule: { normalDays: 3, dormantDays: 14 },
  });
}
export const menus = ["version", "url", "download", "activation", "info", "notice"] as const;
export async function recordCall(menu: string, serviceId: string | null, success: boolean) {
  await db.query(
    `INSERT INTO api_counts(day,menu,"serviceId",success)
    VALUES ((now() AT TIME ZONE 'Asia/Seoul')::date,$1,$2,$3)
    ON CONFLICT(day,"serviceId",menu,success) DO UPDATE SET calls=api_counts.calls+1`,
    [menu, serviceId, success],
  );
}
export async function totals(query: object, menuId?: string) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  const { fromDate, toDate, serviceId } = z
    .object({
      fromDate: z.iso.date().default(today),
      toDate: z.iso.date().default(today),
      serviceId: id.optional(),
    })
    .parse(query);
  check(fromDate <= toDate, 400, "기간이 잘못되었습니다.");
  if (menuId) z.enum(menus).parse(menuId);
  const { rows } = await db.query(
    `SELECT day::text, menu, success, calls::float8, "serviceId",name AS "serviceName"
    FROM api_counts LEFT JOIN services USING ("serviceId")
    WHERE day BETWEEN $1 AND $2 AND ($3::uuid IS NULL OR "serviceId"=$3) AND ($4::text IS NULL OR menu=$4) ORDER BY day`,
    [fromDate, toDate, serviceId, menuId],
  );
  const services = new Map<string, { serviceId: string; serviceName: string; count: number }>();
  const daily = new Map<string, number>();
  const byMenu: Record<string, number> = Object.fromEntries(menus.map((k) => [k, 0]));
  let totalCount = 0,
    successCount = 0,
    boCount = 0;
  for (const row of rows) {
    totalCount += row.calls;
    if (row.success) successCount += row.calls;
    if (row.menu === "bo") boCount += row.calls;
    else byMenu[row.menu] += row.calls;
    daily.set(row.day, (daily.get(row.day) ?? 0) + row.calls);
    if (row.serviceId)
      services.set(row.serviceId, {
        serviceId: row.serviceId,
        serviceName: row.serviceName,
        count: (services.get(row.serviceId)?.count ?? 0) + row.calls,
      });
  }
  return json({
    menuId,
    fromDate,
    toDate,
    totalCount,
    successCount,
    failureCount: totalCount - successCount,
    externalCount: totalCount - boCount,
    boCount,
    byMenu,
    services: [...services.values()],
    daily: Array.from(daily, ([date, count]) => ({ date, count })),
  });
}
export async function health() {
  const ready = await db.query("SELECT 1 FROM services LIMIT 1").then(
    () => true,
    () => false,
  );
  return json(
    {
      status: ready ? "ok" : "degraded",
      dependencies: { database: ready ? "ok" : "error" },
      checkedAt: new Date(),
      app: "bobusang",
      version: projectVersion,
      environment: process.env.APP_ENV,
    },
    ready ? 200 : 503,
  );
}
