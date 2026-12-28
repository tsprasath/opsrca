# OCI Zero Trust architecture

Never trust, always verify: identity first, private network by default, microsegmentation with ZPR, encryption everywhere, continuous detection.

## Traffic path

```mermaid
flowchart TB
  U["Users / devices<br/>MFA, SSO, ZTNA"] --> WAF["OCI WAF + DDoS"] --> LB["Public load balancer<br/>TLS, OCI Certificates"] --> FW["Network Firewall<br/>DMZ VCN"]
  subgraph HUB["Hub VCN to Spoke VCNs (per env / app)"]
    OKE["Private OKE subnet<br/>no public IP, NSG, NetworkPolicy"]
    DB["Private DB subnet<br/>ADB / DB, Data Safe"]
    EP["Private endpoints<br/>Object Storage, Vault"]
    OKE <-- "ZPR: app to db only" --> DB
  end
  FW --> OKE
  OKE --> EP
  BAS["Bastion (admin access)"] -.-> OKE
```

## Pillars

```mermaid
flowchart LR
  ID["Identity<br/>IAM Domains + MFA<br/>least-privilege policies<br/>compartments<br/>workload identity<br/>Bastion"]
  DATA["Data<br/>Vault / KMS keys<br/>TLS everywhere<br/>Data Safe<br/>immutable backups<br/>signed images"]
  DET["Detect<br/>Cloud Guard<br/>Security Zones<br/>Vulnerability Scanning<br/>Audit + Flow Logs"]
  OPS["Operate<br/>Logging, Monitoring<br/>Events, Notifications<br/>Connector Hub to SIEM<br/>Terraform + Argo CD"]
  ID --> DATA --> DET --> OPS
```

## Details

- **Identity:** IAM Domains SSO + MFA, policies, compartments, dynamic groups / workload identity, Bastion.
- **Network:** WAF + DDoS, LB TLS, DMZ / Network Firewall, hub-spoke VCN, private OKE and DB subnets, NSG per tier, Zero Trust Packet Routing (ZPR) intent microsegmentation (app to db only), Service Gateway / NAT, FastConnect / DRG.
- **App and data:** API Gateway, OCIR scanning and signed images, NetworkPolicy / Pod Security, Vault / KMS, Certificates, Data Safe, immutable backups.
- **Detect:** Cloud Guard, Security Zones, Vulnerability Scanning, Audit, VCN Flow Logs, Logging Analytics, Events to SIEM.

## Incident checks

- Public bucket or public subnet created: Cloud Guard and Security Zones should block it. Check the responder recipe.
- App cannot reach the DB after a ZPR change: a ZPR attribute is missing on the VNIC. Compare ZPR intent with the NSG.
- Admin login without MFA or from an unusual region: IAM audit, revoke sessions, check the break-glass account.
- Pod talking to the internet directly: NetworkPolicy egress and NAT logs. Deny by default, allowlist only.
- Secret in Git or critical image CVE: rotate in Vault, rebuild the signed image, sync Argo CD.
