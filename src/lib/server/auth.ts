import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "./db";
import { body, check, json } from "./http";

const cookieName = "bobusang_session";
function secret() {
  const key = process.env.SESSION_SECRET;
  check(key && key.length >= 32, 500, "세션 설정을 확인해주세요.");
  return new TextEncoder().encode(key);
}
function account() {
  return { loginId: process.env.ADMIN_USERNAME, role: "admin", name: process.env.ADMIN_USERNAME };
}
export async function session(request?: Request) {
  const header = request?.headers.get("authorization");
  const token = header ? header.match(/^Bearer (.+)$/i)?.[1] : (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"], issuer: "bobusang" }).catch(
    () => ({ payload: null }),
  );
  if (!payload?.jti || payload.sub !== process.env.ADMIN_USERNAME) return null;
  const result = await db.query("SELECT 1 FROM admin_sessions WHERE id=$1 AND expires_at>now()", [payload.jti]);
  return result.rowCount ? { id: payload.jti, account: account() } : null;
}
export async function login(request: Request) {
  check(
    !["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") ?? ""),
    403,
    "잘못된 요청 출처입니다.",
  );
  const { loginId, userId, password, autoLogin } = z
    .object({
      loginId: z.string().trim().max(128).optional(),
      userId: z.string().trim().max(128).optional(),
      password: z.string().min(1).max(256),
      autoLogin: z.boolean().default(false),
    })
    .parse(await body(request));
  const user = process.env.ADMIN_USERNAME,
    hash = process.env.ADMIN_PASSWORD_HASH;
  check(user && hash, 500, "로그인 설정이 없습니다.");
  check(
    (await bcrypt.compare(password, hash)) && (loginId ?? userId) === user,
    401,
    "아이디 또는 비밀번호를 확인해주세요.",
  );
  const id = crypto.randomUUID(),
    expiresIn = autoLogin ? 604800 : 3600;
  const accessToken = await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("bobusang")
    .setSubject(user)
    .setJti(id)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + expiresIn)
    .sign(secret());
  await db.query("DELETE FROM admin_sessions WHERE expires_at<=now()");
  await db.query("INSERT INTO admin_sessions VALUES ($1,now()+$2*interval '1 second')", [id, expiresIn]);
  (await cookies()).set(cookieName, accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.APP_ENV !== "local",
    sameSite: "lax",
    path: "/",
    maxAge: autoLogin ? expiresIn : undefined,
  });
  return json({ ok: true, account: account(), token: { type: "Bearer", accessToken, expiresIn } });
}
export async function logout(id: string) {
  await db.query("DELETE FROM admin_sessions WHERE id=$1", [id]);
  (await cookies()).delete(cookieName);
  return json({ loggedOut: true });
}
