import type { Menu } from '@/types';

/**
 * Trimming Salon GIA（ジア）PRICE LIST
 * ソース: 店舗 PRICE LIST チラシ（2026.6.1 NEW OPEN）
 *
 * カテゴリ: ladies=犬コース, treatment=単品・オプション, other=案内
 * tag: 小型犬 / 中型犬 / 大型犬（ladies のみ。画面でグループ見出しとして使用）
 *
 * ※ チラシ準拠。Shampoo / Cut の両料金が記載されている犬種は両方を登録。
 *   Cut料金が「—」の犬種は Shampoo コースのみ登録。
 *   Mix犬は実際に施術してから料金確定。爪切り・バリカン作業・耳掃除・肛門腺しぼりを含む。
 *   もつれ・抜け毛・オーバーサイズ・毛質により別途料金。全て税込価格。
 */
const SHAMPOO_NOTE =
  'シャンプーコース：爪切り、バリカン作業、耳掃除、肛門腺しぼりを含みます。';
const CUT_NOTE = 'カットコース：爪切り、バリカン作業、耳掃除、肛門腺しぼりを含みます。';
const VARIES_NOTE =
  'もつれ・抜け毛・オーバーサイズ・毛質により別途料金がかかる場合があります。Mix犬は施術後に料金確定。全て税込。';

const S = 'small' as const;
const M = 'medium' as const;
const L = 'large' as const;

