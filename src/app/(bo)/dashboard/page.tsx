import type { Metadata } from "next";

import { Overview } from "./_components/overview";

import { BoShell } from "../_components/bo-shell";
import { DashboardReveal } from "./_components/dashboard-reveal";
import styles from "./dashboard.module.css";

export const metadata: Metadata = {
  title: "Bobusang 대시보드",
};

export default function DashboardPage() {
  return (
    <BoShell active="dashboard" overlay={<DashboardReveal />}>
        <header className={styles.header} aria-label="대시보드">
          <h1>대시보드</h1>
        </header>

        <Overview />
    </BoShell>
  );
}
