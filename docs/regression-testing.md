# Regression testing

Run before every deploy:

```bash
npm run build
npm test
```

`tests/smoke.mjs` checks the built site in `dist/`:

- Every page has a title, meta description, canonical URL, `og:image`, exactly one `h1` and `lang`.
- No duplicate element ids, images have alt text, internal links resolve, and no leftover pre-beta wording.
- Required assets exist: `robots.txt`, sitemap, favicon, OG image and `security.txt`.
- Every client script under `public/js` parses. A broken quote once disabled the Analyse button, so this check is mandatory.
- The pattern, lab and chatbot-rule counts claimed on the site match the code.

CI runs the same build and tests, a Rust `cargo check`, and Lighthouse on every push. See `.github/workflows/ci.yml`.
