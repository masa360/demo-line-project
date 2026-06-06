import type { NextConfig } from 'next';

/**
 * 環境変数 NEXT_PUBLIC_BASE_PATH が設定されているときだけ
 * 静的書き出し（GitHub Pages 用）モードになる。
 *
 * - ローカル開発（npm run dev）：環境変数なし → 通常モード。API も画像最適化も動く。
 * - Pages 用ビルド（GitHub Actions）：NEXT_PUBLIC_BASE_PATH=/demo-line-project/gia
 *     → output:'export' で out/ に静的HTMLを書き出す（UIだけのデモ）。
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const isStaticExport = basePath !== '';

const nextConfig: NextConfig = {
  ...(isStaticExport
    ? {
        output: 'export',
        basePath,
        // GitHub Pages はサーバー画像最適化がないため最適化オフ
        images: { unoptimized: true },
      }
    : {
        images: {
          remotePatterns: [
            {
              protocol: 'https',
              hostname: 'images.unsplash.com',
            },
          ],
        },
      }),
};

export default nextConfig;
