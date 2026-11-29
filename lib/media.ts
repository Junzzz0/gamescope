import type { Row } from './analytics.ts';

export type GameMedia = {
  name: string;
  platform: string;
  image: string;
  alt: string;
  imageSourceUrl: string;
  detailUrl: string;
  sourceName: string;
  retrievedAt: string;
  sha256: string;
};

export type RegionReference = {
  label: string;
  url: string;
  note: string;
};

export const mediaKey = (name: string, platform: string) =>
  name.normalize('NFKC').trim().toLowerCase() + '::' + platform.toLowerCase();

export function mediaForRow(media: GameMedia[], row: Row) {
  const key = mediaKey(row.name, row.platform);
  return (
    media.find((item) => mediaKey(item.name, item.platform) === key) ?? null
  );
}

export const REGION_REFERENCES: Record<string, RegionReference[]> = {
  na: [
    {
      label: 'ESA · 美国游戏行业历年报告',
      url: 'https://www.theesa.com/resources/essential-facts-about-the-us-video-game-industry/',
      note: '当代行业背景与历年报告归档',
    },
  ],
  eu: [
    {
      label: 'Video Games Europe · 数据与关键事实',
      url: 'https://www.videogameseurope.eu/data-key-facts/',
      note: '欧洲市场背景资料',
    },
    {
      label: 'Video Games Europe · 数据方法',
      url: 'https://www.videogameseurope.eu/data-key-facts/methodology/',
      note: '了解其调查范围与指标定义',
    },
  ],
  jp: [
    {
      label: 'CESA · 调查研究',
      url: 'https://www.cesa.or.jp/information/info1/',
      note: '日本游戏产业调查与报告信息',
    },
  ],
  other: [],
};

export function validMedia(value: unknown): value is GameMedia[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item.name === 'string' &&
        typeof item.platform === 'string' &&
        typeof item.image === 'string' &&
        item.image.startsWith('/media/games/') &&
        item.imageSourceUrl.startsWith('https://') &&
        item.detailUrl.startsWith('https://'),
    )
  );
}
