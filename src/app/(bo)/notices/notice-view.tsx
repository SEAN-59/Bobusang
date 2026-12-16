import Image from "next/image";
import { Badge } from "@/components";
import type { Notice, MobileNotice, NoticeKind } from "@/lib/notices";
import styles from "./notices.module.css";

export const osNames = { all: "전체", android: "Android", ios: "iOS" };
export const kindNames = { normal: "일반", urgent: "긴급", maintenance: "점검" };
export function Kind({ kind }: { kind: NoticeKind }) {
  return (
    <Badge variant={kind === "urgent" ? "danger" : kind === "maintenance" ? "warning" : "accent"}>
      {kindNames[kind]}
    </Badge>
  );
}
export function kst(time: string) {
  return new Date(Date.parse(time) + 9 * 3600000).toISOString().slice(0, 16);
}
export function dateTime(time: string) {
  return kst(time).replace("T", " ").replaceAll("-", ".");
}
export function audience(n: Notice) {
  if (!n.minVersion && !n.maxVersion) return "모든 버전";
  if (n.minVersion === n.maxVersion) return n.minVersion;
  return n.minVersion && n.maxVersion
    ? n.minVersion + " ~ " + n.maxVersion
    : n.minVersion
      ? n.minVersion + " 이상"
      : n.maxVersion + " 이하";
}
export function NoticeView({ notice: n }: { notice: MobileNotice | Notice }) {
  const image = "imageUrl" in n ? n.imageUrl : n.imageId && "/api/v1/notice/image/" + n.imageId;
  return (
    <article className={styles.article}>
      <div className={styles.line}>
        <Kind kind={n.kind} />
        {n.blockAccess && <Badge variant="danger">앱 이용 차단</Badge>}
      </div>
      <h3>{n.title}</h3>
      <div className={styles.muted}>
        {dateTime(n.startsAt)} ~ {n.endsAt ? dateTime(n.endsAt) : "종료일 없음"} (KST)
      </div>
      {image && (
        <Image
          unoptimized
          className={styles.picture}
          src={image}
          width={400}
          height={240}
          alt="공지 첨부 이미지"
        />
      )}
      <p>{n.content}</p>
      {n.linkUrl && (
        <a href={n.linkUrl} target="_blank" rel="noopener noreferrer">
          자세히 보기
        </a>
      )}
    </article>
  );
}