export const menus: Menu[] = [
  // === 小型犬 ===
  {
    id: 'gia-d-01s',
    name: 'スムースチワワ・ダックス シャンプーコース',
    category: S,
    duration: 75, price: 4400,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-02s',
    name: 'ロングコートチワワ シャンプーコース',
    category: S,
    duration: 80, price: 4950,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-02c',
    name: 'ロングコートチワワ カットコース',
    category: S,
    duration: 120, price: 6600,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-03s',
    name: 'Mダックス シャンプーコース',
    category: S,
    duration: 80, price: 5500,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-03c',
    name: 'Mダックス カットコース',
    category: S,
    duration: 120, price: 7700,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-04s',
    name: 'ミニピン シャンプーコース',
    category: S,
    duration: 75, price: 4400,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-05s',
    name: 'イタグレ シャンプーコース',
    category: S,
    duration: 75, price: 5500,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-06s',
    name: 'パグ・ボストン シャンプーコース',
    category: S,
    duration: 80, price: 6050,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-07s',
    name: 'フレンチブル シャンプーコース',
    category: S,
    duration: 85, price: 6600,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-08s',
    name: 'ジャック シャンプーコース',
    category: S,
    duration: 80, price: 6050,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-09s',
    name: 'マルチーズ シャンプーコース',
    category: S,
    duration: 90, price: 5500,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-09c',
    name: 'マルチーズ カットコース',
    category: S,
    duration: 120, price: 7700,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-10s',
    name: 'ヨークシャテリア シャンプーコース',
    category: S,
    duration: 90, price: 5500,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-10c',
    name: 'ヨークシャテリア カットコース',
    category: S,
    duration: 120, price: 7700,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-11s',
    name: 'ペキニーズ・狆 シャンプーコース',
    category: S,
    duration: 100, price: 6600,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-11c',
    name: 'ペキニーズ・狆 カットコース',
    category: S,
    duration: 130, price: 8250,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-12s',
    name: 'パピヨン シャンプーコース',
    category: S,
    duration: 90, price: 6050,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-12c',
    name: 'パピヨン カットコース',
    category: S,
    duration: 120, price: 7150,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-13s',
    name: 'ポメラニアン シャンプーコース',
    category: S,
    duration: 100, price: 6600,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-13c',
    name: 'ポメラニアン カットコース',
    category: S,
    duration: 130, price: 8250,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },

  // === 中型犬 ===
  {
    id: 'gia-d-14s',
    name: 'シーズー シャンプーコース',
    category: M,
    duration: 100, price: 7150,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-14c',
    name: 'シーズー カットコース',
    category: M,
    duration: 130, price: 9350,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-15s',
    name: '柴 シャンプーコース',
    category: M,
    duration: 100, price: 7700,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-16s',
    name: 'コーギー シャンプーコース',
    category: M,
    duration: 100, price: 7700,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-17s',
    name: 'シュナウザー シャンプーコース',
    category: M,
    duration: 95, price: 7150,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-17c',
    name: 'シュナウザー カットコース',
    category: M,
    duration: 135, price: 9350,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-18s',
    name: 'ブルドッグ シャンプーコース',
    category: M,
    duration: 95, price: 7150,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-19s',
    name: 'キャバリア シャンプーコース',
    category: M,
    duration: 100, price: 6600,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-19c',
    name: 'キャバリア カットコース',
    category: M,
    duration: 135, price: 8800,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-20s',
    name: 'プードル（〜6kg）シャンプーコース',
    category: M,
    duration: 105, price: 7150,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-20c',
    name: 'プードル（〜6kg）カットコース',
    category: M,
    duration: 150, price: 9900,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-21s',
    name: 'プードル（6〜8kg）シャンプーコース',
    category: M,
    duration: 110, price: 7700,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-21c',
    name: 'プードル（6〜8kg）カットコース',
    category: M,
    duration: 160, price: 10450,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-22s',
    name: 'プードル（9kg〜）シャンプーコース',
    category: M,
    duration: 120, price: 8250,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-22c',
    name: 'プードル（9kg〜）カットコース',
    category: M,
    duration: 170, price: 11000,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-23s',
    name: 'ビション シャンプーコース',
    category: M,
    duration: 110, price: 7700,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-23c',
    name: 'ビション カットコース',
    category: M,
    duration: 160, price: 11000,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-24s',
    name: 'ウエスティ シャンプーコース',
    category: M,
    duration: 105, price: 7700,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-24c',
    name: 'ウエスティ カットコース',
    category: M,
    duration: 145, price: 9350,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-25s',
    name: 'Aコッカー・Eコッカー シャンプーコース',
    category: M,
    duration: 110, price: 8800,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-25c',
    name: 'Aコッカー・Eコッカー カットコース',
    category: M,
    duration: 150, price: 11000,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-26s',
    name: 'スピッツ シャンプーコース',
    category: M,
    duration: 105, price: 8250,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-26c',
    name: 'スピッツ カットコース',
    category: M,
    duration: 150, price: 10450,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },

  // === 大型犬 ===
  {
    id: 'gia-d-27s',
    name: 'シェルティ シャンプーコース',
    category: L,
    duration: 115, price: 9350,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-27c',
    name: 'シェルティ カットコース',
    category: L,
    duration: 155, price: 12100,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-28s',
    name: 'ボーダーコリー シャンプーコース',
    category: L,
    duration: 120, price: 10450,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-28c',
    name: 'ボーダーコリー カットコース',
    category: L,
    duration: 165, price: 13200,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-29s',
    name: 'ラブラドール（〜30kg）シャンプーコース',
    category: L,
    duration: 150, price: 12100,
    description: `${SHAMPOO_NOTE} 大型犬は基本料金＋¥330。${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-30s',
    name: 'ゴールデン（〜30kg）シャンプーコース',
    category: L,
    duration: 150, price: 13200,
    description: `${SHAMPOO_NOTE} 大型犬は基本料金＋¥330。${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-30c',
    name: 'ゴールデン（〜30kg）カットコース',
    category: L,
    duration: 200, price: 19250,
    description: `${CUT_NOTE} 大型犬は基本料金＋¥330。${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-31s',
    name: 'スタンダードプードル シャンプーコース',
    category: L,
    duration: 180, price: 19800,
    description: `${SHAMPOO_NOTE} 大型犬は基本料金＋¥330。${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-31c',
    name: 'スタンダードプードル カットコース',
    category: L,
    duration: 240, price: 24200,
    description: `${CUT_NOTE} 大型犬は基本料金＋¥330。${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-32s',
    name: 'Gドゥードゥル（〜14kg）シャンプーコース',
    category: L,
    duration: 150, price: 13200,
    description: `${SHAMPOO_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-32c',
    name: 'Gドゥードゥル（〜14kg）カットコース',
    category: L,
    duration: 190, price: 19800,
    description: `${CUT_NOTE} ${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-33s',
    name: 'Gドゥードゥル（〜30kg）シャンプーコース',
    category: L,
    duration: 180, price: 19800,
    description: `${SHAMPOO_NOTE} 大型犬は基本料金＋¥330。${VARIES_NOTE}`,
  },
  {
    id: 'gia-d-33c',
    name: 'Gドゥードゥル（〜30kg）カットコース',
    category: L,
    duration: 240, price: 24200,
    description: `${CUT_NOTE} 大型犬は基本料金＋¥330。${VARIES_NOTE}`,
  },

  // === 単品・オプション ===
  {
    id: 'gia-t-basic',
    name: '爪切り・足裏バリカン・耳掃除・目周りカット',
    category: 'treatment',
    duration: 20, price: 880,
    description: '各¥880。施術時に内容をお選びください。',
  },
  {
    id: 'gia-t-paw',
    name: '足先（プードル足）バリカン',
    category: 'treatment',
    duration: 20, price: 1320,
    description: '¥1,320。',
  },
  {
    id: 'gia-t-opt',
    name: 'オプション：トリートメント／歯磨き／炭酸泉／各種エステ・ケア等',
    category: 'treatment',
    duration: 30, price: 1100,
    description: '¥1,100〜¥3,300。その子に合ったオプションをお勧めします。お肌・被毛のことなんでもご相談ください。',
  },

  // === その他 ===
  {
    id: 'gia-o-other',
    name: '上記にない犬種（要相談）',
    category: 'other',
    duration: 60, price: 0,
    description: '上記にない犬種・Mix犬は店舗にご相談ください。Mix犬は施術後に料金確定となります。',
  },
];
