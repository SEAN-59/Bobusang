import { rm } from "node:fs/promises";
import { z } from "zod";
import { compareVersion, versionPattern, type AppVersion, type Service } from "../versions";
import { db, transaction } from "./db";
import { filePath } from "./files";
import { body, check, id, json, mode, offset, pagination, platform } from "./http";
import { requirePlatform, url } from "./services";

export const version = z.string().regex(versionPattern);
const release = z.object({
  platform,
  mode,
  version,
  forceUpdate: z.boolean(),
  optionalUpdate: z.boolean(),
  showContent: z.boolean(),
  storeDeploy: z.boolean(),
  updateContent: z.string().trim().max(8000).default(""),
  installUrl: url,
  fileId: id.nullish(),
});
const numeric = "string_to_array(version,'.')::int[]";
export async function addVersion(request: Request, serviceId: string) {
  const v = release.parse(await body(request));
  check(
    v.installUrl || (v.fileId && !v.storeDeploy),
    400,
    "설치 URL 또는 배포 파일이 필요합니다. 스토어 배포에는 URL이 필요합니다.",
  );
  const result = await transaction(async (c) => {
    // Serialize version checks with inserts and deletions for this service.
    const service = await c.query('SELECT * FROM services WHERE "serviceId"=$1 FOR UPDATE', [
      id.parse(serviceId),
    ]);
    check(service.rowCount, 404, "서비스가 없습니다.");
    requirePlatform(service.rows[0], v.platform);
    const scope = [serviceId, v.platform, v.mode];
    const latest = await c.query(
      'SELECT version FROM app_versions WHERE "serviceId"=$1 AND platform=$2 AND mode=$3 ORDER BY ' +
        numeric +
        " DESC LIMIT 1",
      scope,
    );
    const last = latest.rows[0]?.version;
    check(
      !last || compareVersion(v.version, last) > 0,
      409,
      "현재 최신 버전(" + last + ")보다 높은 버전을 입력해주세요.",
    );
    let fileName = null;
    if (v.fileId) {
      const file = await c.query(
        'SELECT "fileName" FROM app_files WHERE "fileId"=$1 AND "serviceId"=$2 AND platform=$3',
        [v.fileId, serviceId, v.platform],
      );
      check(file.rowCount, 404, "서비스와 플랫폼에 맞는 파일이 없습니다.");
      fileName = file.rows[0].fileName;
    }
    const added = await c.query(
      'INSERT INTO app_versions("serviceId",platform,mode,version,"forceUpdate","optionalUpdate","showContent","storeDeploy","updateContent","installUrl","fileId") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *',
      [
        ...scope,
        v.version,
        v.forceUpdate,
        v.optionalUpdate,
        v.showContent,
        v.storeDeploy,
        v.updateContent,
        v.installUrl,
        v.fileId,
      ],
    );
    return { ...added.rows[0], fileName };
  });
  return json({ version: result }, 201);
}

export async function removeVersion(request: Request) {
  const { serviceId, versionId } = z.object({ serviceId: id, versionId: id }).parse(await body(request));
  const orphan = await transaction(async (c) => {
    await c.query('SELECT 1 FROM services WHERE "serviceId"=$1 FOR UPDATE', [serviceId]);
    const { rows } = await c.query(
      'DELETE FROM app_versions WHERE "serviceId"=$1 AND "versionId"=$2 RETURNING "fileId"',
      [serviceId, versionId],
    );
    check(rows[0], 404, "등록된 버전이 없습니다.");
    const file = await c.query(
      'DELETE FROM app_files WHERE "fileId"=$1 AND NOT EXISTS(SELECT 1 FROM app_versions WHERE "fileId"=$1) RETURNING "fileId"',
      [rows[0].fileId],
    );
    return file.rows[0]?.fileId;
  });
  if (orphan)
    await rm(filePath(orphan), { force: true }).catch(() =>
      console.error("Unused file could not be removed", orphan),
    );
  return json({ deleted: true, serviceId, versionId, deletedAt: new Date() });
}
export async function listVersions(query: object) {
  const q = pagination
    .extend({
      serviceId: id,
      platform: platform.optional(),
      mode: mode.optional(),
      sort: z
        .string()
        .regex(/^(platform|version|createdAt),(asc|desc)(;(platform|version),(asc|desc))?$/)
        .default("createdAt,desc"),
    })
    .parse(query);
  const order = q.sort
    .split(";")
    .map((s) => {
      const [k, d] = s.split(",");
      return (
        (k === "version" ? numeric : k === "platform" ? "v.platform" : 'v."createdAt"') +
        (d === "asc" ? " ASC" : " DESC")
      );
    })
    .join(",");
  const where =
    ' FROM app_versions v LEFT JOIN app_files f USING ("fileId","serviceId",platform) WHERE v."serviceId"=$1 AND ($2::text IS NULL OR v.platform=$2) AND ($3::text IS NULL OR v.mode=$3)';
  const args = [q.serviceId, q.platform, q.mode];
  const total = await db.query("SELECT count(*)::int AS n" + where, args);
  const { rows } = await db.query(
    'SELECT v.*,f."fileName"' + where + " ORDER BY " + order + ', v."createdAt" DESC LIMIT $4 OFFSET $5',
    [...args, q.size, offset(q)],
  );
  return json({ page: q.page, size: q.size, totalCount: total.rows[0].n, versions: rows });
}
export async function mobileVersion(service: Service, query: object, onlyUrl: boolean) {
  const q = z.object({ os: platform, mode, version: onlyUrl ? version.optional() : version }).parse(query);
  const result = await versionDecision(service, q);
  check(result, 404, "등록된 버전이 없습니다.");
  return json(onlyUrl ? result.info : { ...result.info, ...result.policy });
}

export async function versionDecision(
  service: Service,
  q: { os: AppVersion["platform"]; mode: AppVersion["mode"]; version?: string },
) {
  const bundleId = requirePlatform(service, q.os);
  const { rows } = await db.query<AppVersion>(
    'SELECT DISTINCT ON ("forceUpdate") * FROM app_versions WHERE "serviceId"=$1 AND platform=$2 AND mode=$3 ORDER BY "forceUpdate",' +
      numeric +
      " DESC",
    [service.serviceId, q.os, q.mode],
  );
  const latest = rows.sort((a, b) => compareVersion(b.version, a.version))[0];
  if (!latest) return null;
  const forceVersion = rows.find((v) => v.forceUpdate)?.version ?? null;
  const downloadUrl = latest.fileId ? "/api/v1/app/download/" + latest.fileId : null;
  const info = {
    bundleId,
    latestVersion: latest.version,
    storeDeploy: latest.storeDeploy,
    installUrl: latest.installUrl ?? downloadUrl,
    downloadUrl,
    fileId: latest.fileId,
  };
  const current = q.version;
  const updateType =
    current && forceVersion && compareVersion(current, forceVersion) < 0
      ? "FORCE"
      : current && latest.optionalUpdate && compareVersion(current, latest.version) < 0
        ? "OPTIONAL"
        : "NONE";
  return {
    info,
    policy: {
      forceVersion,
      updateType,
      showContent: latest.showContent,
      updateContent: latest.showContent ? latest.updateContent : "",
    },
  };
}
