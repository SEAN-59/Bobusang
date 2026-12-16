import { projectVersion } from "../project-version";
import { noticeKinds } from "../notices";

const string = { type: "string" };
const uuid = { type: "string", format: "uuid" };
const bool = { type: "boolean" };
const os = { type: "string", enum: ["android", "ios"] };
const mode = { type: "string", enum: ["release", "debug"] };
const version = {
  type: "string",
  example: "1.2.0",
  pattern: "^(0|[1-9][0-9]{0,8})([.](0|[1-9][0-9]{0,8})){2}$",
};
const nullable = { type: ["string", "null"] };
const json = (schema: object) => ({ "application/json": { schema } });
const object = (properties: Record<string, object>, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
});
const query = (name: string, schema: object = string, required = false) => ({
  name,
  in: "query",
  required,
  schema,
});
const path = (name: string, schema: object = uuid) => ({ name, in: "path", required: true, schema });
const scope = [query("os", os, true), query("mode", mode, true)];
const paging = [
  query("page", { type: "integer", minimum: 1 }),
  query("size", { type: "integer", maximum: 100 }),
];
const serviceId = path("serviceId");
const service = {
  name: string,
  androidBundleId: nullable,
  iosBundleId: nullable,
  managementUrl: nullable,
  memo: string,
};
const install = {
  bundleId: string,
  latestVersion: version,
  storeDeploy: bool,
  installUrl: string,
  downloadUrl: nullable,
  fileId: nullable,
};
const fields = {
  platform: os,
  mode,
  version,
  forceUpdate: bool,
  optionalUpdate: bool,
  showContent: bool,
  storeDeploy: bool,
  installUrl: nullable,
  fileId: nullable,
  updateContent: string,
};
const activity = { userUuid: uuid, os, mode, appVersion: version, deviceName: string };
const range = [query("fromDate"), query("toDate"), query("serviceId", uuid)];
const paths: Record<string, object> = {};
function endpoint(
  method: string,
  route: string,
  summary: string,
  params: object[] = [],
  payload?: object,
  response?: object,
  status = 200,
) {
  const mobile = route.startsWith("app/");
  const publicRoute = route === "health" || route === "auth/login";
  const security = mobile ? [{ ServiceKey: [] }] : publicRoute ? [] : [{ Admin: [] }, { Session: [] }];
  const content = route.endsWith("image/{imageId}")
    ? { "image/webp": { schema: { type: "string", format: "binary" } } }
    : route.startsWith("app/download")
      ? {
          "application/octet-stream": { schema: { type: "string", format: "binary" } },
          "application/vnd.android.package-archive": { schema: { type: "string", format: "binary" } },
        }
      : json(response ? object({ requestId: uuid, ...response }) : { type: "object" });
  paths["/api/v1/" + route] = {
    [method]: {
      tags: [mobile ? "Mobile" : route.split("/")[0]],
      summary,
      security,
      parameters: params,
      requestBody: payload
        ? {
            required: true,
            content:
              route.endsWith("/file") || route === "notice/image"
                ? { "multipart/form-data": { schema: payload } }
                : json(payload),
          }
        : undefined,
      responses: {
        [status]: { description: "성공", content },
        default: {
          description: "잘못된 요청, 인증 실패, 권한 없음, 리소스 없음 또는 등록 충돌",
          content: json(
            object({
              requestId: uuid,
              code: string,
              message: string,
              errors: { type: "array", items: { type: "object" } },
            }),
          ),
        },
      },
    },
  };
}
endpoint("get", "app/activation", "서비스 활성화 여부 (비활성 서비스도 조회 가능)", [], undefined, {
  isActive: bool,
});
endpoint(
  "get",
  "app/version",
  "현재 버전 비교 및 업데이트 정책 조회",
  [...scope, query("version", version, true)],
  undefined,
  {
    ...install,
    forceVersion: nullable,
    showContent: bool,
    updateContent: string,
    updateType: { type: "string", enum: ["FORCE", "OPTIONAL", "NONE"] },
  },
);
endpoint("get", "app/url", "최신 버전 설치 URL 조회", scope, undefined, install);
endpoint("get", "app/download/{fileId}", "배포 파일 다운로드", [path("fileId")]);
endpoint("post", "app/info", "앱 접속 정보 등록 또는 갱신", [], object(activity), {
  recorded: bool,
  lastAccessAt: string,
});
endpoint("get", "health", "서버 및 데이터베이스 상태");
endpoint(
  "post",
  "auth/login",
  "관리자 로그인",
  [],
  object({ loginId: string, password: { type: "string", format: "password" }, autoLogin: bool }, [
    "loginId",
    "password",
  ]),
);
endpoint("get", "auth/session", "세션 확인");
endpoint("post", "auth/logout", "로그아웃");
endpoint("get", "service/list", "서비스 조회", [...paging, query("keyword")]);
endpoint(
  "post",
  "service/add",
  "서비스 추가 (OS별 번들 ID 하나 이상)",
  [],
  object(service, ["name"]),
  undefined,
  201,
);
endpoint("patch", "service/{serviceId}/edit", "서비스 내용 변경", [serviceId], object(service, []));
endpoint(
  "patch",
  "service/{serviceId}/status/edit",
  "서비스 상태 변경",
  [serviceId],
  object({ isActive: bool }),
);
endpoint("get", "version/list", "버전 목록", [
  query("serviceId", uuid, true),
  query("platform", os),
  query("mode", mode),
  query("sort"),
  ...paging,
]);
endpoint(
  "post",
  "version/{serviceId}/add",
  "버전 등록 (설치 URL 또는 파일 필수)",
  [serviceId],
  object(fields, Object.keys(fields).slice(0, 7)),
  undefined,
  201,
);
endpoint(
  "post",
  "version/{serviceId}/file",
  "APK 또는 IPA 업로드 (최대 512 MB)",
  [serviceId],
  object({ platform: os, file: { type: "string", format: "binary" } }, ["file"]),
  undefined,
  201,
);
endpoint("delete", "version/delete", "버전 삭제", [], object({ serviceId: uuid, versionId: uuid }));

