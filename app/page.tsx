import Link from 'next/link';
import { pastReservations, store } from '@/data/dummyData';

const MAP_EMBED_SRC = process.env.NEXT_PUBLIC_MAP_EMBED_SRC?.trim() ?? '';

const upcomingReservation = pastReservations.find((r) => r.status === 'upcoming');

export default function HomePage() {
  return (
    <main style={{ minHeight: '100vh', background: '#faf7f2' }}>
      <header style={{ background: '#fffefb', padding: '36px 16px 20px', borderBottom: '1px solid #f0e9e0' }}>
        <p style={{ margin: 0, marginBottom: 6, color: '#4a7c59', fontSize: 11, fontWeight: 700 }}>
          PET SALON RESERVATION
        </p>
        <h1 style={{ margin: 0, fontSize: 24, color: '#2c1a0e' }}>{store.name}</h1>
      </header>

      <div style={{ padding: 16 }}>
        {upcomingReservation && (
          <div
            style={{
              background: '#fdf5ef',
              border: '1px solid #e8c9a8',
              borderRadius: 14,
              padding: 14,
              marginBottom: 14,
            }}
          >
            <p style={{ margin: 0, fontSize: 12, color: '#b5714a', fontWeight: 700 }}>次回ご予約</p>
            <p style={{ margin: '5px 0 0', fontSize: 14, color: '#2c1a0e', fontWeight: 700 }}>
              {upcomingReservation.date.replace(/-/g, '/')} {upcomingReservation.time}
            </p>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: '#7a6555' }}>
              {upcomingReservation.menuName} / {upcomingReservation.staffName}
            </p>
          </div>
        )}

        <p style={{ marginTop: 0, color: '#7a6555', lineHeight: 1.7, fontSize: 14 }}>
          LINE LIFF からご利用いただくペットサロン予約ページです。
          メニュー・料金の確認から日時の選択まで、予約の手順に沿ってお進みください。
        </p>

        <Link
          href="/reservation"
          style={{
            display: 'block',
            marginTop: 16,
            textAlign: 'center',
            background: '#4a7c59',
            color: '#fff',
            borderRadius: 12,
            padding: '13px 16px',
            fontWeight: 700,
          }}
        >
          メニューを選んで予約する
        </Link>

        <div style={{ marginTop: 16, background: '#fffefb', border: '1px solid #e8ddd2', borderRadius: 14, padding: 14 }}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#2c1a0e' }}>{store.name}</p>
          <p style={{ margin: '8px 0 0', fontSize: 12, color: '#7a6555', lineHeight: 1.65 }}>
            {store.postalCode}
            <br />
            {store.addressLine}
          </p>
          <p style={{ margin: '8px 0 0', fontSize: 12, color: '#7a6555', lineHeight: 1.65, whiteSpace: 'pre-line' }}>
            {store.parkingNote}
          </p>
          <p style={{ margin: '8px 0 0', fontSize: 12, color: '#7a6555' }}>
            TEL. {store.tel}
          </p>
          <div style={{ margin: '10px 0 0', fontSize: 12, color: '#7a6555', lineHeight: 1.65 }}>
            <p style={{ margin: 0, fontWeight: 700, color: '#2c1a0e' }}>営業時間</p>
            {store.hoursLines.map((line) => (
              <p key={line} style={{ margin: '4px 0 0' }}>
                {line}
              </p>
            ))}
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 12, color: '#7a6555' }}>
            <span style={{ fontWeight: 700, color: '#2c1a0e' }}>定休日</span> {store.holiday}
          </p>
        </div>

        <section style={{ marginTop: 18 }}>
          <p style={{ margin: '0 0 10px', fontSize: 12, color: '#7a6555', fontWeight: 700 }}>
            店舗・アクセス
          </p>
          {MAP_EMBED_SRC ? (
            <div
              style={{
                border: '1px solid #e8ddd2',
                borderRadius: 12,
                overflow: 'hidden',
                background: '#fff',
                lineHeight: 0,
              }}
            >
              <iframe
                title="店舗の地図（Google Maps）"
                src={MAP_EMBED_SRC}
                width="600"
                height="450"
                style={{
                  border: 0,
                  width: '100%',
                  height: 260,
                  display: 'block',
                  maxWidth: '100%',
                }}
                allowFullScreen
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: '#7a6555', padding: 12, background: '#fff', borderRadius: 12, border: '1px dashed #e8ddd2' }}>
              Google マップの埋め込みは <code style={{ fontSize: 11 }}>.env.local</code> の{' '}
              <code style={{ fontSize: 11 }}>NEXT_PUBLIC_MAP_EMBED_SRC</code> に embed URL を設定してください。
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
