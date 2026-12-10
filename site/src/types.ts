export type PageKey = 'home' | 'versions' | 'help';

export type Language = 'zh' | 'en';

export type ReleasePreset = {
  name: string;
  title?: string;
  title_en?: string;
  title_cn?: string;
};

export type SiteVersion = string;

export type SiteRelease = {
  tag: string;
  presets?: string[];
};

export type FaqItem = {
  answer: string;
  question: string;
};

export type HomeNotice = {
  paragraphs: string[];
  title: string;
};
