# OpsRCA — DevOps Incident RCA Agent

Paste the alert. Get the root cause in 30 seconds.

**Live:** https://opsrca.vercel.app · **Public beta** · No sign-up · Logs stay in your browser

OpsRCA is an incident root-cause agent for DevOps/SRE engineers, built by Prasath Sivasubramaniyan, Technical Lead DevOps (12+ years in DevOps).

## What is inside
- **37 incident patterns** — Kubernetes, OpenShift, AWS/Azure/GCP, CI/CD, Terraform, Argo CD/GitOps, database, network, Linux VM
- **Rust chatbot** (`/api/chat`, Vercel Rust Function) — instant automatic replies, no human queue
- **Product demo film** — auto-playing 5-scene walkthrough on the website
- **Postmortem generator** — timeline + blameless Markdown export

## Develop
Requires Node 22.12 or newer.
```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # static site into dist/
npm test           # smoke tests against dist/
```

## Project layout
```text
src/pages/         site pages (Astro): home, product, demo, docs, security, pricing, legal
src/layouts/       Base layout with SEO, JSON-LD, header, footer
src/components/    Header, Footer, PageHero, Cta, Icon
src/styles/        design tokens and components (global.css), app styles for demo and simulator
src/fragments/     interactive demo, film, chat markup and SVG diagrams
src/data/          site facts and navigation, docs index
public/js/         browser engines: analyzer, film, chat, usage events (simulator.js is kept for later)
public/            favicon, og.png, robots.txt, .well-known/security.txt
api/chat.rs        Rust chatbot function
docs/              Markdown docs, also rendered at /docs
tests/smoke.mjs    release smoke test
```

## Deploy
```bash
npm i -g vercel
vercel login
vercel --prod
```
Astro builds the static site into `dist/`, and Vercel builds the Rust function `api/chat.rs`. See [Deployment](docs/deployment.md).

## Documentation
- [Architecture](docs/architecture.md)
- [Incident patterns](docs/incident-patterns.md)
- [Chatbot API](docs/chatbot-api.md)
- [Deployment (Vercel + Rust)](docs/deployment.md)
- [Regression testing](docs/regression-testing.md)
- [Roadmap](docs/roadmap.md)

## Try a sample
```text
Warning FailedScheduling 0/3 nodes are suitable: [node1.example.com does not match the pod's nodeAffinity requirements]
pod/payments-api 0/1 Pending 18m
nodeAffinity required: disktype=ssd
nodes labelled disktype=hdd
```

## Privacy
Beta analysis runs in the browser / stateless Rust function. Strip secrets and tokens before sharing any output. Sample incidents are labelled samples; dummy figures are labelled dummy.

## Waitlist / feedback
opsrca-prasath@muse.ai
