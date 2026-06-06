# Trimming Salon GIA（ジア）プロジェクトメモ

作成日：2026-06-04
ベース：salon-24 系の予約システムをベースに構築（ペットサロン仕様）
※ 今後ペットサロンの新規プロジェクトは、このフォルダを見本にする（old/pet-salon は旧版のため参照しない）

## 概要

- 店舗名：Trimming Salon GIA（ジア）
- 業種：ペットサロン（トリミング）
- タイプ：**salon型**（Next.js + GAS、カレンダー連携あり）
- OPEN：2026.6.1〜（NEW OPEN）
- 住所：〒565-0832 大阪府吹田市五月が丘南28-24
- TEL：070-3669-7725
- Instagram：@GIA.DOGSALON
- 営業時間：10:00〜18:00（※チラシに営業時間の明記なし。仮置き。要確認）
- **定休日：木曜・日曜**
- カラーテーマ：ナチュラル（茶系 `--accent:#b5714a` / `--bg:#fffaf7`）
- スタッフ：指名なし1名のみ（個人名はチラシに記載なし。複数運用時はスプレッドシートで追加）

## 料金（チラシ PRICE LIST 準拠）

- `data/salonMenu.ts` にチラシの全犬種・単品・オプションを転記済み
- Cut料金が記載のある犬種は Shampoo / Cut 両コースを登録、無い犬種は Shampoo のみ
- 単品：爪切り・足裏バリカン・耳掃除・目周りカット ¥880／足先（プードル足）バリカン ¥1,320
- オプション：トリートメント／歯磨き／炭酸泉／各種エステ ¥1,100〜¥3,300
- 大型犬は基本料金＋¥330
- Mix犬は施術後に料金確定／全て税込

## 2系統分離（salon型の設計・GIT_MAP.md 参照）

```
ユーザー用： スプレッドシートA + GAS-A(Code.gs・配信あり) + ユーザー用LIFF ─┐
                                                                          ├─→ 共有カレンダー（ここだけ同じ）
店舗用：    スプレッドシートB + GAS-B(Code.store.gs・配信なし) + store-booking ─┘
```

- ユーザー用LIFF … このプロジェクト本体（お客さんがLINEから予約）
- 店舗用 store-booking … 店頭・電話で代理入力（見本: `reserve-liff/store-booking/`）
- **共有するのは CALENDAR_ID だけ**
- ステップ配信はユーザー側だけ。店舗用GASには配信コードが存在しない。

## セットアップ手順

### 1. Googleカレンダー準備
- GIA用の共有Googleカレンダーを作成し、カレンダーIDを控える（ユーザー用・店舗用で共有）

### 2. スプレッドシート準備（2つ作る）
- ユーザー用スプレッドシート(A)を新規作成
- 店舗用スプレッドシート(B)を新規作成
- 各シートの「スタッフ設定」にスタッフ情報、カレンダーIDを入力

### 3. GASデプロイ（2つ立てる）
- **ユーザー用GAS**：`gas/Code.gs` を貼り付け
  - スクリプトプロパティ：CALENDAR_ID / SPREADSHEET_ID(A) / LINE_CHANNEL_ACCESS_TOKEN
  - 時間トリガーを設定（ステップ配信）
- **店舗用GAS**：`gas/Code.store.gs` を貼り付け＋StoreBookingPage.html
  - スクリプトプロパティ：CALENDAR_ID（同じ） / SPREADSHEET_ID(B)
  - **トリガーは設定しない**

### 4. LIFF登録
- ユーザー用LIFFアプリを LINE Developers で登録、LIFF IDを控える
- エンドポイントURLに Vercel デプロイ先を設定

### 5. 設定値を入力
- `.env.local` に GAS_WEBAPP_URL と NEXT_PUBLIC_LIFF_ID を入力

### 6. 動作確認
- GAS health チェック（action=health でPOST）
- LIFFから予約テスト送信 → カレンダー反映確認

## Git相関（デプロイ後に追記）

- リポジトリ：masa360/gia（予定）
- Vercel URL：（デプロイ後に記入）
- 店舗用 store-booking：masa360/liff-tenpo 見本を GIA 用に複製予定
