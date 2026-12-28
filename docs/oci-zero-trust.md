# OCI Zero Trust architecture
Identity: IAM Domains SSO+MFA, policies, compartments, dynamic groups/workload identity, Bastion.
Network: WAF+DDoS, LB TLS, DMZ/Network Firewall, hub-spoke VCN, private OKE/DB subnets, NSG per tier,
Zero Trust Packet Routing (ZPR) intent microsegmentation app->db only, Service Gateway/NAT, FastConnect/DRG.
App/data: API Gateway, OCIR scanning/signed images, NetworkPolicy/Pod Security, Vault/KMS, Certificates, Data Safe, immutable backups.
Detect: Cloud Guard, Security Zones, Vulnerability Scanning, Audit, VCN Flow Logs, Logging Analytics, Events->SIEM.
Incidents: public bucket, ZPR deny, MFA-less admin login, pod egress, secret in Git.
