"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Card, Modal, ModalBody, ModalFooter, ModalHeader, Pagination } from "@/components";
import type { Notice } from "@/lib/notices";
import type { Mode, Service } from "@/lib/versions";
import { api, ServiceSearch, useApi, useSave } from "../_components/api";
import base from "../versions/versions.module.css";
import { NoticeEditor } from "./notice-editor";
import { NoticePreview } from "./notice-preview";
import { audience, dateTime, Kind, NoticeView, osNames } from "./notice-view";
import styles from "./notices.module.css";

function Status({ notice: n, serverTime }: { notice: Notice; serverTime: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const until = [n.startsAt, n.endsAt]
      .map((t) => (t ? Date.parse(t) - Date.parse(serverTime) - elapsed : 0))
      .filter((t) => t > 0);
    if (!n.isActive || !until.length) return;
    const timer = setTimeout(() => setElapsed(elapsed + Date.now() - start), Math.min(...until, 2147483647));
    return () => clearTimeout(timer);
  }, [n, serverTime, elapsed]);
  const now = Date.parse(serverTime) + elapsed;
  if (!n.isActive) return <Badge variant="neutral">중지</Badge>;
  if (Date.parse(n.startsAt) > now) return <Badge variant="accent">예약</Badge>;
  if (n.endsAt && Date.parse(n.endsAt) <= now) return <Badge variant="neutral">종료</Badge>;
  return <Badge variant="success">게시 중</Badge>;
}

const size = 6;
type List = { notices: Notice[]; totalCount: number; serverTime: string };

