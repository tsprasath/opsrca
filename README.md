# OpsRCA — DevOps Incident RCA Agent

Paste the alert. Get the root cause in 30 seconds.

**Live:** https://opsrca.vercel.app · **Free MVP release** · No sign-up · Logs stay in your browser

OpsRCA is an incident root-cause agent for DevOps/SRE engineers, built by Prasath Sivasubramaniyan, Technical Lead DevOps (12+ years, OCI/OKE microservices).

## What is inside
- **37 incident patterns** — Kubernetes, OpenShift, OCI, AWS/Azure/GCP, CI/CD, Terraform, Argo CD/GitOps, database, network, Linux VM
- **Rust chatbot** (`/api/chat`, Vercel Rust Function) — instant automatic replies, no human queue
- **26 break-it simulator labs** — kubectl/oc/terraform terminal simulator with auto-checker, hints, timer, score
- **Product demo film** — auto-playing 5-scene walkthrough on the website
- **OCI Zero Trust architecture** — IAM, ZPR microsegmentation, Cloud Guard, Security Zones
- **OCI Vault runtime secrets** — scratch-to-end guide with real-time rotation validation
- **Postmortem generator** — timeline + blameless Markdown export

## Deploy
```bash
npm i -g vercel
vercel login
vercel --prod
```
Static `index.html` plus the Rust function `api/chat.rs`. See [Deployment](docs/deployment.md).

## Documentation
- [Architecture](docs/architecture.md)
- [Incident patterns](docs/incident-patterns.md)
- [Simulator labs](docs/simulator-labs.md)
- [Chatbot API](docs/chatbot-api.md)
- [OCI Zero Trust](docs/oci-zero-trust.md)
- [OCI Vault → OKE real-time secrets](docs/oci-vault-oke-realtime.md)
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
MVP analysis runs in the browser / stateless Rust function. Strip secrets and tokens before sharing any output. Sample incidents are labelled samples; dummy figures are labelled dummy.

## Waitlist / feedback
opsrca-prasath@muse.ai
