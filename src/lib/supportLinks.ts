export interface SupportLink {
  id: 'ko-fi' | 'github-sponsors' | 'liberapay';
  title: string;
  description: string;
  /** Null until the account exists. The row stays inactive. */
  url: string | null;
}

export const SUPPORT_LINKS: readonly SupportLink[] = [
  {
    id: 'ko-fi',
    title: 'Ko-fi',
    description: 'One-time tip, no account needed',
    url: 'https://ko-fi.com/ivfrost',
  },
  {
    id: 'github-sponsors',
    title: 'GitHub Sponsors',
    description: 'One-time or monthly',
    url: null,
  },
  {
    id: 'liberapay',
    title: 'Liberapay',
    description: 'Recurring support',
    url: null,
  },
];
