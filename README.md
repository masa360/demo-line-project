# Trimming Salon GIA（ジア）— 顧客向け LIFF 予約

`projects/gia` は salon-24 系の予約システムをベースにしたペットサロン向け予約 LIFF です。
**今後ペットサロンの新規プロジェクトを作るときの見本はこの gia を参照すること。**

- 店舗名：Trimming Salon GIA（ジア）／吹田市五月が丘南
- 業種：ペットサロン（トリミング）／定休日：木曜・日曜
- 詳細は [MEMO.md](MEMO.md) を参照。

店舗ごとに **GAS・スプレッドシートは完全分離**して運用します（2系統分離。`reserve-liff/GIT_MAP.md` 参照）。

## ペットサロン仕様のポイント

- 店舗情報は `data/dummyData.ts`（店名・住所・TEL・営業時間・定休日・スタッフ）
- メニューはチラシ PRICE LIST どおり（`data/salonMenu.ts`）。犬種を **小型犬／中型犬／大型犬** のタブで分類
- スタッフは「指名なし」1名のみ（複数運用時はスプレッドシートで追加）
- カラーはナチュラル茶系
- 補助金バナーは削除済み

## 美容室版との差分

- メニュー・店舗ダミーは **犬／猫・その他／オプション** 向け（`data/salonMenu.ts` / `data/dummyData.ts`）。
- **カラー追加ステップなし**（`needsOptionalAddons` は常に false）。
- **補助金バナー**（`components/SubsidyBanner.tsx`）を **全ページ**で表示（`app/layout.tsx`）。リンクは `NEXT_PUBLIC_SUBSIDY_INFO_URL`。
- 地図は `NEXT_PUBLIC_MAP_EMBED_SRC` が無いときプレースホルダ表示。

## 環境変数

`.env.example` を参照。

## ローカル起動

```bash
cd projects/gia
npm install
npm run dev
```

`http://localhost:3012`

## Vercel（LINE-reserve）

- Root Directory: `projects/gia`

## GAS（2系統）

- ユーザー用：`gas/Code.gs`（配信あり）＋ 時間トリガー
- 店舗用：`gas/Code.store.gs`（配信なし）＋ トリガーなし
- 共有するのは CALENDAR_ID のみ。詳細は [MEMO.md](MEMO.md)。
