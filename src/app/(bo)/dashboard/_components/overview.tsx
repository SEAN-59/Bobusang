"use client";

import { useState } from "react";
import { Badge, Button, Card, Icon } from "@/components";
import { useApi } from "../../_components/api";
import styles from "../dashboard.module.css";

type Totals = {
  totalCount: number;
  successCount: number;
  failureCount: number;
  externalCount: number;
  byMenu: Record<string, number>;
  services: { serviceId: string; serviceName: string; count: number }[];
};
const labels = {
  version: "앱 버전 조회",
  url: "설치 URL 조회",
  download: "배포 파일 다운로드",
  activation: "서비스 활성화 확인",
  info: "앱 접속 정보 전송",
  notice: "공지사항 조회",
};

export function Overview() {
  const [serviceId, setServiceId] = useState("");
  const health = useApi<{ status: string }>("health");
  const total = useApi<Totals>("call/total");
  const selected = useApi<Totals>(serviceId ? "call/total?serviceId=" + serviceId : null);
  const counts = serviceId ? selected : total;
  const data = counts.data;
  return (
    <>
      <section className={styles.statusGrid} aria-label="전체 상태">
        <Card className={styles.statusCard}>
          <div className={styles.cardTopline}>
            <span className={styles.cardLabel}>API 상태</span>
            <Badge variant={health.error ? "danger" : "success"}>
              {health.loading ? "확인 중" : health.error ? "점검 필요" : "운영 중"}
            </Badge>
          </div>
          <strong className={styles.cardValue}>{health.loading ? "…" : health.error ? "오류" : "정상"}</strong>
          <span className={styles.cardMeta}>
            오늘 전체 {total.data?.totalCount.toLocaleString() ?? "-"}건 · 성공{" "}
            {total.data?.successCount.toLocaleString() ?? "-"}건 · 실패{" "}
            {total.data?.failureCount.toLocaleString() ?? "-"}건
          </span>
        </Card>
        <Card className={styles.statusCard}>
          <div className={styles.cardTopline}>
            <span className={styles.cardLabel}>총 외부 호출</span>
            <Button
              aria-label="새로고침"
              title="새로고침"
              variant="ghost"
              size="sm"
              disabled={total.loading}
              onClick={() => {
                health.reload();
                total.reload();
                selected.reload();
              }}
            >
              <Icon name="refresh" size={16} />
            </Button>
          </div>
          <strong className={styles.cardValue}>{total.data?.externalCount.toLocaleString() ?? "-"}</strong>
          <span className={styles.cardMeta}>오늘 누적 요청</span>
        </Card>
      </section>
      <section className={styles.dashboardGrid} aria-label="운영 현황">
        <Card className={styles.callCard}>
          <div className={styles.sectionHeader}>
            <h2>외부 호출 현황</h2>
            <select
              aria-label="서비스별 호출 현황"
              className="input"
              style={{ width: "auto", maxWidth: "50%" }}
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
            >
              <option value="">전체 서비스</option>
              {total.data?.services.map((s) => (
                <option key={s.serviceId} value={s.serviceId}>
                  {s.serviceName} ({s.count})
                </option>
              ))}
            </select>
          </div>
          {counts.error && <p role="alert">{counts.error}</p>}
          <div className={styles.callList}>
            {Object.entries(labels).map(([menu, label]) => {
              const value = data?.byMenu[menu] ?? 0;
              return (
                <div className={styles.callRow} key={menu}>
                  <div className={styles.callInfo}>
                    <span>{label}</span>
                    <strong>{data ? value.toLocaleString() : "-"}</strong>
                  </div>
                  <div className={styles.callTrack} aria-hidden="true">
                    <span style={{ width: (value / (data?.externalCount || 1)) * 100 + "%" }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </section>
    </>
  );
}
