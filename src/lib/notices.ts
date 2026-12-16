import type { Mode, OS } from "./versions";

export const imageLimit = 5 * 1024 * 1024;
export const noticeKinds = ["normal", "urgent", "maintenance"] as const;
export type NoticeKind = (typeof noticeKinds)[number];
export type Notice = {
  noticeId: string;
  serviceId: string;
  mode: Mode;
  platform: OS | "all";
  minVersion: string | null;
  maxVersion: string | null;
  kind: NoticeKind;
  title: string;
  content: string;
  imageId: string | null;
  linkUrl: string | null;
  startsAt: string;
  endsAt: string | null;
  isActive: boolean;
  popup: boolean;
  blockAccess: boolean;
  revision: number;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
};
export type MobileNotice = Pick<
  Notice,
  | "noticeId"
  | "kind"
  | "title"
  | "content"
  | "linkUrl"
  | "startsAt"
  | "endsAt"
  | "popup"
  | "blockAccess"
  | "revision"
  | "publishedAt"
> & { imageUrl: string | null };
export type NoticeFeed = { notices: MobileNotice[]; blockAccess: boolean; serverTime: string };
