import assert from "node:assert/strict";
import sharp from "sharp";

export async function testNotices({ call, serviceId, key, other, origin, spec }) {
  const scope = { serviceId, mode: "release" };
  const query = "os=android&mode=release&version=1.2.0";
  const feed = (version = "1.2.0", os = "android", mode = "release", headers = key) =>
    call("app/notice?os=" + os + "&mode=" + mode + "&version=" + version, "GET", undefined, 200, headers);
  const list = "notice/list?serviceId=" + serviceId + "&mode=release";
  const add = async (data, status = 201) =>
    (await call("notice/add", "POST", { ...scope, title: "공지", content: "내용", ...data }, status)).notice;
  const past = new Date(Date.now() - 86400000).toISOString();
  const future = new Date(Date.now() + 86400000).toISOString();
  assert.deepEqual(spec.paths["/api/v1/app/notice"].get.security, [{ ServiceKey: [] }]);
  await call(list, "GET", undefined, 401, key);
  await call("app/notice?" + query, "GET", undefined, 401);
  await call("app/notice?" + query + "x", "GET", undefined, 400, key);
  assert.deepEqual((await feed()).notices, []);
  await add({ kind: "maintenance", blockAccess: true }, 400);
  await add({ kind: "urgent", blockAccess: true, endsAt: future }, 400);
  await add({ endsAt: past }, 400);
  await add({ minVersion: "1.10.0", maxVersion: "1.9.99" }, 400);
  await add({ linkUrl: "javascript:alert(0)" }, 400);
  const imagePath = "notice/image?serviceId=" + serviceId;
  const png = await sharp({ create: { width: 5, height: 5, channels: 3, background: "green" } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.set("file", new Blob([]), "empty.png");
  await call(imagePath, "POST", form, 400);
  form.set("file", new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]), "large.png");
  await call(imagePath, "POST", form, 413);
  form.set("file", new Blob(["invalid"], { type: "image/png" }), "image.png");
  await call(imagePath, "POST", form, 400);
  form.set("file", new Blob([png], { type: "image/png" }), "image.png");
  form.append("file", new Blob([png]), "image.png");
  await call(imagePath, "POST", form, 400);
  form.set("file", new Blob([png], { type: "image/png" }), "image.png");
  const { imageId } = await call(imagePath, "POST", form, 201);
  await add({ serviceId: other.serviceId, imageId }, 400);
  const first = await add({
    title: "첫 공지",
    popup: true,
    platform: "android",
    minVersion: "1.2.0",
    maxVersion: "1.10.0",
    imageId,
  });
  await add({ imageId }, 400);
  const second = await add({ title: "두 번째", minVersion: "1.2.0", maxVersion: "1.2.0" });
  await add({ startsAt: future });
  await add({ startsAt: past, endsAt: new Date(Date.now() - 1000).toISOString() });
  await add({ isActive: false });
  await add({ mode: "debug" });
  assert.equal((await feed("1.2.0", "android", "debug")).notices.length, 1);
  assert.equal((await feed("1.2.0", "ios")).notices.length, 1);
  assert.equal((await feed("1.10.0")).notices.length, 1);
  assert.equal((await feed("1.10.1")).notices.length, 0);
  assert.equal((await feed("1.1.99")).notices.length, 0);
  const otherKey = { "X-API-Key": other.apiKey };
  assert.equal((await feed("1.2.0", "android", "release", otherKey)).notices.length, 0);
  const urgent = await add({ kind: "urgent" });
  const outage = await add({ kind: "maintenance", blockAccess: true, endsAt: future });
  const advisory = await add({ kind: "maintenance" });
  const data = await feed();
  assert.equal(data.blockAccess, true);
  assert.deepEqual(
    data.notices.map((n) => n.noticeId),
    [outage, advisory, urgent, second, first].map((n) => n.noticeId),
  );
  assert.deepEqual(
    data.notices.map((n) => n.popup),
    [true, true, true, false, true],
  );
  assert.equal((await call(list)).notices.length, 6);
  assert.equal((await call(list + "&page=2")).notices.length, 2);
  assert.equal((await call("notice/" + outage.noticeId)).notice.title, outage.title);
  const imageUrl = data.notices.at(-1).imageUrl;
  const count = async () => (await call("call/notice/all?serviceId=" + serviceId)).byMenu.notice;
  const before = await count();
  assert.ok(before > 0);
  const preview = await call("notice/preview?serviceId=" + serviceId + "&" + query);
  assert.equal(preview.update.updateType, "OPTIONAL");
  assert.deepEqual(
    preview.notices.map((n) => n.noticeId),
    data.notices.map((n) => n.noticeId),
  );
  const res = await fetch(origin + imageUrl, { headers: key });
  assert.equal(res.status, 200);
  assert.equal((await sharp(await res.arrayBuffer()).metadata()).format, "webp");
  assert.equal((await fetch(origin + imageUrl, { headers: otherKey })).status, 404);
  assert.equal(
    (await fetch(origin + imageUrl.replace("os=android", "os=ios"), { headers: key })).status,
    404,
  );
  assert.equal(await count(), before);
  await call("notice/" + outage.noticeId + "/status/edit", "PATCH", { ...scope, isActive: false });
  assert.equal((await feed()).blockAccess, false);
  const edit = async (fields) =>
    (await call("notice/edit", "PATCH", { ...scope, noticeId: first.noticeId, ...fields })).notice;
  assert.equal((await edit({ content: "수정" })).revision, 1);
  assert.equal((await edit({ renotify: true })).revision, 2);
  assert.equal((await feed()).notices[2].noticeId, first.noticeId);
  await edit({ imageId: null });
  await call("notice/image/" + imageId, "GET", undefined, 404);
  const replacement = await call(imagePath, "POST", form, 201);
  await edit(replacement);
  await call("notice/delete", "DELETE", { ...scope, noticeId: first.noticeId });
  await call("notice/image/" + replacement.imageId, "GET", undefined, 404);
  await call("notice/" + first.noticeId, "GET", undefined, 404);
}
