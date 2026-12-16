import { ToastProvider } from "@/components";
import { BoShell } from "../_components/bo-shell";
import base from "../versions/versions.module.css";
import { NoticesClient } from "./notices-client";

export const metadata = { title: "Bobusang 공지사항 관리" };

export default function NoticesPage() {
  return (
    <ToastProvider>
      <BoShell active="notices">
        <header className={base.header}>
          <h1>공지사항 관리</h1>
        </header>
        <NoticesClient />
      </BoShell>
    </ToastProvider>
  );
}