const timestamp = { type: "string", format: "date-time" };
const audience = [...scope, query("version", version, true)];
const noticeText = {
  kind: { type: "string", enum: noticeKinds, default: "normal" },
  title: { ...string, maxLength: 120 },
  content: { ...string, maxLength: 4000 },
  linkUrl: { ...nullable, format: "uri", description: "외부 링크에는 서비스 키를 보내지 않습니다." },
  startsAt: { ...timestamp, description: "시작 포함. 등록 시 생략하면 즉시 게시합니다." },
  endsAt: { ...nullable, format: "date-time", description: "종료 미포함. 앱 이용 차단 시 필수입니다." },
  popup: { ...bool, description: "일반은 선택, 긴급과 점검은 항상 true. 게시판에는 모두 표시합니다." },
  blockAccess: {
    ...bool,
    description: "점검 공지에서만 설정 가능합니다. 종료 또는 중지 시 차단을 해제합니다.",
  },
};
const revision = {
  type: "integer",
  minimum: 1,
  description: "일반 팝업 숨김은 기기에 noticeId와 revision 조합으로 저장합니다.",
};
const noticeFields = {
  ...noticeText,
  serviceId: uuid,
  mode,
  platform: { type: "string", enum: ["all", "android", "ios"], default: "all" },
  minVersion: {
    ...version,
    ...nullable,
    description: "최소 버전 포함. 양쪽이 같으면 해당 버전만, 둘 다 null이면 전체.",
  },
  maxVersion: { ...version, ...nullable, description: "최대 버전 포함." },
  isActive: { ...bool, default: true },
  imageId: { ...nullable, format: "uuid" },
};
const notice = object({
  ...noticeFields,
  noticeId: uuid,
  revision,
  publishedAt: timestamp,
  createdAt: timestamp,
  updatedAt: timestamp,
});
const feed = {
  serverTime: timestamp,
  blockAccess: {
    ...bool,
    description: "차단 점검 > 필수 업데이트 > 긴급 및 점검 > 선택 업데이트 > 일반. 실행당 팝업 최대 1개.",
  },
  notices: {
    type: "array",
    description: "같은 우선순위에서는 최근 게시 순. 대상 공지가 없으면 빈 배열입니다.",
    items: object({
      ...noticeText,
      noticeId: uuid,
      revision,
      publishedAt: timestamp,
      imageUrl: { ...nullable, description: "서버 기준 상대 주소. 동일한 X-API-Key로 조회합니다." },
    }),
  },
};
endpoint("get", "app/notice", "게시 중인 공지 및 점검 차단 여부", audience, undefined, feed);
endpoint("get", "app/notice/image/{imageId}", "게시 중인 공지 이미지", [path("imageId"), ...audience]);
endpoint(
  "get",
  "notice/list",
  "서비스별 공지 목록",
  [query("serviceId", uuid, true), query("mode", mode, true), ...paging],
  undefined,
  {
    notices: { type: "array", items: notice },
    totalCount: { type: "integer" },
    page: { type: "integer" },
    size: { type: "integer" },
    serverTime: timestamp,
  },
);
endpoint(
  "get",
  "notice/preview",
  "공지 및 업데이트 미리보기",
  [query("serviceId", uuid, true), ...audience],
  undefined,
  {
    ...feed,
    update: {
      type: ["object", "null"],
      properties: {
        latestVersion: version,
        updateType: { type: "string", enum: ["NONE", "OPTIONAL", "FORCE"] },
      },
    },
  },
);
endpoint("get", "notice/{noticeId}", "공지 상세", [path("noticeId")], undefined, { notice });
endpoint(
  "post",
  "notice/add",
  "공지 등록",
  [],
  object(noticeFields, ["serviceId", "mode", "title", "content"]),
  { notice },
  201,
);
endpoint(
  "patch",
  "notice/edit",
  "공지 수정",
  [],
  object(
    {
      ...noticeFields,
      noticeId: uuid,
      renotify: { ...bool, description: "true이면 재공지하여 revision을 1 올립니다." },
    },
    ["serviceId", "mode", "noticeId"],
  ),
  { notice },
);
endpoint(
  "patch",
  "notice/{noticeId}/status/edit",
  "공지 사용 여부 변경",
  [path("noticeId")],
  object({ serviceId: uuid, mode, isActive: bool }),
  { notice },
);
endpoint(
  "delete",
  "notice/delete",
  "공지와 첨부 이미지 삭제",
  [],
  object({ serviceId: uuid, mode, noticeId: uuid }),
  { deleted: bool, noticeId: uuid },
);
endpoint(
  "post",
  "notice/image",
  "이미지 한 장 업로드 (JPG, PNG, WebP · 최대 5MB)",
  [query("serviceId", uuid, true)],
  object({ file: { type: "string", format: "binary" } }),
  { imageId: uuid },
  201,
);
endpoint("get", "notice/image/{imageId}", "관리자용 공지 이미지", [path("imageId")]);
endpoint("get", "user/{serviceId}/list", "접속 현황", [
  serviceId,
  query("os", os),
  query("mode", mode),
  query("keyword"),
  query("sort"),
  ...paging,
]);
endpoint("get", "call/total", "API 호출 통계", range);
endpoint("get", "call/{menuId}/all", "기능별 호출 통계", [
  path("menuId", { type: "string", enum: ["activation", "info", "version", "url", "download", "notice"] }),
  ...range,
]);
paths["/api/health"] = { get: { summary: "컨테이너 상태", responses: { 200: { description: "정상" } } } };
export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "Bobusang API",
    version: projectVersion,
    description:
      "Mobile API는 서비스 API 키로 인증합니다. 상대 다운로드 경로는 서버 기준으로 해석하며, 외부 설치 URL에는 키를 전송하지 않습니다.",
  },
  servers: [{ url: "/" }],
  components: {
    securitySchemes: {
      ServiceKey: { type: "apiKey", in: "header", name: "X-API-Key" },
      Admin: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      Session: { type: "apiKey", in: "cookie", name: "bobusang_session" },
    },
  },
  paths,
};
