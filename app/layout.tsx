import type { Metadata, Viewport } from 'next';
import './globals.css';
import Providers from './providers';
import BottomNav from '@/components/BottomNav';

export const metadata: Metadata = {
  title: 'ペットサロン | ご予約（LIFF）',
  description: 'ペットサロン向け LINE 予約（パイロット用テンプレート）',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body style={{ margin: 0, minHeight: '100vh', background: '#ede6db' }}>
        <Providers>
          <div
            style={{
              maxWidth: 440,
              margin: '0 auto',
              minHeight: '100vh',
              background: '#faf7f2',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 12px 30px rgba(0, 0, 0, 0.12)',
            }}
          >
            <main style={{ flex: 1 }}>{children}</main>
            <BottomNav />
          </div>
        </Providers>
      </body>
    </html>
  );
}
