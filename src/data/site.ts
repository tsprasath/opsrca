// Single source of truth for facts that appear on several pages.
export const site = {
  name: 'OpsRCA',
  url: 'https://opsrca.vercel.app',
  tagline: 'Paste the alert. Get the root cause.',
  description:
    'OpsRCA is an incident root-cause agent for DevOps and SRE teams. Paste an alert or log and get ranked causes, exact diagnostic commands and a blameless postmortem. Analysis runs in your browser.',
  email: 'opsrca-prasath@muse.ai',
  github: 'https://github.com/tsprasath/opsrca',
  author: 'Prasath Sivasubramaniyan',
  authorRole: 'Technical Lead, DevOps',
  stats: { patterns: 37, labs: 26, platforms: 9, chatRules: 35 },
};

export const nav = [
  { href: '/product/', label: 'Product' },
  { href: '/demo/', label: 'Live demo' },
  { href: '/simulator/', label: 'Simulator' },
  { href: '/docs/', label: 'Docs' },
  { href: '/security/', label: 'Security' },
  { href: '/pricing/', label: 'Pricing' },
];

export const footerCols = [
  {
    title: 'Product',
    links: [
      { href: '/product/', label: 'Overview' },
      { href: '/demo/', label: 'Live demo' },
      { href: '/simulator/', label: 'Simulator' },
      { href: '/pricing/', label: 'Pricing' },
      { href: '/roadmap/', label: 'Roadmap' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { href: '/docs/', label: 'Documentation' },
      { href: '/docs/architecture/', label: 'Architecture' },
      { href: '/docs/chatbot-api/', label: 'Chatbot API' },
      { href: site.github, label: 'GitHub' },
    ],
  },
  {
    title: 'Company',
    links: [
      { href: '/about/', label: 'About' },
      { href: '/contact/', label: 'Contact' },
      { href: '/security/', label: 'Security' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: '/privacy/', label: 'Privacy' },
      { href: '/terms/', label: 'Terms' },
      { href: '/.well-known/security.txt', label: 'security.txt' },
    ],
  },
];
