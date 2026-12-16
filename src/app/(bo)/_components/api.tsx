"use client";
import { useEffect, useState, useRef } from "react";
import { SearchInputDemo, useToast } from "@/components";
import type { Service } from "@/lib/versions";

export async function api<T>(path: string, method = "GET", data?: object, signal?: AbortSignal): Promise<T> {
  const form = data instanceof FormData;
  const response = await fetch("/api/v1/" + path, {
    method,
    signal,
    cache: "no-store",
    headers: data && !form ? { "Content-Type": "application/json" } : undefined,
    body: form ? data : JSON.stringify(data),
  });
  if (response.status === 401) window.location.replace("/login");
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.message ?? "요청을 처리하지 못했습니다.");
  return result;
}
export function useApi<T>(path: string | null) {
  const [revision, refresh] = useState(0);
  const key = revision + ":" + path;
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    api<T>(path, "GET", undefined, ctrl.signal)
      .then((data) => setResult({ key, data }))
      .catch((error) => {
        if (!ctrl.signal.aborted) setResult({ key, error: error.message });
      });
    return () => ctrl.abort();
  }, [key, path]);
  return {
    data: result?.key === key ? result.data : undefined,
    error: result?.key === key ? result.error : undefined,
    loading: Boolean(path && result?.key !== key),
    reload: () => refresh((v) => v + 1),
  };
}
export function useSave() {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(work: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
      showToast("success", "완료", message);
    } catch (e) {
      const text = e instanceof Error ? e.message : "요청 실패";
      setError(text);
      showToast("warning", "요청 실패", text);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, clear: () => setError("") };
}
type ServiceList = { services: Service[]; totalCount: number };
export function ServiceSearch({ onSelect }: { onSelect: (s: Service | null) => void }) {
  const { showToast } = useToast();
  const searchId = useRef(0);
  function change(value: string) {
    searchId.current++;
    setKeyword(value);
    onSelect(null);
  }
  const [keyword, setKeyword] = useState("");
  const { data, error } = useApi<ServiceList>("service/list?size=20&keyword=" + encodeURIComponent(keyword));
  async function search(value: string) {
    const id = ++searchId.current;
    try {
      const list = await api<ServiceList>("service/list?size=100&keyword=" + encodeURIComponent(value));
      if (id !== searchId.current) return;
      const service =
        list.services.find((s) => s.name.toLowerCase() === value.toLowerCase()) ??
        (list.totalCount === 1 ? list.services[0] : null);
      onSelect(service);
      if (!service)
        showToast(
          "warning",
          "서비스 조회",
          list.totalCount ? "서비스명을 선택해주세요." : "조회된 서비스가 없습니다.",
        );
    } catch (e) {
      showToast("warning", "조회 실패", (e as Error).message);
    }
  }
  return (
    <>
      <SearchInputDemo
        inputLabel="서비스 조회"
        onInputValue={change}
        onClear={() => change("")}
        onSearch={search}
        placeholder="서비스명을 입력"
        searchLabel="조회"
        suggestions={data?.services.map((s) => s.name)}
      />
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export function dateLabel(value: string) {
  return new Date(value)
    .toLocaleDateString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" })
    .replace(/\.$/, "");
}
