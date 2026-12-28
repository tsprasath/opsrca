# OpsRCA Audit Agent MVP

## Run demo (no cluster needed)
```bash
python3 audit_agent.py --demo --out sample-report.md
```

## Run against real Radar (your laptop)
```bash
# Install Radar, point at a test cluster first — never client prod first time
curl -fsSL https://get.radarhq.io | sh
kubectl radar   # serves UI + MCP on :9280
python3 audit_agent.py --radar-url http://localhost:9280/mcp-readonly
```
Agent uses readonly MCP only. Raw Radar responses saved to `radar-raw.json` for check-mapping.

## Demo cluster (kind, deliberately broken)
```bash
kind create cluster --name audit-demo
kubectl apply -f demo-broken.yaml
kubectl radar
```
Broken on purpose: over-provisioned API, worker replicas=1 no HPA, secret-like ConfigMap, cluster-admin SA, no PDB/probes.

## Next build steps
1. Map Radar `get_cluster_audit` checks → findings (replace demo scoring).
2. Add Kubescape MCP security section.
3. PDF export + client logo/header.
4. Monthly re-audit diff: score change since last report.
