import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { testNotices } from "./notices.mjs";

// Run against a disposable local database only. Every run registers fresh services.
test("Admin to mobile: updates, activity, files and access boundaries", async () => {
  assert.equal(process.env.BOBUSANG_TEST_DB, "disposable", "Use a disposable local test instance");
  const port = Number(process.env.TEST_PORT);
  assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, "Set TEST_PORT to the local test server port");
  const origin = `http://localhost:${port}`;
  let auth = {};
  async function call(path, method = "GET", payload, status = 200, headers = auth) {
    const multipart = payload instanceof FormData;
    const res = await fetch(origin + "/api/v1/" + path, {
      method,
      headers: { ...headers, ...(payload && !multipart ? { "content-type": "application/json" } : {}) },
      body: multipart ? payload : JSON.stringify(payload),
    });
    const response = await res.json();
    assert.equal(res.status, status, method + " " + path + " " + (response.message ?? ""));
    return response;
  }
  const health = await call("health");
  const spec = await fetch(origin + "/api/openapi").then((res) => res.json());
  assert.ok(health.version);
  assert.equal(spec.info.version, health.version);
  if (process.env.TEST_PROJECT_VERSION) assert.equal(health.version, process.env.TEST_PROJECT_VERSION);

  await call("service/list", "GET", undefined, 401);
  const { token } = await call("auth/login", "POST", {
    loginId: process.env.TEST_LOGIN,
    password: process.env.TEST_PASSWORD,
  });
  auth = { authorization: "Bearer " + token.accessToken };
  await call("auth/session");
  await call("service/add", "POST", { name: "invalid" }, 400);
  const name = "QA" + randomUUID().replaceAll("-", "");
  const create = async (n) =>
    (
      await call(
        "service/add",
        "POST",
        { name: n, androidBundleId: "com.test." + n, iosBundleId: "org.test." + n },
        201,
      )
    ).service;
  const service = await create(name);
  const other = await create(name + "b");
  const key = { "X-API-Key": service.apiKey };
  const serviceId = service.serviceId;
  await call("service/" + serviceId + "/edit", "PATCH", { ...service, memo: "changed" });
  assert.equal(
    (await call("service/list?keyword=" + name)).services.find((s) => s.serviceId === serviceId).memo,
    "changed",
  );
  const base = "version/" + serviceId;
  const release = {
    platform: "android",
    mode: "release",
    version: "1.0.0",
    forceUpdate: false,
    optionalUpdate: false,
    storeDeploy: true,
    installUrl: "https://example.org/app",
    showContent: true,
    updateContent: "First",
  };
  const add = (data, status = 201) => call(base + "/add", "POST", { ...release, ...data }, status);
  const read = (version, os = "android", mode = "release") =>
    call("app/version?os=" + os + "&mode=" + mode + "&version=" + version, "GET", undefined, 200, key);
  await call("app/activation", "GET", undefined, 401, {});
  await call("app/version?os=android&mode=release&version=1.0.0", "GET", undefined, 404, key);
  await add({});
  await add({ version: "1.2.0", forceUpdate: true });
  await add({ version: "1.1.99" }, 409);
  await add({ version: "1.2.0" }, 409);
  await add({ version: "1.2" }, 400);
  await add({ platform: "ios" });
  await add({ mode: "debug" });
  const race = await Promise.all(
    [1, 2].map(() =>
      fetch(origin + "/api/v1/" + base + "/add", {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ ...release, version: "1.10.0", optionalUpdate: true }),
      }),
    ),
  );
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await read("1.1.0")).updateType, "FORCE");
  assert.equal((await read("1.2.0")).updateType, "OPTIONAL");
  assert.equal((await read("1.10.0")).updateType, "NONE");
  assert.equal((await read("0.0.1", "ios")).latestVersion, "1.0.0");
  assert.equal((await read("0.0.1", "android", "debug")).updateType, "NONE");
  const payload = new FormData();
  payload.set("file", new Blob(["PK-test-data"]), "example.apk");
  payload.set("platform", "android");
  const { file } = await call(base + "/file", "POST", payload, 201);
  const link = "app/download/" + file.fileId;
  await call(link, "GET", undefined, 404, key);
  const { version } = await add({ version: "2.0.0", fileId: file.fileId, storeDeploy: false, installUrl: null });
  const { installUrl } = await call("app/url?os=android&mode=release", "GET", undefined, 200, key);
  assert.equal(installUrl, "/api/v1/" + link);
  await call(link, "GET", undefined, 404, { "X-API-Key": other.apiKey });
  const fileResponse = await fetch(origin + installUrl, { headers: key });
  assert.equal(await fileResponse.text(), "PK-test-data");
  const userUuid = randomUUID();
  for (const appVersion of ["1.0.0", "1.1.0"]) {
    await call(
      "app/info",
      "POST",
      { os: "android", mode: "release", userUuid, deviceName: "Pixel", appVersion },
      200,
      key,
    );
  }
  const listing = await call("user/" + serviceId + "/list?keyword=" + userUuid + "&sort=os,asc");
  assert.equal(listing.totalCount, 1);
  assert.equal(listing.users[0].appVersion, "1.1.0");
  assert.equal(listing.users[0].status, "normal");
  assert.equal((await call("call/info/all?serviceId=" + serviceId)).totalCount, 2);
  assert.ok((await call("call/total?serviceId=" + serviceId)).byMenu.version >= 6);
  await call("version/delete", "DELETE", { serviceId, versionId: version.versionId });
  assert.equal((await read("1.1.0")).latestVersion, "1.10.0");
  await call(link, "GET", undefined, 404, key);
  await testNotices({ call, serviceId, key, other, origin, spec });
  await call("service/" + serviceId + "/status/edit", "PATCH", { isActive: false });
  assert.equal((await call("app/activation", "GET", undefined, 200, key)).isActive, false);
  await call("app/version?os=android&mode=release&version=1.0.0", "GET", undefined, 403, key);
  await call("app/notice?os=android&mode=release&version=1.0.0", "GET", undefined, 403, key);
  await call("auth/logout", "POST");
  await call("auth/session", "GET", undefined, 401);
});
