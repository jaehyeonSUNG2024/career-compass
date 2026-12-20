import type { Industry } from "./types.ts";

/** 색은 순위가 아니라 산업에 고정됩니다. globals.css의 --series-* 순서를 따릅니다. */
export const seriesColor = (industries: Industry[], id: string) =>
  `var(--series-${industries.findIndex((i) => i.id === id) + 1})`;
