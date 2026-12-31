# OpsRCA — Paste alert. Get root cause.

**Live:** https://opsrca.vercel.app · **Beta v0.7** (version in site footer)

OpsRCA is a DevOps incident root-cause tool by Prasath Sivasubramaniyan. Paste an alert or log and get symptom → evidence → immediate fix → permanent fix → verify.

## What is inside
- **110 incident patterns** — Kubernetes (30), Docker (20), CI/CD (20), Terraform (30), Cloud (10)
- **Search + categories** — find a pattern in seconds
- **Chatbot** — Rust rule-engine at `/api/chat`, instant replies
- **Postmortem generator** — draft + copy from your analysis
- **Privacy** — analysis in browser / stateless function; strip secrets before sharing

## Versions
Each publish is versioned with a backup for easy rollback. See [CHANGELOG.md](CHANGELOG.md). Tags: `v0.3-beta` … `v0.7-beta`.

## Try a sample
```text
pod/api OOMKilled exit code 137 CrashLoopBackOff
```

## Feedback
opsrca-prasath@muse.ai
