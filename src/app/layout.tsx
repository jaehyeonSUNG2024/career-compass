import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "커리어 나침반",
  description: "산업 지표와 나의 데이터를 함께 보며 커리어 방향을 비교하는 대시보드 (가상 데이터 데모)",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
