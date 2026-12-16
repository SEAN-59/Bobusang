"use client";

import type { Service } from "@/lib/versions";
import { api, dateLabel, useApi, useSave } from "../_components/api";
import { type FormEvent, useState } from "react";

import {
  Button,
  Card,
  Icon,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Pagination,
  SearchInputDemo,
  TextInput,
  Tooltip,
  useToast,
} from "@/components";

import styles from "../versions/versions.module.css";
import localStyles from "./services.module.css";

const PAGE_SIZE = 6;
const TABLE_COLUMN_COUNT = 6;
function ServiceFields({ service }: { service?: Service }) {
  return (
    <div className={service ? localStyles.detailEditForm : localStyles.serviceFormMatrix}>
      <label className="form-group">
        <span className="form-label">
          서비스명<span className={styles.required}>*</span>
        </span>
        <TextInput
          required
          name="name"
          placeholder="예: Bobusang Admin"
          maxLength={120}
          defaultValue={service?.name}
        />
      </label>
      <label className="form-group">
        <span className="form-label">관리 URL</span>
        <TextInput
          type="url"
          name="managementUrl"
          placeholder="https://..."
          defaultValue={service?.managementUrl ?? ""}
        />
      </label>
      <label className="form-group">
        <span className="form-label">Android 번들 ID</span>
        <TextInput
          name="androidBundleId"
          placeholder="com.example.android"
          defaultValue={service?.androidBundleId ?? ""}
        />
      </label>
      <label className="form-group">
        <span className="form-label">iOS 번들 ID</span>
        <TextInput name="iosBundleId" placeholder="com.example.ios" defaultValue={service?.iosBundleId ?? ""} />
      </label>
      <label className={"form-group " + localStyles.memoField}>
        <span className="form-label">{service ? "설명" : "메모"}</span>
        <textarea
          name="memo"
          maxLength={4000}
          rows={4}
          className={"input " + localStyles.detailEditTextarea}
          defaultValue={service?.memo}
        />
      </label>
    </div>
  );
}

