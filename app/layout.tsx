import type { Metadata } from 'next';
import './globals.css';
import './research.css';
import './editorial.css';
export const metadata: Metadata = {
  icons: { icon: '/favicon.svg' },
  title: 'GameScope · 全球游戏市场与口碑探索',
  description:
    '以世界销量地图、平台演变和评分关联探索 1980—2016 年游戏市场。所有分析源于本地历史数据快照。',
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
