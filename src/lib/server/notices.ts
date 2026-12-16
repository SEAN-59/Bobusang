import { z } from "zod";
import { noticeKinds, type MobileNotice } from "../notices";
import { compareVersion, type Service } from "../versions";
import { db, transaction } from "./db";
import { body, check, id, json, mode, offset, pagination, platform } from "./http";
import { imageResponse } from "./notice-images";
import { version, versionDecision } from "./releases";
import { requirePlatform, url } from "./services";

const scope = z.object({ serviceId: id, mode });
const timestamp = z.iso.datetime({ offset: true });
const fields = z.object({
  platform: z.enum(["all", "android", "ios"]).default("all"),
  minVersion: version.nullish(),
  maxVersion: version.nullish(),
  kind: z.enum(noticeKinds).default("normal"),
  title: z.string().trim().min(1).max(120),
  content: z.string().trim().min(1).max(4000),
  imageId: id.nullish(),
  linkUrl: url,
  startsAt: timestamp.default(() => new Date().toISOString()),
  endsAt: timestamp.nullish(),
  isActive: z.boolean().default(true),
  popup: z.boolean().default(false),
  blockAccess: z.boolean().default(false),
  renotify: z.boolean().default(false),
});

export async function saveNotice(request: Request, edit = false) {
  const data = z.record(z.string(), z.unknown()).parse(await body(request));
  const { serviceId, mode } = scope.parse(data);
  const noticeId = edit ? id.parse(data.noticeId) : null;
  const notice = await transaction(async (c) => {
    const service = (await c.query('SELECT * FROM services WHERE "serviceId"=$1 FOR UPDATE', [serviceId]))
      .rows[0];
    check(service, 404, "서비스가 없습니다.");
    const old = noticeId
      ? (
          await c.query(
            'SELECT * FROM notices WHERE "noticeId"=$1 AND "serviceId"=$2 AND mode=$3 FOR UPDATE',
            [noticeId, serviceId, mode],
          )
        ).rows[0]
      : null;
    check(!edit || old, 404, "공지가 없습니다.");
    const n = fields.parse({
      ...old,
      startsAt: old?.startsAt.toISOString(),
      endsAt: old?.endsAt?.toISOString(),
      ...data,
    });
    if (n.platform !== "all") requirePlatform(service, n.platform);
    check(
      !n.minVersion || !n.maxVersion || compareVersion(n.minVersion, n.maxVersion) <= 0,
      400,
      "버전 범위를 확인해주세요.",
    );
    check(
      !n.endsAt || Date.parse(n.startsAt) < Date.parse(n.endsAt),
      400,
      "종료 일시는 시작 일시 이후로 설정해주세요.",
    );
    check(
      !n.blockAccess || (n.kind === "maintenance" && n.endsAt),
      400,
      "이용 차단은 종료 일시가 있는 점검 공지에서만 가능합니다.",
    );
    if (n.imageId && n.imageId !== old?.imageId) {
      const image = await c.query(
        `SELECT 1 FROM notice_images WHERE "imageId"=$1 AND "serviceId"=$2
        AND NOT EXISTS(SELECT 1 FROM notices WHERE "imageId"=$1)`,
        [n.imageId, serviceId],
      );
      check(image.rowCount, 400, "이 서비스에 새로 등록한 이미지가 필요합니다.");
    }
    const values = [
      serviceId,
      mode,
      n.platform,
      n.minVersion,
      n.maxVersion,
      n.kind,
      n.title,
      n.content,
      n.imageId,
      n.linkUrl,
      n.startsAt,
      n.endsAt,
      n.isActive,
      n.kind !== "normal" || n.popup,
      n.blockAccess,
    ];
    if (!edit)
      return (
        await c.query(
          `INSERT INTO notices
      ("serviceId",mode,platform,"minVersion","maxVersion",kind,title,content,"imageId","linkUrl","startsAt","endsAt","isActive",popup,"blockAccess")
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
          values,
        )
      ).rows[0];
    const updated = await c.query(
      `UPDATE notices SET platform=$3,"minVersion"=$4,"maxVersion"=$5,kind=$6,title=$7,content=$8,
        "imageId"=$9,"linkUrl"=$10,"startsAt"=$11,"endsAt"=$12,"isActive"=$13,popup=$14,"blockAccess"=$15,
        revision=revision+CASE WHEN $17 THEN 1 ELSE 0 END,
        "publishedAt"=CASE WHEN $17 THEN now() ELSE "publishedAt" END,"updatedAt"=now()
      WHERE "serviceId"=$1 AND mode=$2 AND "noticeId"=$16 RETURNING *`,
      [...values, noticeId, n.renotify],
    );
    if (old.imageId && old.imageId !== n.imageId)
      await c.query('DELETE FROM notice_images WHERE "imageId"=$1', [old.imageId]);
    return updated.rows[0];
  });
  return json({ notice }, edit ? 200 : 201);
}

export async function listNotices(query: object) {
  const q = pagination.extend(scope.shape).parse(query);
  const where = ' FROM notices WHERE "serviceId"=$1 AND mode=$2';
  const args = [q.serviceId, q.mode];
  const count = await db.query("SELECT count(*)::int AS n" + where, args);
  const { rows } = await db.query(
    "SELECT *" + where + ' ORDER BY "createdAt" DESC,"noticeId" LIMIT $3 OFFSET $4',
    [...args, q.size, offset(q)],
  );
  return json({
    notices: rows,
    totalCount: count.rows[0].n,
    page: q.page,
    size: q.size,
    serverTime: new Date(),
  });
}

export async function noticeDetail(noticeId: string) {
  const { rows } = await db.query('SELECT * FROM notices WHERE "noticeId"=$1', [id.parse(noticeId)]);
  check(rows[0], 404, "공지가 없습니다.");
  return json({ notice: rows[0] });
}

export async function toggleNotice(request: Request, noticeId: string) {
  const q = scope.extend({ isActive: z.boolean() }).parse(await body(request));
  const { rows } = await db.query(
    `UPDATE notices SET "isActive"=$4,"updatedAt"=now()
    WHERE "noticeId"=$1 AND "serviceId"=$2 AND mode=$3 RETURNING *`,
    [id.parse(noticeId), q.serviceId, q.mode, q.isActive],
  );
  check(rows[0], 404, "공지가 없습니다.");
  return json({ notice: rows[0] });
}

export async function deleteNotice(request: Request) {
  const q = scope.extend({ noticeId: id }).parse(await body(request));
  await transaction(async (c) => {
    const { rows } = await c.query(
      'DELETE FROM notices WHERE "noticeId"=$1 AND "serviceId"=$2 AND mode=$3 RETURNING "imageId"',
      [q.noticeId, q.serviceId, q.mode],
    );
    check(rows[0], 404, "공지가 없습니다.");
    if (rows[0].imageId) await c.query('DELETE FROM notice_images WHERE "imageId"=$1', [rows[0].imageId]);
  });
  return json({ deleted: true, noticeId: q.noticeId });
}

export async function adminImage(imageId: string) {
  return imageResponse(
    (await db.query('SELECT data FROM notice_images WHERE "imageId"=$1', [id.parse(imageId)])).rows[0],
  );
}

// Image retrieval and the admin preview must respect the exact same audience as the public feed.
const visible = ` WHERE n."serviceId"=$1 AND n.mode=$2 AND n.platform IN ('all',$3) AND n."isActive"
  AND n."startsAt"<=now() AND (n."endsAt" IS NULL OR n."endsAt">now())
  AND (n."minVersion" IS NULL OR string_to_array(n."minVersion",'.')::int[] <= string_to_array($4,'.')::int[])
  AND (n."maxVersion" IS NULL OR string_to_array(n."maxVersion",'.')::int[] >= string_to_array($4,'.')::int[])`;

export async function mobileNotices(query: object, service?: Service, imageId?: string) {
  const q = z.object({ os: platform, mode, version }).parse(query);
  const target =
    service ??
    (await db.query('SELECT * FROM services WHERE "serviceId"=$1', [scope.parse(query).serviceId])).rows[0];
  check(target, 404, "서비스가 없습니다.");
  check(target.isActive, 403, "비활성화된 서비스입니다.");
  requirePlatform(target, q.os);
  const args = [target.serviceId, q.mode, q.os, q.version];
  if (imageId) {
    const { rows } = await db.query(
      'SELECT i.data FROM notices n JOIN notice_images i USING ("imageId")' + visible + ' AND n."imageId"=$5',
      [...args, id.parse(imageId)],
    );
    return imageResponse(rows[0]);
  }
  const { rows } = await db.query<Omit<MobileNotice, "imageUrl"> & { imageId: string | null }>(
    `SELECT "noticeId",kind,title,content,"imageId","linkUrl","startsAt","endsAt",popup,"blockAccess",revision,
        greatest("startsAt","publishedAt") AS "publishedAt" FROM notices n` +
      visible +
      ` ORDER BY "blockAccess" DESC,(kind<>'normal') DESC,"publishedAt" DESC,"noticeId"`,
    args,
  );
  const notices = rows.map(({ imageId, ...notice }) => ({
    ...notice,
    imageUrl: !imageId
      ? null
      : service
        ? "/api/v1/app/notice/image/" + imageId + "?" + new URLSearchParams(q)
        : "/api/v1/notice/image/" + imageId,
  }));
  const decision = service ? null : await versionDecision(target, q);
  return json({
    serverTime: new Date(),
    blockAccess: notices.some((n) => n.blockAccess),
    notices,
    update: decision
      ? { updateType: decision.policy.updateType, latestVersion: decision.info.latestVersion }
      : service
        ? undefined
        : null,
  });
}
