import Image from "next/image";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button, Card, Checkbox, Icon, SelectArrow } from "@/components";
import { imageLimit, noticeKinds, type Notice, type NoticeKind } from "@/lib/notices";
import { compareVersion, versionPattern, type Mode, type Service } from "@/lib/versions";
import { api, useSave } from "../_components/api";
import base from "../versions/versions.module.css";
import { kindNames, kst } from "./notice-view";
import styles from "./notices.module.css";

type Props = { service: Service; mode: Mode; notice?: Notice; close: () => void; saved: () => void };

export function NoticeEditor({ service, mode, notice: n, close, saved }: Props) {
  const [kind, setKind] = useState<NoticeKind>(n?.kind ?? "normal");
  const [block, setBlock] = useState(n?.blockAccess ?? false);
  const [popup, setPopup] = useState(n?.popup ?? false);
  const [targeted, setTargeted] = useState(!!(n?.minVersion || n?.maxVersion));
  const [range, setRange] = useState(n?.minVersion !== n?.maxVersion);
  const [start] = useState(() => kst(n?.startsAt ?? new Date().toISOString()));
  const [imageId, setImageId] = useState(n?.imageId ?? null);
  const [upload, setUpload] = useState<{ file: File; url: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { busy, error, run } = useSave();
  useEffect(() => {
    if (upload) return () => URL.revokeObjectURL(upload.url);
  }, [upload]);
  const file = upload?.file;
  const thumb = upload?.url ?? (imageId && "/api/v1/notice/image/" + imageId);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const text = (name: string) => String(fields.get(name) ?? "").trim();
    const time = (name: string) => (text(name) ? new Date(text(name) + ":00+09:00").toISOString() : null);
    void run(
      async () => {
        const minVersion = text("minVersion") || null;
        const maxVersion = range ? text("maxVersion") || null : minVersion;
        if (targeted && !minVersion && !maxVersion) throw new Error("대상 버전을 입력해주세요.");
        if ([minVersion, maxVersion].some((v) => v && !versionPattern.test(v)))
          throw new Error("버전을 1.2.3 형식으로 입력해주세요.");
        if (minVersion && maxVersion && compareVersion(minVersion, maxVersion) > 0)
          throw new Error("최대 버전은 최소 버전보다 낮을 수 없습니다.");
        const startsAt = n && start === text("startsAt") ? n.startsAt : time("startsAt");
        const endsAt = n?.endsAt && kst(n.endsAt) === text("endsAt") ? n.endsAt : time("endsAt");
        if (!startsAt || (endsAt && startsAt >= endsAt)) throw new Error("게시 기간을 확인해주세요.");
        if (!text("title") || !text("content")) throw new Error("제목과 내용을 입력해주세요.");
        let image = imageId;
        if (file) {
          if (file.size > imageLimit) throw new Error("이미지는 5MB 이하로 등록해주세요.");
          const form = new FormData();
          form.set("file", file);
          image = (
            await api<{ imageId: string }>("notice/image?serviceId=" + service.serviceId, "POST", form)
          ).imageId;
          setImageId(image);
          setUpload(null);
        }
        await api(n ? "notice/edit" : "notice/add", n ? "PATCH" : "POST", {
          serviceId: service.serviceId,
          mode,
          noticeId: n?.noticeId,
          kind,
          title: text("title"),
          content: text("content"),
          platform: text("platform"),
          minVersion,
          maxVersion,
          startsAt,
          endsAt,
          imageId: image,
          linkUrl: text("linkUrl") || null,
          isActive: fields.has("isActive"),
          blockAccess: block,
          popup: kind !== "normal" || popup,
          renotify: fields.has("renotify"),
        });
        saved();
      },
      n ? "공지를 수정했습니다." : "공지를 등록했습니다.",
    );
  }
  return (
    <Card className={base.formCard}>
      <div className={base.formHeader}>
        <h2>
          공지 {n ? "수정" : "등록"} · {service.name} · {mode === "release" ? "Release" : "Debug"}
        </h2>
        <button
          type="button"
          aria-label="공지 작성 닫기"
          className={base.formCloseButton}
          disabled={busy}
          onClick={close}
        >
          <Icon name="close" size={18} />
        </button>
      </div>
      <form className={base.formStack} onSubmit={save}>
        <fieldset disabled={busy} className={styles.editor}>
          <div className={styles.stack}>
            <label className="form-group">
              <span className="form-label">
                제목<span className={base.required}>*</span>
              </span>
              <input
                className="input"
                name="title"
                required
                maxLength={120}
                defaultValue={n?.title}
                placeholder="공지 제목"
              />
            </label>
            <label className="form-group">
              <span className="form-label">
                내용<span className={base.required}>*</span>
              </span>
              <textarea
                className={"input " + styles.textarea}
                name="content"
                required
                maxLength={4000}
                defaultValue={n?.content}
                placeholder="공지 내용"
              />
            </label>
            <div className="form-group">
              <span className="form-label">이미지</span>
              <div className={base.fileDropBox}>
                {thumb ? (
                  <Image
                    unoptimized
                    src={thumb}
                    width={42}
                    height={42}
                    alt="첨부 이미지"
                    className={styles.thumb}
                  />
                ) : null}
                <span className={base.fileDropText}>
                  {file?.name ?? (imageId ? "첨부 이미지" : "JPG, PNG, WebP · 1장 · 최대 5MB")}
                </span>
                <input
                  ref={input}
                  hidden
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="공지 이미지"
                  onChange={(e) => {
                    const next = e.target.files?.[0];
                    if (next) setUpload({ file: next, url: URL.createObjectURL(next) });
                    e.target.value = "";
                  }}
                />
                <Button size="sm" variant="secondary" onClick={() => input.current?.click()}>
                  {imageId || file ? "변경" : "파일 선택"}
                </Button>
                {(imageId || file) && (
                  <button
                    aria-label="이미지 삭제"
                    title="이미지 삭제"
                    type="button"
                    className={base.formCloseButton}
                    onClick={() => {
                      setUpload(null);
                      setImageId(null);
                    }}
                  >
                    <Icon name="close" size={16} />
                  </button>
                )}
              </div>
            </div>
            <label className="form-group">
              <span className="form-label">연결 URL</span>
              <input
                className="input"
                type="url"
                name="linkUrl"
                maxLength={2048}
                placeholder="https://"
                defaultValue={n?.linkUrl ?? ""}
              />
            </label>
          </div>
          <div className={styles.stack}>
            <div className={styles.pair}>
              <label className="form-group">
                <span className="form-label">유형</span>
                <span className="select-wrap">
                  <select
                    className="input select-input"
                    name="kind"
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value as NoticeKind);
                      setBlock(false);
                    }}
                  >
                    {noticeKinds.map((k) => (
                      <option key={k} value={k}>
                        {kindNames[k]}
                      </option>
                    ))}
                  </select>
                  <SelectArrow />
                </span>
              </label>
              <label className="form-group">
                <span className="form-label">대상 OS</span>
                <span className="select-wrap">
                  <select className="input select-input" name="platform" defaultValue={n?.platform ?? "all"}>
                    <option value="all">전체</option>
                    {n?.platform === "android" && !service.androidBundleId && (
                      <option value="android" disabled>
                        Android (미등록)
                      </option>
                    )}
                    {n?.platform === "ios" && !service.iosBundleId && (
                      <option value="ios" disabled>
                        iOS (미등록)
                      </option>
                    )}
                    {service.androidBundleId && <option value="android">Android</option>}
                    {service.iosBundleId && <option value="ios">iOS</option>}
                  </select>
                  <SelectArrow />
                </span>
              </label>
            </div>
            <div className={styles.line}>
              <Checkbox checked={targeted} onChange={(e) => setTargeted(e.target.checked)}>
                버전 지정
              </Checkbox>
              {targeted ? (
                <select
                  className="input"
                  aria-label="버전 조건"
                  value={range ? "range" : "exact"}
                  onChange={(e) => setRange(e.target.value === "range")}
                >
                  <option value="exact">특정 버전</option>
                  <option value="range">버전 범위</option>
                </select>
              ) : (
                <span className={styles.muted}>모든 버전</span>
              )}
            </div>
            {targeted && (
              <div className={styles.pair} key={String(range)}>
                <input
                  className="input"
                  name="minVersion"
                  aria-label={range ? "최소 버전" : "대상 버전"}
                  placeholder={range ? "최소 버전" : "예: 1.2.3"}
                  required={!range}
                  defaultValue={n?.minVersion ?? ""}
                />
                {range && (
                  <input
                    className="input"
                    name="maxVersion"
                    aria-label="최대 버전"
                    placeholder="최대 버전"
                    defaultValue={n?.maxVersion ?? ""}
                  />
                )}
              </div>
            )}
            <label className="form-group">
              <span className="form-label">
                게시 시작 (KST)<span className={base.required}>*</span>
              </span>
              <input className="input" type="datetime-local" name="startsAt" defaultValue={start} required />
            </label>
            <label className="form-group">
              <span className="form-label">
                게시 종료 (KST){block && <span className={base.required}>*</span>}
              </span>
              <input
                className="input"
                type="datetime-local"
                name="endsAt"
                defaultValue={n?.endsAt ? kst(n.endsAt) : ""}
                required={block}
              />
            </label>
            <div className={base.optionPanel}>
              <div className={styles.line}>
                <Checkbox name="isActive" defaultChecked={n?.isActive ?? true}>
                  게시 사용
                </Checkbox>
                <Checkbox
                  checked={kind !== "normal" || popup}
                  disabled={kind !== "normal"}
                  onChange={(e) => setPopup(e.target.checked)}
                >
                  팝업 표시
                </Checkbox>
                {kind === "maintenance" && (
                  <Checkbox checked={block} onChange={(e) => setBlock(e.target.checked)}>
                    앱 이용 차단
                  </Checkbox>
                )}
              </div>
              {n && <Checkbox name="renotify">재공지 (기존 팝업 숨김 해제)</Checkbox>}
            </div>
          </div>
        </fieldset>
        <div className={styles.actions}>
          {error && <span role="alert">{error}</span>}
          <Button variant="secondary" disabled={busy} onClick={close}>
            취소
          </Button>
          <Button type="submit" disabled={busy} isLoading={busy}>
            {n ? "수정하기" : "등록하기"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
