# Deployment

Vercel project: `opsrca` (https://opsrca.vercel.app)

```mermaid
flowchart LR
  DEV["Local change"] --> GIT["git push origin main"]
  DEV --> CLI["vercel deploy --prod --yes"]
  GIT -. "when Git is connected" .-> BUILD
  CLI --> BUILD["vercel build<br/>static files + Rust function"]
  BUILD --> PROD["https://opsrca.vercel.app"]
  PROD --> CHECK["Verify: GET /, POST /api/chat,<br/>run regression tests"]
```

- CLI: `vercel deploy --prod --yes --project opsrca`
- Rust function: `Cargo.toml` `[[bin]] chat` points to `api/chat.rs`, using `vercel_runtime` 2 and `http-body-util`.
- The static site and the function deploy together.
- Verify: curl the site, POST a sample to `/api/chat`, run the regression tests.
- Auto-deploy on push needs a GitHub Login Connection on the Vercel account, then `vercel git connect`.
