"use client";

import { api, dateLabel, ServiceSearch, useApi, useSave } from "../_components/api";
import { compareVersion, versionPattern, type Service, type AppVersion, type Mode, type OS } from "@/lib/versions";
import { type FormEvent, useRef, useState } from "react";

import {
  Button,
  Card,
  Checkbox,
  Icon,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Pagination,
  SelectArrow,
  TextInput,
} from "@/components";

import styles from "./versions.module.css";

type SortColumn = "platform" | "version";
type SortDirection = "asc" | "desc";
type SortState = {
  column: SortColumn;
  direction: SortDirection;
};
const PAGE_SIZE = 6;
const TABLE_COLUMN_COUNT = 8;

export function VersionsClient() {
  const [service, setService] = useState<Service | null>(null);
  const [mode, setMode] = useState<Mode>("release");
  const [platform, setPlatform] = useState<OS>("android");
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [windowStart, setWindowStart] = useState(1);
  const [selectedVersionRow, setSelectedVersionRow] = useState<AppVersion | null>(null);
  const [sorts, setSorts] = useState<SortState[]>([]);
  const { busy, run, error, clear } = useSave();
  const hasSelectedService = !!service;
  const sort = sorts.map((s) => s.column + "," + s.direction).join(";") || "createdAt,desc";
  const scope = service ? "version/list?serviceId=" + service.serviceId + "&mode=" + mode : null;
  const {
    data,
    loading,
    error: listError,
    reload,
  } = useApi<{ versions: AppVersion[]; totalCount: number }>(
    scope ? scope + "&page=" + page + "&sort=" + sort : null,
  );
  const latest = useApi<{ versions: AppVersion[] }>(
    scope && isRegisterOpen ? scope + "&size=1&platform=" + platform + "&sort=version,desc" : null,
  );
  const current = latest.data?.versions[0]?.version;
  const visibleRows = data?.versions ?? [];
  const count = data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const emptyRows = count ? PAGE_SIZE - visibleRows.length : 0;
  const rowStart = count ? (page - 1) * PAGE_SIZE + 1 : 0;
  const rowEnd = Math.min(page * PAGE_SIZE, count);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!service) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    void run(async () => {
      const version = String(fields.get("version")).trim();
      if (!versionPattern.test(version)) throw new Error("버전을 1.2.3 형식으로 입력해주세요.");
      if (current && compareVersion(version, current) <= 0)
        throw new Error("현재 최신 버전(" + current + ")보다 높은 버전을 입력해주세요.");
      const installUrl = String(fields.get("installUrl")).trim() || null;
      if (!installUrl && (!file || fields.has("storeDeploy")))
        throw new Error("설치 URL 또는 배포 파일이 필요합니다. 스토어 배포에는 URL이 필요합니다.");
      const base = "version/" + service.serviceId;
      let fileId;
      if (file) {
        const body = new FormData();
        body.set("file", file);
        body.set("platform", platform);
        const result = await api<{ file: { fileId: string } }>(base + "/file", "POST", body);
        fileId = result.file.fileId;
      }
      await api(base + "/add", "POST", {
        mode,
        platform,
        version,
        installUrl,
        fileId,
        forceUpdate: fields.has("forceUpdate"),
        optionalUpdate: fields.has("optionalUpdate"),
        showContent: fields.has("showContent"),
        storeDeploy: fields.has("storeDeploy"),
        updateContent: fields.get("updateContent"),
      });
      form.reset();
      setFile(null);
      setIsRegisterOpen(false);
      resetPage();
      setSorts([]);
      reload();
    }, "앱 버전이 등록되었습니다.");
  }
  function remove(v: AppVersion) {
    if (!window.confirm(v.platform + " " + v.mode + " " + v.version + " 버전을 삭제할까요?")) return;
    void run(async () => {
      await api("version/delete", "DELETE", { serviceId: v.serviceId, versionId: v.versionId });
      setSelectedVersionRow(null);
      resetPage();
      reload();
      latest.reload();
    }, "버전이 삭제되었습니다.");
  }
  const resetPage = () => {
    setPage(1);
    setWindowStart(1);
  };

  const handleSort = (column: SortColumn) => {
    setSorts((current) => {
      const existingSort = current.find((sort) => sort.column === column);

      if (!existingSort) {
        return [...current, { column, direction: "asc" }];
      }

      return current.map((sort) =>
        sort.column === column ? { ...sort, direction: sort.direction === "asc" ? "desc" : "asc" } : sort,
      );
    });
    resetPage();
  };

  const handleWindowChange = (nextWindowStart: number) => {
    setWindowStart(nextWindowStart);
    setPage(nextWindowStart);
  };

  return (
    <section className={styles.bodyStack} aria-label="버전 관리 작업">
      <Card className={styles.summaryCard} aria-label="앱 버전 작업">
        <div>
          <h2>앱 버전</h2>
          <p>앱 업데이트 버전과 배포 파일을 관리합니다.</p>
        </div>
        <div className={styles.summaryActions}>
          {service && (
            <select
              aria-label="배포 환경"
              className="input"
              style={{ width: "auto" }}
              disabled={busy || isRegisterOpen}
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as Mode);
                resetPage();
                clear();
              }}
            >
              <option value="release">Release</option>
              <option value="debug">Debug</option>
            </select>
          )}
          <Button
            disabled={!service || busy}
            aria-expanded={isRegisterOpen}
            onClick={() => {
              clear();
              setIsRegisterOpen(true);
            }}
          >
            등록하기
          </Button>
        </div>
      </Card>

      <section className={styles.layout} aria-label="버전 관리 본문">
        <Card className={styles.serviceCard} aria-label="서비스 조회">
          <div className={styles.serviceBody}>
            <ServiceSearch
              onSelect={(s) => {
                setService(s);
                setIsRegisterOpen(false);
                setFile(null);
                setPlatform(s?.androidBundleId ? "android" : "ios");
                resetPage();
                reload();
              }}
            />
          </div>
        </Card>

        <section
          aria-hidden={!isRegisterOpen}
          inert={!isRegisterOpen}
          className={[styles.registerDisclosure, isRegisterOpen ? styles.registerDisclosureOpen : ""].join(" ")}
        >
          <div className={styles.registerDisclosureInner}>
            <Card className={styles.formCard}>
              <div className={styles.formHeader}>
                <h2>
                  앱 버전 등록 · {service?.name} · {mode === "release" ? "Release" : "Debug"}
                </h2>
                <button
                  aria-label="앱 버전 등록 닫기"
                  className={styles.formCloseButton}
                  disabled={busy}
                  onClick={() => {
                    setFile(null);
                    setIsRegisterOpen(false);
                  }}
                  type="button"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>

              {service && isRegisterOpen ? (
                <form onSubmit={save} className={styles.formStack}>
                  <div className={styles.formMatrix}>
                    <label className={["form-group", styles.platformField].join(" ")}>
                      <span className="form-label">플랫폼</span>
                      <span className="select-wrap">
                        <select
                          className="input select-input"
                          value={platform}
                          disabled={busy}
                          onChange={(e) => {
                            setPlatform(e.target.value as OS);
                            setFile(null);
                            if (fileRef.current) fileRef.current.value = "";
                            clear();
                          }}
                        >
                          {service.androidBundleId && <option value="android">Android</option>}
                          {service.iosBundleId && <option value="ios">iOS</option>}
                        </select>
                        <SelectArrow />
                      </span>
                    </label>

                    <label className={["form-group", styles.versionField].join(" ")}>
                      <span className="form-label">
                        버전<span className={styles.required}>*</span>
                      </span>
                      <TextInput required name="version" placeholder={current ? "최신 " + current : "예: 1.4.3"} />
                    </label>

                    <label className={["form-group", styles.urlField].join(" ")}>
                      <span className="form-label">URL</span>
                      <TextInput name="installUrl" placeholder="https://..." type="url" />
                    </label>

                    <div className={styles.optionStack}>
                      <h3 className={styles.optionTitle}>업데이트 옵션</h3>
                      <div className={styles.optionPanel}>
                        <div className={styles.optionBox}>
                          <Checkbox name="forceUpdate">강제 업데이트</Checkbox>
                        </div>
                        <div className={styles.optionBox}>
                          <Checkbox name="optionalUpdate" defaultChecked>
                            선택 업데이트
                          </Checkbox>
                        </div>
                        <div className={styles.optionBox}>
                          <Checkbox name="showContent" defaultChecked>
                            내용 표시
                          </Checkbox>
                        </div>
                        <div className={styles.optionBox}>
                          <Checkbox name="storeDeploy">스토어 배포</Checkbox>
                        </div>
                      </div>
                    </div>

                    <label className={["form-group", styles.updateField].join(" ")}>
                      <span className="form-label">업데이트 내용</span>
                      <textarea
                        name="updateContent"
                        maxLength={8000}
                        className={["input", styles.updateTextarea].join(" ")}
                        placeholder="앱 업데이트 안내에 표시할 내용을 입력하세요."
                        rows={7}
                      />
                    </label>

                    <div className={["form-group", styles.fileField].join(" ")}>
                      <span className="form-label">파일 업로드</span>
                      <div className={styles.fileDropBox}>
                        <input
                          hidden
                          type="file"
                          aria-label="배포 파일"
                          ref={fileRef}
                          accept={platform === "android" ? ".apk" : ".ipa"}
                          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                        />
                        <span className={styles.fileDropText} title={file?.name}>
                          {file?.name ?? "배포 파일 선택"}
                        </span>
                        <Button
                          size="md"
                          variant="secondary"
                          onClick={() => {
                            if (file && fileRef.current) {
                              setFile(null);
                              fileRef.current.value = "";
                            } else fileRef.current?.click();
                          }}
                        >
                          {file ? "선택 해제" : "파일 선택"}
                        </Button>
                      </div>
                      <Button block type="submit" disabled={busy || latest.loading} className={styles.saveButton}>
                        {busy ? "저장 중…" : "저장하기"}
                      </Button>
                    </div>
                  </div>
                  {error && <p role="alert">{error}</p>}
                </form>
              ) : (
                <p className={styles.formPlaceholder}>위에서 서비스를 조회해주세요.</p>
              )}
            </Card>
          </div>
        </section>

        <Card className={[styles.listCard, hasSelectedService ? "" : styles.listCardEmpty].join(" ")}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitleRow}>
              <h2>앱 버전 목록</h2>
            </div>
            {hasSelectedService ? <span className={styles.sectionCount}>총 {count}건</span> : null}
          </div>

          {hasSelectedService ? (
            <>
              <div className="table-wrap">
                <table className="table-fixed">
                  <colgroup>
                    <col className="table-col-platform" />
                    <col className="table-col-rate" />
                    <col className="table-col-status" />
                    <col className="table-col-status" />
                    <col className="table-col-status" />
                    <col className="table-col-status" />
                    <col className="table-col-rate" />
                    <col className="table-col-service" />
                  </colgroup>
                  <thead>
                    <tr>
                      <SortHeader column="platform" label="플랫폼" onClick={handleSort} sorts={sorts} />
                      <SortHeader column="version" label="버전" onClick={handleSort} sorts={sorts} />
                      <th>강제</th>
                      <th>선택</th>
                      <th>표시</th>
                      <th>스토어</th>
                      <th>등록일</th>
                      <th>더보기</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!count && (
                      <tr>
                        <td colSpan={8}>{listError ?? (loading ? "조회 중…" : "등록된 버전이 없습니다.")}</td>
                      </tr>
                    )}
                    {visibleRows.map((row) => (
                      <tr key={row.versionId}>
                        <td>
                          <Icon
                            className={styles.platformIcon}
                            name={row.platform === "android" ? "symbolAndroid" : "symbolIOS"}
                            size={24}
                            title={row.platform}
                          />
                        </td>
                        <td>
                          <strong className={styles.versionText}>{row.version}</strong>
                        </td>
                        <td>
                          <UsageMark active={row.forceUpdate} />
                        </td>
                        <td>
                          <UsageMark active={row.optionalUpdate} />
                        </td>
                        <td>
                          <UsageMark active={row.showContent} />
                        </td>
                        <td>
                          <UsageMark active={row.storeDeploy} />
                        </td>
                        <td>{dateLabel(row.createdAt)}</td>
                        <td>
                          <Button
                            aria-label={`${row.platform} ${row.version} 상세 더보기`}
                            onClick={() => setSelectedVersionRow(row)}
                            size="sm"
                            variant="secondary"
                          >
                            더보기
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {Array.from({ length: emptyRows }, (_, rowIndex) => (
                      <tr
                        aria-hidden="true"
                        className={styles.tableEmptyRow}
                        key={`empty-version-row-${rowIndex}`}
                      >
                        {Array.from({ length: TABLE_COLUMN_COUNT }, (_, cellIndex) => (
                          <td key={`empty-version-cell-${rowIndex}-${cellIndex}`}>&nbsp;</td>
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

      <Modal isOpen={selectedVersionRow !== null} onClose={() => setSelectedVersionRow(null)}>
        <ModalHeader onClose={() => setSelectedVersionRow(null)}>버전 상세</ModalHeader>
        <ModalBody>
          {selectedVersionRow ? (
            <dl className={styles.detailList}>
              <div className={[styles.detailItem, styles.detailItemPrimary].join(" ")}>
                <dt>업데이트 내용</dt>
                <dd className={styles.detailContent}>{selectedVersionRow.updateContent}</dd>
              </div>
              <div className={styles.detailMetaGrid}>
                <div className={styles.detailItem}>
                  <dt>URL</dt>
                  <dd className={styles.detailValue}>{selectedVersionRow.installUrl || "-"}</dd>
                </div>
                <div className={styles.detailItem}>
                  <dt>파일 명</dt>
                  <dd className={styles.detailValue}>{selectedVersionRow.fileName || "-"}</dd>
                </div>
              </div>
            </dl>
          ) : null}
        </ModalBody>
        <ModalFooter>
          {selectedVersionRow && (
            <Button
              variant="danger"
              style={{ marginRight: "auto" }}
              disabled={busy}
              onClick={() => remove(selectedVersionRow)}
            >
              삭제
            </Button>
          )}
          <Button onClick={() => setSelectedVersionRow(null)} variant="secondary">
            닫기
          </Button>
        </ModalFooter>
      </Modal>
    </section>
  );
}

function SortHeader({
  column,
  label,
  onClick,
  sorts,
}: {
  column: SortColumn;
  label: string;
  onClick: (column: SortColumn) => void;
  sorts: SortState[];
}) {
  const activeSort = sorts.find((sort) => sort.column === column);

  return (
    <th>
      <button className={styles.sortButton} onClick={() => onClick(column)} type="button">
        <span>{label}</span>
        {activeSort ? (
          <Icon
            className={styles.sortIconActive}
            name={activeSort.direction === "asc" ? "arrowUp" : "arrowDown"}
            size={12}
          />
        ) : (
          <span className={styles.sortIdleMark} aria-hidden="true">
            -
          </span>
        )}
      </button>
    </th>
  );
}

function UsageMark({ active }: { active: boolean }) {
  return (
    <span className={[styles.usageMark, active ? styles.usageMarkActive : ""].filter(Boolean).join(" ")}>
      {active ? "O" : "X"}
    </span>
  );
}
