'use client';

/**
 * パイロット無料展開条件：補助金・支援制度の案内を全ページで表示する枠。
 * NEXT_PUBLIC_SUBSIDY_INFO_URL を設定するとその URL へリンク。未設定はテキストのみ。
 */
export default function SubsidyBanner() {
  const href = process.env.NEXT_PUBLIC_SUBSIDY_INFO_URL?.trim();

  const inner = (
    <span style={{ lineHeight: 1.55 }}>
      <strong style={{ color: '#2c5a7c' }}>IT 導入補助金・支援制度</strong>
      のご案内（パイロット条件として表示）
      {href ? (
        <>
          {' '}
          →{' '}
          <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: '#1a6cb3', fontWeight: 700 }}>
            詳細を見る
          </a>
        </>
      ) : (
        <span style={{ color: '#5a6b7a', fontSize: 11 }}>（リンクは .env.local の NEXT_PUBLIC_SUBSIDY_INFO_URL に設定）</span>
      )}
    </span>
  );

  return (
    <aside
      role="complementary"
      style={{
        padding: '10px 12px',
        background: 'linear-gradient(180deg, #e8f4fc 0%, #dceef8 100%)',
        borderTop: '1px solid #b8d4ea',
        fontSize: 11,
        color: '#2c4a5e',
        textAlign: 'center',
      }}
    >
      {inner}
    </aside>
  );
}
