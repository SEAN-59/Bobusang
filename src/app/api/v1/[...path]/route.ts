import { health, menus, recordCall, report, totals, users } from "@/lib/server/activity";
import { login, logout, session } from "@/lib/server/auth";
import { download, upload } from "@/lib/server/files";
import { ApiError, check, failure, json } from "@/lib/server/http";
import { uploadNoticeImage } from "@/lib/server/notice-images";
import {
  adminImage,
  deleteNotice,
  listNotices,
  mobileNotices,
  noticeDetail,
  saveNotice,
  toggleNotice,
} from "@/lib/server/notices";
import { addVersion, listVersions, mobileVersion, removeVersion } from "@/lib/server/releases";
import { identify, listServices, saveService, toggleService } from "@/lib/server/services";

async function handle(request: Request, { params }: RouteContext<"/api/v1/[...path]">) {
  const { path } = await params;
  const [group, action, target] = path;
  const query = Object.fromEntries(new URL(request.url).searchParams);
  let serviceId: string | null = null;
  let menu = "bo";
  async function dispatch() {
    const route = request.method + " " + path.join("/");
    if (route === "GET health") return health();
    if (group === "app") {
      check(
        menus.some((m) => m === action),
        404,
        "지원하지 않는 기능입니다.",
      );
      menu = action;
      const service = await identify(request);
      serviceId = service.serviceId;
      if (route === "GET app/activation") return json({ isActive: service.isActive });
      check(service.isActive, 403, "비활성화된 서비스입니다.");
      if (route === "GET app/notice") return mobileNotices(query, service);
      if (request.method === "GET" && action === "notice" && target === "image" && path.length === 4)
        return mobileNotices(query, service, path[3]);
      if (route === "GET app/version" || route === "GET app/url")
        return mobileVersion(service, query, action === "url");
      if (route === "POST app/info") return report(request, service);
      if (request.method === "GET" && action === "download" && path.length === 3)
        return download(serviceId, target);
      throw new ApiError(404, "요청 경로를 확인해주세요.");
    }
    if (request.method !== "GET" && !request.headers.has("authorization")) {
      check(
        !["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") ?? ""),
        403,
        "잘못된 요청 출처입니다.",
      );
    }
    if (route === "POST auth/login") return login(request);
    const admin = await session(request);
    check(admin, 401, "로그인이 필요합니다.");
    switch (route) {
      case "GET auth/session":
        return json({ authenticated: true, account: admin.account });
      case "POST auth/logout":
        return logout(admin.id);
      case "GET service/list":
        return listServices(query);
      case "POST service/add":
        return saveService(request);
      case "PATCH service/" + action + "/edit":
        return saveService(request, action);
      case "PATCH service/" + action + "/status/edit":
        return toggleService(request, action);
      case "GET notice/list":
        return listNotices(query);
      case "GET notice/preview":
        return mobileNotices(query);
      case "POST notice/image":
        return uploadNoticeImage(request, query.serviceId);
      case "GET notice/image/" + target:
        return adminImage(target);
      case "GET notice/" + action:
        return noticeDetail(action);
      case "POST notice/add":
        return saveNotice(request);
      case "PATCH notice/edit":
        return saveNotice(request, true);
      case "PATCH notice/" + action + "/status/edit":
        return toggleNotice(request, action);
      case "DELETE notice/delete":
        return deleteNotice(request);
      case "GET version/list":
        return listVersions(query);
      case "POST version/" + action + "/add":
        return addVersion(request, action);
      case "POST version/" + action + "/file":
        return upload(request, action);
      case "DELETE version/delete":
        return removeVersion(request);
      case "GET user/" + action + "/list":
        return users(query, action);
      case "GET call/total":
        return totals(query);
      case "GET call/" + action + "/all":
        return totals(query, action);
      default:
        throw new ApiError(404, "요청 경로를 확인해주세요.");
    }
  }
  const response = await dispatch().catch(failure);
  if (!["health", "call"].includes(group) && !(action === "notice" && target === "image")) {
    await recordCall(menu, serviceId, response.ok).catch(() => console.error("API count unavailable"));
  }
  return response;
}
export { handle as GET, handle as POST, handle as DELETE, handle as PATCH };
