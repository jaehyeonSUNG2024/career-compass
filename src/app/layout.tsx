import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Sidebar } from "../components/Sidebar.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "커리어 나침반", template: "%s | 커리어 나침반" },
  description: "공개 산업 통계로 어느 산업이 유리한지 비교하는 대시보드",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body className="shell">
        <Sidebar />
        <main>
          {children}
          <footer>커리어 판단을 돕는 참고 화면이며 투자 권유가 아닙니다.</footer>
        </main>
      </body>
    </html>
  );
}
