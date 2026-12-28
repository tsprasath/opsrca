#!/usr/bin/env python3
"""OpsRCA Audit Agent MVP.
Connects to Radar MCP readonly endpoint, or runs demo data, scores cluster, writes report.
Usage:
  python3 audit_agent.py --demo
  python3 audit_agent.py --radar-url http://localhost:9280/mcp-readonly
"""
import argparse, json, sys, urllib.request, datetime, pathlib

DEMO_FINDINGS = [
    # category, severity(1-5), title, evidence, fix, est_monthly_saving_inr
    ("Cost", 4, "API pods over-provisioned", "deployment/api requests 2 CPU, avg use 0.3 CPU (demo)", "Right-size requests to 500m CPU / 512Mi, add HPA", 32000),
    ("Reliability", 5, "Worker has no HPA", "deployment/worker replicas=1, queue spikes cause timeouts (demo)", "HPA on queue depth min 2 max 10; PDB minAvailable 1", 0),
    ("Security", 5, "Secrets in plain ConfigMap", "configmap/app-config contains API key pattern (demo, value not read)", "Move to external secrets manager; rotate key", 0),
    ("Cost", 3, "Unattached volumes", "14 PVC/PV unattached (demo)", "Snapshot then delete after owner confirmation", 6500),
    ("Observability", 3, "Alerts only on CPU", "No error-rate/latency/TLS-expiry alerts found (demo)", "Add p95 latency, 5xx rate, restart, cert expiry alerts", 0),
    ("Reliability", 4, "No PodDisruptionBudget", "deployment/api replicas=3, no PDB (demo)", "Add PDB minAvailable 2", 0),
    ("Security", 4, "Cluster-admin binding for app SA", "serviceaccount/app bound to cluster-admin (demo)", "Replace with namespace-scoped Role, least privilege", 0),
    ("Reliability", 3, "Backup restore untested", "No restore drill record (demo)", "Monthly restore drill; document RTO/RPO", 0),
]

class RadarMCP:
    def __init__(self, url):
        self.url = url; self.id = 0; self.session = None
    def call(self, method, params=None):
        self.id += 1
        body = json.dumps({"jsonrpc": "2.0", "id": self.id, "method": method, "params": params or {}}).encode()
        req = urllib.request.Request(self.url, data=body, headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream"})
        if self.session: req.add_header("Mcp-Session-Id", self.session)
        with urllib.request.urlopen(req, timeout=30) as r:
            self.session = r.headers.get("Mcp-Session-Id", self.session)
            raw = r.read().decode()
        for line in raw.splitlines():
            if line.startswith("data:"): raw = line[5:].strip()
        return json.loads(raw)
    def connect(self):
        self.call("initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "opsrca-audit-agent", "version": "0.1"}})
        tools = self.call("tools/list").get("result", {}).get("tools", [])
        return [t["name"] for t in tools]
    def tool(self, name, args=None):
        return self.call("tools/call", {"name": name, "arguments": args or {}})

def score(findings):
    cats = ["Reliability", "Security", "Cost", "Observability"]
    out = {}
    for c in cats:
        penalty = sum(f[1] * 4 for f in findings if f[0] == c)
        out[c] = max(0, 100 - penalty)
    out["Overall"] = round(sum(out[c] for c in cats) / len(cats))
    return out

def report(findings, source):
    findings = sorted(findings, key=lambda f: -f[1])
    s = score(findings)
    saving = sum(f[5] for f in findings)
    lines = [f"# Kubernetes Audit Report", f"", f"Generated {datetime.date.today()} · Source: {source} · Read-only audit", "",
             f"## Executive summary", f"**Overall score: {s['Overall']}/100** — Reliability {s['Reliability']} · Security {s['Security']} · Cost {s['Cost']} · Observability {s['Observability']}",
             f"", f"Estimated monthly saving identified: **₹{saving:,}** (estimate, verify before change). Top risks below, ranked by severity.", "",
             f"## Top findings"]
    for i, (cat, sev, title, ev, fix, save) in enumerate(findings, 1):
        lines += [f"", f"### {i}. [{cat}] {title} — severity {sev}/5", f"- Evidence: {ev}", f"- Fix: {fix}"]
        if save: lines.append(f"- Estimated saving: ₹{save:,}/month")
    lines += ["", "## Next steps", "1. Fix severity-5 items this week.", "2. Right-size cost items with load test.", "3. Re-audit in 30 days to verify score improvement.", "",
              "*Read-only audit. No production changes made. Estimates labelled; verify in staging.*"]
    return "\n".join(lines)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--demo", action="store_true"); ap.add_argument("--radar-url", default="http://localhost:9280/mcp-readonly"); ap.add_argument("--out", default="audit-report.md")
    a = ap.parse_args()
    if a.demo:
        text = report(DEMO_FINDINGS, "demo cluster (simulated broken workloads)")
    else:
        mcp = RadarMCP(a.radar_url)
        tools = mcp.connect(); print("Radar MCP tools:", ", ".join(tools))
        raw = {}
        for name in ["get_cluster_audit", "issues", "get_topology"]:
            if name in tools:
                try: raw[name] = mcp.tool(name)
                except Exception as e: raw[name] = {"error": str(e)}
        pathlib.Path("radar-raw.json").write_text(json.dumps(raw, indent=2)[:200000])
        print("Raw Radar data saved to radar-raw.json — map checks to findings in v2.")
        text = report(DEMO_FINDINGS, f"Radar MCP {a.radar_url} (demo scoring until check mapping lands)")
    pathlib.Path(a.out).write_text(text); print(f"Report written: {a.out}")

if __name__ == "__main__": main()