export function NoticesClient() {
  const [service, setService] = useState<Service | null>(null);
  const [mode, setMode] = useState<Mode>("release");
  const [editor, setEditor] = useState<"new" | Notice | null>(null);
  const [detail, setDetail] = useState<Notice | null>(null);
  const [preview, setPreview] = useState(false);
  const [page, setPage] = useState(1);
  const [windowStart, setWindowStart] = useState(1);
  const { busy, run } = useSave();
  const { data, loading, error, reload } = useApi<List>(
    service
      ? "notice/list?serviceId=" + service.serviceId + "&mode=" + mode + "&page=" + page + "&size=" + size
      : null,
  );
  const count = data?.totalCount ?? 0;
  function move(p = 1) {
    setWindowStart(p);
    setPage(p);
  }
  function toggle(n: Notice) {
    void run(
      async () => {
        await api("notice/" + n.noticeId + "/status/edit", "PATCH", {
          serviceId: n.serviceId,
          mode,
          isActive: !n.isActive,
        });
        reload();
      },
      n.isActive ? "공지를 중지했습니다." : "공지를 활성화했습니다.",
    );
  }
  function remove(n: Notice) {
    if (!window.confirm("‘" + n.title + "’ 공지를 삭제할까요?")) return;
    void run(async () => {
      await api("notice/delete", "DELETE", { serviceId: n.serviceId, mode, noticeId: n.noticeId });
      setDetail(null);
      if (data?.notices.length === 1 && page > 1) move();
      reload();
    }, "공지를 삭제했습니다.");
  }
  return (
    <section className={base.bodyStack} aria-label="공지사항 관리 작업">
      <Card className={base.summaryCard}>
        <div>
          <h2>공지사항</h2>
          <p>서비스별 앱 공지와 점검 일정을 관리합니다.</p>
        </div>
        <div className={base.summaryActions}>
          {service && (
            <select
              aria-label="배포 환경"
              className="input"
              style={{ width: "auto" }}
              disabled={busy || !!editor}
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as Mode);
                move();
              }}
            >
              <option value="release">Release</option>
              <option value="debug">Debug</option>
            </select>
          )}
          {service && (
            <Button variant="secondary" disabled={!!editor || busy} onClick={() => setPreview(true)}>
              앱 미리보기
            </Button>
          )}
          <Button
            disabled={!service || busy || !!editor}
            aria-expanded={!!editor}
            onClick={() => setEditor("new")}
          >
            등록하기
          </Button>
        </div>
      </Card>
      <Card className={base.serviceCard} aria-label="서비스 조회">
        <div className={base.serviceBody} inert={!!editor || busy}>
          <ServiceSearch
            onSelect={(s) => {
              setService(s);
              move();
              reload();
            }}
          />
        </div>
      </Card>
      {service && editor && (
        <NoticeEditor
          service={service}
          mode={mode}
          notice={editor === "new" ? undefined : editor}
          close={() => setEditor(null)}
          saved={() => {
            if (editor === "new") move();
            setEditor(null);
            reload();
          }}
        />
      )}
      <Card className={base.listCard + (!service ? " " + base.listCardEmpty : "")}>
        <div className={base.sectionHeader}>
          <h2>공지 목록</h2>
          {data && <span className={base.sectionCount}>총 {count}건</span>}
        </div>
        {data && count ? (
          <>
            <div className="table-wrap">
              <table className={"table-fixed " + styles.table}>
                <colgroup>
                  {["10%", "27%", "17%", "21%", "13%", "12%"].map((w) => (
                    <col key={w} style={{ width: w }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th>유형</th>
                    <th>제목</th>
                    <th>대상</th>
                    <th>게시 기간 (KST)</th>
                    <th>상태</th>
                    <th>사용</th>
                  </tr>
                </thead>
                <tbody>
                  {data.notices.map((n) => (
                    <tr key={n.noticeId}>
                      <td>
                        <Kind kind={n.kind} />
                      </td>
                      <td>
                        <button
                          className={styles.title}
                          type="button"
                          title={n.title}
                          disabled={busy || !!editor}
                          onClick={() => setDetail(n)}
                        >
                          {n.title}
                        </button>
                        <span className={styles.note}>
                          {n.blockAccess ? "앱 이용 차단" : n.popup ? "팝업 · 게시판" : "게시판"}
                          {n.imageId ? " · 이미지" : ""}
                        </span>
                      </td>
                      <td>
                        {osNames[n.platform]}
                        <span className={styles.note}>{audience(n)}</span>
                      </td>
                      <td>
                        {dateTime(n.startsAt)}
                        <span className={styles.note}>
                          {n.endsAt ? "~ " + dateTime(n.endsAt) : "종료일 없음"}
                        </span>
                      </td>
                      <td>
                        <Status notice={n} serverTime={data.serverTime} />
                      </td>
                      <td>
                        <label className="toggle" title={n.isActive ? "게시 중지" : "게시 활성화"}>
                          <input
                            type="checkbox"
                            aria-label={n.title + " 사용"}
                            checked={n.isActive}
                            disabled={busy || !!editor}
                            onChange={() => toggle(n)}
                          />
                          <span className="toggle-track" />
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={base.tableFooter}>
              <span>
                {(page - 1) * size + 1}-{Math.min(page * size, count)} / {count}건
              </span>
              <Pagination
                current={page}
                total={Math.ceil(count / size)}
                onChange={setPage}
                windowStart={windowStart}
                onWindowChange={move}
              />
            </div>
          </>
        ) : (
          <p className={base.listPlaceholder}>
            {!service
              ? "위에서 서비스를 선택해주세요."
              : loading
                ? "조회 중..."
                : (error ?? "등록된 공지가 없습니다.")}
          </p>
        )}
      </Card>
      {detail && (
        <Modal isOpen onClose={() => setDetail(null)}>
          <ModalHeader onClose={() => setDetail(null)}>공지 상세</ModalHeader>
          <ModalBody scroll>
            <div className={styles.stack}>
              <NoticeView notice={detail} />
              <div className={styles.muted}>
                {osNames[detail.platform]} · {audience(detail)} · {detail.popup ? "팝업 및 게시판" : "게시판"}{" "}
                · {detail.revision}차 게시
              </div>
            </div>
          </ModalBody>
          <ModalFooter>
            <Button variant="danger" disabled={busy} onClick={() => remove(detail)}>
              삭제
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setDetail(null)}>
              닫기
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                setEditor(detail);
                setDetail(null);
                window.scrollTo({ top: 0 });
              }}
            >
              수정
            </Button>
          </ModalFooter>
        </Modal>
      )}
      {preview && service && <NoticePreview service={service} mode={mode} close={() => setPreview(false)} />}
    </section>
  );
}
