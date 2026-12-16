"use client";

import { dateLabel, ServiceSearch, useApi } from "../_components/api";
import { useState } from "react";

import { Badge, Card, Icon, Pagination, SearchInputDemo, useToast } from "@/components";

import styles from "../versions/versions.module.css";
import localStyles from "./active-status.module.css";

type UserStatus = "normal" | "dormant" | "suspended";
type UserRow = {
  deviceName: string;
  lastAccessAt: string;
  mode: string;
  os: "android" | "ios";
  status: UserStatus;
  userUuid: string;
  appVersion: string;
};
type SortDirection = "asc" | "desc";
const PAGE_SIZE = 8;
const TABLE_COLUMN_COUNT = 6;
const statusMeta: Record<UserStatus, { label: string; variant: "danger" | "success" | "warning" }> = {
  dormant: { label: "비활성", variant: "warning" },
  normal: { label: "활성", variant: "success" },
  suspended: { label: "장기 미접속", variant: "danger" },
};

export function ActiveStatusClient() {
  const { showToast } = useToast();
  const [osSortDirection, setOsSortDirection] = useState<SortDirection | null>(null);
  const [page, setPage] = useState(1);
  const [selectedService, setSelectedService] = useState("");
  const [uuidKeyword, setUuidKeyword] = useState("");
  const [windowStart, setWindowStart] = useState(1);
  const [mode, setMode] = useState("release");
  const [os, setOs] = useState("");
  const q = new URLSearchParams({ page: String(page), mode, keyword: uuidKeyword });
  if (osSortDirection) q.set("sort", "os," + osSortDirection);
  if (os) q.set("os", os);
  const { data, loading, error, reload } = useApi<{ users: UserRow[]; totalCount: number }>(
    selectedService ? "user/" + selectedService + "/list?" + q : null,
  );
  const hasSelectedService = !!selectedService;
  const visibleRows = data?.users ?? [];
  const count = data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const emptyRows = count ? PAGE_SIZE - visibleRows.length : 0;
  const rowStart = count ? (page - 1) * PAGE_SIZE + 1 : 0;
  const rowEnd = Math.min(page * PAGE_SIZE, count);

  const resetPage = () => {
    setPage(1);
    setWindowStart(1);
  };

  const handleWindowChange = (nextWindowStart: number) => {
    setWindowStart(nextWindowStart);
    setPage(nextWindowStart);
  };

  const handleOsSort = () => {
    setOsSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    resetPage();
  };

  const copyUuid = async (uuid: string) => {
    try {
      await copyText(uuid);
      showToast("success", "복사 완료", "UUID가 복사 되었습니다");
    } catch {
      showToast("warning", "복사 실패", "UUID를 다시 선택해주세요.");
    }
  };

  return (
    <section className={styles.bodyStack} aria-label="활성 현황 작업">
      <Card className={styles.summaryCard} aria-label="활성 현황 안내">
        <div>
          <h2>활성 현황</h2>
          <p>서비스별 유저 접속 상태를 확인합니다.</p>
        </div>
      </Card>

      <section className={styles.layout} aria-label="활성 현황 본문">
        <Card className={styles.serviceCard} aria-label="서비스 선택">
          <div className={styles.serviceBody}>
            <ServiceSearch
              onSelect={(s) => {
                setSelectedService(s?.serviceId ?? "");
                setUuidKeyword("");
                setOsSortDirection(null);
                resetPage();
                reload();
              }}
            />
          </div>
        </Card>

        <Card
          className={[styles.listCard, localStyles.listCard, hasSelectedService ? "" : styles.listCardEmpty].join(
            " ",
          )}
        >
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitleRow}>
              <h2>유저 목록</h2>
              {hasSelectedService && (
                <>
                  <select
                    className="input"
                    style={{ width: "auto" }}
                    aria-label="배포 환경"
                    value={mode}
                    onChange={(e) => {
                      setMode(e.target.value);
                      resetPage();
                    }}
                  >
                    <option value="release">Release</option>
                    <option value="debug">Debug</option>
                  </select>
                  <select
                    className="input"
                    style={{ width: "auto" }}
                    aria-label="OS 필터"
                    value={os}
                    onChange={(e) => {
                      setOs(e.target.value);
                      resetPage();
                    }}
                  >
                    <option value="">전체 OS</option>
                    <option value="android">Android</option>
                    <option value="ios">iOS</option>
                  </select>
                </>
              )}
            </div>
            {hasSelectedService ? <span className={styles.sectionCount}>총 {count}건</span> : null}
          </div>

          {hasSelectedService ? (
            <>
              <div className={localStyles.tableFilter}>
                <SearchInputDemo
                  inputLabel="UUID 검색"
                  onClear={() => {
                    setUuidKeyword("");
                    resetPage();
                  }}
                  onSearch={(value) => {
                    setUuidKeyword(value);
                    reload();
                    resetPage();
                  }}
                  placeholder="UUID를 입력"
                  searchLabel="조회"
                />
              </div>

              <div className="table-wrap">
                <table className="table-fixed">
                  <colgroup>
                    <col className={localStyles.uuidCol} />
                    <col className={localStyles.statusCol} />
                    <col className={localStyles.osCol} />
                    <col className={localStyles.versionCol} />
                    <col className={localStyles.deviceCol} />
                    <col className={localStyles.accessCol} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>유저 UUID</th>
                      <th>상태</th>
                      <th>
                        <button className={styles.sortButton} onClick={handleOsSort} type="button">
                          <span>OS</span>
                          {osSortDirection ? (
                            <Icon
                              className={styles.sortIconActive}
                              name={osSortDirection === "asc" ? "arrowUp" : "arrowDown"}
                              size={12}
                            />
                          ) : (
                            <span className={styles.sortIdleMark} aria-hidden="true">
                              -
                            </span>
                          )}
                        </button>
                      </th>
                      <th>버전</th>
                      <th>기기</th>
                      <th>접속 일자</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!count && (
                      <tr>
                        <td colSpan={6}>{error ?? (loading ? "조회 중…" : "접속 기록이 없습니다.")}</td>
                      </tr>
                    )}
                    {visibleRows.map((row) => {
                      const status = statusMeta[row.status];

                      return (
                        <tr key={row.os + row.userUuid}>
                          <td>
                            <button
                              className={localStyles.uuidButton}
                              onClick={() => copyUuid(row.userUuid)}
                              title="UUID 복사"
                              type="button"
                            >
                              {row.userUuid}
                            </button>
                          </td>
                          <td>
                            <Badge variant={status.variant}>{status.label}</Badge>
                          </td>
                          <td>
                            <Icon
                              className={localStyles.osIcon}
                              name={row.os === "android" ? "symbolAndroid" : "symbolIOS"}
                              size={24}
                              title={row.os}
                            />
                          </td>
                          <td>
                            <strong className={styles.versionText}>{row.appVersion}</strong>
                          </td>
                          <td>{row.deviceName}</td>
                          <td>{dateLabel(row.lastAccessAt)}</td>
                        </tr>
                      );
                    })}
                    {Array.from({ length: emptyRows }, (_, rowIndex) => (
                      <tr
                        aria-hidden="true"
                        className={styles.tableEmptyRow}
                        key={`empty-active-status-row-${rowIndex}`}
                      >
                        {Array.from({ length: TABLE_COLUMN_COUNT }, (_, cellIndex) => (
                          <td key={`empty-active-status-cell-${rowIndex}-${cellIndex}`}>&nbsp;</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={styles.tableFooter}>
                <span>
                  {rowStart}-{rowEnd} / {count}건
                </span>
                <Pagination
                  current={page}
                  onChange={setPage}
                  onWindowChange={handleWindowChange}
                  total={totalPages}
                  windowStart={windowStart}
                />
              </div>
            </>
          ) : (
            <p className={styles.listPlaceholder}>위에서 서비스를 선택해주세요.</p>
          )}
        </Card>
      </section>
    </section>
  );
}

async function copyText(value: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Fall back to a temporary textarea for browser contexts without clipboard permission.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();

  try {
    document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }
}
