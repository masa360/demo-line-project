import { redirect } from 'next/navigation';

/** メニュー閲覧は予約フロー step1 に統合。旧 URL / ブックマーク用リダイレクト */
export default function MenuPage() {
  redirect('/reservation');
}
