import { getCollection } from 'astro:content';

const meta: Record<string, { summary: string; order: number }> = {
  architecture: { summary: 'How the static site, the browser engines and the Rust function fit together.', order: 1 },
  'chatbot-api': { summary: 'The POST /api/chat endpoint: request, response and behavior.', order: 2 },
  'incident-patterns': { summary: 'The incident patterns the engine detects, by platform.', order: 3 },
  'simulator-labs': { summary: 'The break-it labs, what each one teaches and how it is checked.', order: 4 },
  'oci-zero-trust': { summary: 'Zero Trust reference architecture for OKE microservices on OCI.', order: 5 },
  'oci-vault-oke-realtime': { summary: 'Runtime secrets from OCI Vault to OKE pods, with live rotation.', order: 6 },
  deployment: { summary: 'Deploying the static site and the Rust function on Vercel.', order: 7 },
  'regression-testing': { summary: 'How the site is tested before each release.', order: 8 },
  roadmap: { summary: 'What is live in the beta now, what is next and what comes later.', order: 9 },
};

export function titleOf(body: string | undefined, fallback: string) {
  const m = body?.match(/^#\s+(.+)$/m);
  return (m ? m[1] : fallback).replace(/\s*\(Prasath\)\s*$/, '').trim();
}

// Hidden from the site for now. The Markdown stays in the repository.
const hidden = new Set(['simulator-labs', 'oci-zero-trust', 'oci-vault-oke-realtime']);

export async function getDocs() {
  const entries = await getCollection('docs');
  return entries
    .filter((e) => !hidden.has(e.id))
    .map((e) => ({
      id: e.id,
      entry: e,
      title: titleOf(e.body, e.id),
      summary: meta[e.id]?.summary ?? '',
      order: meta[e.id]?.order ?? 99,
    }))
    .sort((a, b) => a.order - b.order);
}
