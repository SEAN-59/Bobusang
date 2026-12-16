import { useEffect, useState } from "react";
import { Button, Modal, ModalBody, ModalHeader } from "@/components";
import type { MobileNotice, NoticeFeed } from "@/lib/notices";
import { versionPattern, type Mode, type Service } from "@/lib/versions";
import { useApi } from "../_components/api";
import { dateTime, Kind, kst, NoticeView } from "./notice-view";
import styles from "./notices.module.css";

type PreviewFeed = NoticeFeed & {
  update: { updateType: "NONE" | "FORCE" | "OPTIONAL"; latestVersion: string } | null;
};
function hideKey(n: MobileNotice) {
  return "bobusang.preview." + n.noticeId + "." + n.revision;
}

function Device({ feed, reload }: { feed: PreviewFeed; reload: () => void }) {
  const { notices, update, serverTime } = feed;
  const today = kst(serverTime).slice(0, 10);
  const [popup] = useState(() =>
    notices.find((n) => {
      if (!n.popup) return false;
      if (n.kind !== "normal") return true;
      const hidden = localStorage.getItem(hideKey(n));
      return hidden !== "always" && hidden !== today;
    }),
  );
  const [dismissed, setDismissed] = useState(false);
  const [selected, setSelected] = useState<MobileNotice | null>(null);
  useEffect(() => {
    const remaining = notices.flatMap((n) =>
      n.endsAt ? [Date.parse(n.endsAt) - Date.parse(serverTime)] : [],
    );
    if (!remaining.length) return;
    const timer = setTimeout(reload, Math.max(100, Math.min(...remaining, 2147483647)));
    return () => clearTimeout(timer);
  }, [notices, serverTime, reload]);

  if (
    !dismissed &&
    !feed.blockAccess &&
    update &&
    (update.updateType === "FORCE" ||
      (update.updateType === "OPTIONAL" && (!popup || popup.kind === "normal")))
  ) {
    return (
      <div className={styles.stack}>
        <h3>{update.updateType === "FORCE" ? "필수 업데이트" : "선택 업데이트"}</h3>
        <p>최신 버전 {update.latestVersion}</p>
        {update.updateType === "OPTIONAL" && <Button onClick={() => setDismissed(true)}>나중에</Button>}
      </div>
    );
  }
  if (popup && !dismissed) {
    function hide(n: MobileNotice, until: string) {
      localStorage.setItem(hideKey(n), until);
      setDismissed(true);
    }
    return (
      <div className={styles.stack}>
        <NoticeView notice={popup} />
        {feed.blockAccess ? (
          <Button onClick={reload}>점검 상태 다시 확인</Button>
        ) : (
          <div className={styles.line}>
            {popup.kind === "normal" && (
              <>
                <Button size="sm" variant="secondary" onClick={() => hide(popup, today)}>
                  오늘 그만 보기
                </Button>
                <Button size="sm" variant="secondary" onClick={() => hide(popup, "always")}>
                  다시 보지 않기
                </Button>
              </>
            )}
            <Button size="sm" onClick={() => setDismissed(true)}>
              확인
            </Button>
          </div>
        )}
      </div>
    );
  }
  if (selected)
    return (
      <div className={styles.stack}>
        <NoticeView notice={selected} />
        <Button variant="secondary" onClick={() => setSelected(null)}>
          목록
        </Button>
      </div>
    );
  return (
    <section className={styles.board}>
      <h3>공지사항</h3>
      {notices.map((n) => (
        <button type="button" key={n.noticeId} onClick={() => setSelected(n)}>
          <Kind kind={n.kind} />
          <div>
            {n.title}
            <span className={styles.note}>{dateTime(n.publishedAt)}</span>
          </div>
        </button>
      ))}
      {!notices.length && <p className={styles.muted}>게시 중인 공지가 없습니다.</p>}
    </section>
  );
}

export function NoticePreview({ service, mode, close }: { service: Service; mode: Mode; close: () => void }) {
  const [scope, setScope] = useState({ os: service.androidBundleId ? "android" : "ios", version: "1.0.0" });
  const query = new URLSearchParams({ serviceId: service.serviceId, mode, ...scope });
  const { data, loading, error, reload } = useApi<PreviewFeed>("notice/preview?" + query);
  return (
    <Modal isOpen onClose={close}>
      <ModalHeader onClose={close}>앱 미리보기 · {mode === "release" ? "Release" : "Debug"}</ModalHeader>
      <ModalBody>
        <form
          className={styles.previewForm}
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            setScope({ os: String(fields.get("os")), version: String(fields.get("version")) });
            reload();
          }}
        >
          <select className="input" aria-label="미리보기 OS" defaultValue={scope.os} name="os">
            {service.androidBundleId && <option value="android">Android</option>}
            {service.iosBundleId && <option value="ios">iOS</option>}
          </select>
          <input
            aria-label="미리보기 버전"
            name="version"
            required
            className="input"
            defaultValue={scope.version}
            pattern={versionPattern.source}
            title="예: 1.2.3"
          />
          <Button type="submit">조회</Button>
        </form>
        <div className={styles.preview}>
          {data ? (
            <Device key={data.serverTime} feed={data} reload={reload} />
          ) : (
            <p>{loading ? "조회 중..." : error}</p>
          )}
        </div>
      </ModalBody>
    </Modal>
  );
}
