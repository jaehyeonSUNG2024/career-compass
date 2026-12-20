"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/", title: "한눈에 보기", hint: "어느 산업이 유리한가" },
  { href: "/evidence", title: "숫자의 근거", hint: "점수와 분기별 추이" },
  { href: "/structure", title: "구조도", hint: "데이터가 오는 길" },
];

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="sidebar">
      <p className="brand">커리어 나침반</p>
      <nav aria-label="페이지">
        {PAGES.map((page) => (
          <Link key={page.href} href={page.href} aria-current={pathname === page.href ? "page" : undefined}>
            {page.title}
            <span className="sub">{page.hint}</span>
          </Link>
        ))}
      </nav>
    </aside>
  );
}