export function ServicesClient() {
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [windowStart, setWindowStart] = useState(1);
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<Service | null>(null);
  const [isDetailEditing, setIsDetailEditing] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [input, setInput] = useState("");
  const [searchKey, setSearchKey] = useState(0);
  const { busy, run, error, clear } = useSave();
  const {
    data,
    error: listError,
    reload,
    loading,
  } = useApi<{ services: Service[]; totalCount: number }>(
    "service/list?page=" + page + "&keyword=" + encodeURIComponent(searchKeyword),
  );
  const suggestions = useApi<{ services: Service[] }>(
    input ? "service/list?keyword=" + encodeURIComponent(input) : null,
  );
  const visibleRows = data?.services ?? [];
  const count = data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const emptyRows = Math.max(0, PAGE_SIZE - visibleRows.length);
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

  function openServiceDetail(row: Service) {
    clear();
    setSelectedRow(row);
    setIsDetailEditing(false);
  }
  function closeServiceDetail() {
    setSelectedRow(null);
    setIsDetailEditing(false);
    clear();
  }
  function save(event: FormEvent<HTMLFormElement>, edit?: Service) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    void run(
      async () => {
        const androidBundleId = String(values.androidBundleId).trim() || null;
        const iosBundleId = String(values.iosBundleId).trim() || null;
        if (!androidBundleId && !iosBundleId) throw new Error("번들 ID를 하나 이상 입력해주세요.");
        const { service } = await api<{ service: Service }>(
          edit ? "service/" + edit.serviceId + "/edit" : "service/add",
          edit ? "PATCH" : "POST",
          { ...values, androidBundleId, iosBundleId, managementUrl: values.managementUrl || null },
        );
        if (edit) openServiceDetail(service);
        else {
          form.reset();
          setIsRegisterOpen(false);
        }
        resetPage();
        setInput("");
        setSearchKey((k) => k + 1);
        setSearchKeyword("");
        reload();
      },
      edit ? "서비스 정보가 수정되었습니다." : "서비스가 등록되었습니다.",
    );
  }
  function toggle(row: Service) {
    void run(async () => {
      await api("service/" + row.serviceId + "/status/edit", "PATCH", { isActive: !row.isActive });
      reload();
    }, "서비스 상태가 변경되었습니다.");
  }
  const copyBundleId = async (bundleId: string) => {
    try {
      await copyText(bundleId);
      showToast("success", "복사 완료", "번들 id가 복사 되었습니다");
    } catch {
      showToast("warning", "복사 실패", "번들 ID를 다시 선택해주세요.");
    }
  };

  const copyApiKey = async (apiKey: string) => {
    try {
      await copyText(apiKey);
      showToast("success", "복사 완료", "API 키가 복사 되었습니다");
    } catch {
      showToast("warning", "복사 실패", "API 키를 다시 선택해주세요.");
    }
  };

  return (
    <section className={styles.bodyStack} aria-label="서비스 등록 작업">
      <Card className={styles.summaryCard} aria-label="서비스 작업">
        <div>
          <h2>서비스</h2>
          <p>앱에서 사용할 서비스와 식별 정보를 관리합니다.</p>
        </div>
        <div className={styles.summaryActions}>
          <Button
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

      <section className={styles.layout} aria-label="서비스 등록 본문">
        <Card className={styles.serviceCard} aria-label="서비스 조회">
          <div className={styles.serviceBody}>
            <SearchInputDemo
              key={searchKey}
              onInputValue={setInput}
              inputLabel="서비스 조회"
              onClear={() => {
                setSearchKeyword("");
                resetPage();
              }}
              onSearch={(value) => {
                setSearchKeyword(value);
                resetPage();
              }}
              placeholder="서비스명을 입력"
              searchLabel="조회"
              suggestions={(suggestions.data ?? data)?.services.map((s) => s.name)}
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
                <h2>서비스 추가</h2>
                <button
                  aria-label="서비스 추가 닫기"
                  className={styles.formCloseButton}
                  onClick={() => setIsRegisterOpen(false)}
                  type="button"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>

              <form className={styles.formStack} onSubmit={(e) => save(e)}>
                <ServiceFields />
                {error && !selectedRow && <p role="alert">{error}</p>}
                <div className={localStyles.formActionRow}>
                  <Button type="submit" disabled={busy} className={styles.saveButton}>
                    저장하기
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </section>

        <Card className={styles.listCard}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitleRow}>
              <h2>서비스 목록</h2>
            </div>
            <span className={styles.sectionCount}>총 {count}건</span>
          </div>

          <div className="table-wrap">
            <table className="table-fixed">
              <colgroup>
                <col className="table-col-service-lg" />
                <col className="table-col-platform" />
                <col className="table-col-status" />
                <col className="table-col-rate" />
                <col className="table-col-rate" />
                <col className="table-col-status" />
              </colgroup>
              <thead>
                <tr>
                  <th>서비스명</th>
                  <th>번들 ID</th>
                  <th>상태</th>
                  <th>API 키</th>
                  <th>등록일</th>
                  <th>더보기</th>
                </tr>
              </thead>
              <tbody>
                {!count && (
                  <tr>
                    <td colSpan={6}>{listError ?? (loading ? "조회 중…" : "등록된 서비스가 없습니다.")}</td>
                  </tr>
                )}
                {visibleRows.map((row) => {
                  const isActive = row.isActive;

                  return (
                    <tr key={row.serviceId}>
                      <td>
                        <strong className={styles.versionText}>{row.name}</strong>
                      </td>
                      <td className={localStyles.bundleCell}>
                        {(["android", "ios"] as const).map((os) => {
                          const bundle = os === "android" ? row.androidBundleId : row.iosBundleId;
                          const label = os === "android" ? "Android" : "iOS";
                          return bundle ? (
                            <Tooltip key={os} message={bundle}>
                              <button
                                className={localStyles.bundleButton}
                                type="button"
                                aria-label={label + " 번들 ID 복사"}
                                title={label + " 번들 ID 복사"}
                                onClick={() => copyBundleId(bundle)}
                              >
                                <Icon name={os === "android" ? "symbolAndroid" : "symbolIOS"} size={20} />
                              </button>
                            </Tooltip>
                          ) : null;
                        })}
                      </td>
                      <td className={localStyles.statusCell}>
                        <label
                          aria-label={isActive ? "사용 중" : "미사용"}
                          className="toggle"
                          title={isActive ? "사용 중" : "미사용"}
                        >
                          <input checked={isActive} disabled={busy} onChange={() => toggle(row)} type="checkbox" />
                          <span className="toggle-track" />
                        </label>
                      </td>
                      <td className={localStyles.keyCell}>
                        <Tooltip message="API 키 복사">
                          <button
                            className={localStyles.keyButton}
                            onClick={() => copyApiKey(row.apiKey)}
                            title="API 키 복사"
                            type="button"
                          >
                            Key
                          </button>
                        </Tooltip>
                      </td>
                      <td>{dateLabel(row.createdAt)}</td>
                      <td>
                        <Button
                          aria-label={`${row.name} 상세 더보기`}
                          onClick={() => openServiceDetail(row)}
                          size="sm"
                          variant="secondary"
                        >
                          더보기
                        </Button>
                      </td>
                    </tr>
                  );
                })}
                {Array.from({ length: count ? emptyRows : 0 }, (_, rowIndex) => (
                  <tr aria-hidden="true" className={styles.tableEmptyRow} key={`empty-service-row-${rowIndex}`}>
                    {Array.from({ length: TABLE_COLUMN_COUNT }, (_, cellIndex) => (
                      <td key={`empty-service-cell-${rowIndex}-${cellIndex}`}>&nbsp;</td>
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
        </Card>
      </section>

      <Modal isOpen={selectedRow !== null} onClose={closeServiceDetail}>
        <ModalHeader onClose={closeServiceDetail}>{isDetailEditing ? "서비스 수정" : "서비스 상세"}</ModalHeader>
        <ModalBody>
          {selectedRow && !isDetailEditing ? (
            <dl className={styles.detailList}>
              <div className={[styles.detailItem, styles.detailItemPrimary].join(" ")}>
                <dt>설명</dt>
                <dd className={styles.detailContent}>{selectedRow.memo || "-"}</dd>
              </div>
              <div className={styles.detailMetaGrid}>
                <div className={styles.detailItem}>
                  <dt>관리 URL</dt>
                  <dd className={styles.detailValue}>{selectedRow.managementUrl || "-"}</dd>
                </div>
                <div className={styles.detailItem}>
                  <dt>수정일</dt>
                  <dd className={styles.detailValue}>{dateLabel(selectedRow.updatedAt)}</dd>
                </div>
              </div>
            </dl>
          ) : null}
          {selectedRow && isDetailEditing ? (
            <form id="edit-service" onSubmit={(e) => save(e, selectedRow)}>
              <ServiceFields service={selectedRow} />
              {error && <p role="alert">{error}</p>}
            </form>
          ) : null}
        </ModalBody>
        <ModalFooter>
          <div className={localStyles.detailFooter}>
            {isDetailEditing ? (
              <Button onClick={() => setIsDetailEditing(false)} variant="secondary">
                취소
              </Button>
            ) : (
              <Button onClick={() => setIsDetailEditing(true)}>수정</Button>
            )}
            {isDetailEditing ? (
              <Button type="submit" disabled={busy} form="edit-service">
                수정하기
              </Button>
            ) : (
              <Button onClick={closeServiceDetail} variant="secondary">
                닫기
              </Button>
            )}
          </div>
        </ModalFooter>
      </Modal>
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
