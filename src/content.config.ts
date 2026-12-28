import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';

// The Markdown files in /docs are the single source for both GitHub and the website.
const docs = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './docs' }),
});

export const collections = { docs };
