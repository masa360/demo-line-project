import type { Menu } from '@/types';

/** メインメニュー＋任意のカラーを積算した予約サマリー */
export function buildReservationTotals(
  main: Menu | null,
  optionalColor: Menu | null,
): {
  totalPrice: number;
  totalDuration: number;
  menuNameForApi: string;
  lineItems: { label: string; price: number; duration: number }[];
} {
  const lineItems: { label: string; price: number; duration: number }[] = [];
  if (main) lineItems.push({ label: main.name, price: main.price, duration: main.duration });
  if (optionalColor)
    lineItems.push({ label: optionalColor.name, price: optionalColor.price, duration: optionalColor.duration });

  const totalPrice = lineItems.reduce((s, x) => s + x.price, 0);
  const totalDuration = lineItems.reduce((s, x) => s + x.duration, 0);
  const menuNameForApi = lineItems.map((x) => x.label).join(' ＋ ');

  return { totalPrice, totalDuration, menuNameForApi, lineItems };
}

/**
 * ペットサロン版：美容室のような「メイン＋カラー追加」フローは使わないため常に false。
 * メニューは `ladies` / `mens` タブで犬・猫などを分けても、オプション画面へは進まない。
 */
export function needsOptionalAddons(_main: Menu | null): boolean {
  return false;
}
