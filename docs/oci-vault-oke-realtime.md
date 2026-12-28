# OCI Vault → OKE Runtime Secrets — Scratch to End (Prasath)

Goal: microservice on OKE reads DB password/API key from OCI Vault at runtime, no secret in Git/image/env file, and when Vault value changes it reflects in real time (near real time) without manual redeploy.

## Golden rule first
- Env var from Kubernetes Secret = snapshot at pod start. Changing Vault does NOT change running pod env.
- Mounted secret file (CSI/ESO volume) = file updates in pod. App must watch/reload file or reconnect pool.
- Best real-time pattern: **Secrets Store CSI Driver + OCI Vault provider + mounted file + app file-watch/reload**, or **External Secrets Operator (ESO) refreshInterval 1m + Reloader rolling restart**.
- Never print secret value in logs. Validate with version/hash/checksum only.

## Architecture
```mermaid
flowchart LR
  V["OCI Vault secret<br/>Pending, Current, Previous"] --> IAM["IAM workload identity<br/>cluster + namespace + SA"]
  IAM --> CSI["Secrets Store CSI Driver<br/>+ OCI provider (or ESO)"]
  CSI --> F["Pod file<br/>/mnt/secrets/db-password (tmpfs)"]
  F --> APP["App watches file"]
  APP --> POOL["New DB pool"] --> HC["Health check"] --> SWAP["Swap, close old pool"]
  V -. "every read" .-> AUD["OCI Audit"]
```

Rotation sequence:

```mermaid
sequenceDiagram
  participant Op as Operator
  participant V as OCI Vault
  participant C as CSI driver
  participant A as App
  Op->>V: Update secret (new = Current, old = Previous)
  C->>V: Rotation poll (~2 min)
  C->>A: Mounted file changes
  A->>A: Checksum changed, build new pool
  A->>A: Health check passes, swap pools
  A-->>Op: /health secretVersionHash changes
```

## Step 1 — Compartments and Vault (scratch)
```bash
export C=<app-compartment-ocid> REGION=ap-mumbai-1
oci kms management vault create --compartment-id $C --display-name prod-vault --vault-type DEFAULT
# note vault OCID + management endpoint, then create key
oci kms management key create --compartment-id $C --display-name prod-key \
  --key-shape '{"algorithm":"AES","length":32}' --endpoint <management-endpoint>
```

## Step 2 — Create secret (one secret per credential)
```bash
printf '%s' "$DB_PASSWORD" | base64 -w0 > /tmp/db-pass.b64   # from secure source, not shell history
oci vault secret create-base64 --compartment-id $C --vault-id $VAULT --key-id $KEY \
  --secret-name prod-payments-db-password \
  --secret-content-content "$(cat /tmp/db-pass.b64)"
rm /tmp/db-pass.b64
```
Naming: env-app-purpose. One credential per secret so rotation/access is narrow.

## Step 3 — Identity: workload identity (preferred on OKE Enhanced)
Policy (least privilege, only this namespace/SA/cluster, only secret-family in compartment):
```text
allow any-user to use secret-family in compartment <app-compartment>
where ALL {
  request.principal.type='workload',
  request.principal.namespace='payments',
  request.principal.service_account='oci-secrets-store-csi-driver-provider-sa',
  request.principal.cluster_id='<oke-cluster-ocid>'
}
```
Fallback (basic cluster): dynamic group for node pool instances + policy
`allow dynamic-group oke-nodes to read secret-bundles in compartment <app> where target.secret.name='prod-payments-db-password'`
Warning: instance principal = node identity, every pod on node shares it. Split node pools by trust.

## Step 4 — Install CSI driver + OCI provider
```bash
helm repo add secrets-store-csi-driver https://kubernetes-sigs.github.io/secrets-store-csi-driver/charts
helm install csi-secrets-store secrets-store-csi-driver/secrets-store-csi-driver \
  -n kube-system --set syncSecret.enabled=true --set enableSecretRotation=true
# Install Oracle OCI provider per oracle/oci-secrets-store-csi-driver-provider GettingStarted,
# workload identity: resourcePrincipalVersion + resourcePrincipalRegion values.
```

## Step 5 — SecretProviderClass + Pod mount
```yaml
apiVersion: secrets-store.csi.x-k8s.io/v1
kind: SecretProviderClass
metadata: {name: payments-vault, namespace: payments}
spec:
  provider: oci
  parameters:
    compartmentId: "<app-compartment-ocid>"
    vaultId: "<vault-ocid>"
    objects: |
      - objectName: "prod-payments-db-password"
        objectType: "secret"
        fileName: "db-password"
---
# Deployment volume:
volumes:
- name: vault-secrets
  csi:
    driver: secrets-store.csi.k8s.io
    readOnly: true
    volumeAttributes: {secretProviderClass: payments-vault}
volumeMounts:
- {name: vault-secrets, mountPath: /mnt/secrets, readOnly: true}
```
App reads `/mnt/secrets/db-password` at startup and on file change.

## Step 6 — App real-time reload (the part most teams miss)
- Watch file mtime/checksum every 30–60s (or inotify). On change: read new value, create new DB pool, health-check, swap, close old pool.
- Expose `/health` with `secretVersionHash` = first 8 chars of SHA256(value) — never the value.
- Cache briefly with timeout+backoff if fetching via SDK directly; stage=CURRENT.

Alternative ESO pattern:
```yaml
kind: ExternalSecret
spec:
  refreshInterval: 1m
  secretStoreRef: {name: oci-vault, kind: ClusterSecretStore}
  target: {name: payments-db}
  data: [{secretKey: password, remoteRef: {key: prod-payments-db-password}}]
```
+ Reloader annotation to rolling-restart pods when Secret changes. Simpler, but restart-based, not true in-process real time.

## Step 7 — Rotate in Vault
```bash
printf '%s' "$NEW_DB_PASSWORD" | base64 -w0 > /tmp/new.b64
oci vault secret update-base64 --secret-id $SECRET --secret-content-content "$(cat /tmp/new.b64)"
rm /tmp/new.b64
```
New version becomes Current; old becomes Previous (rollback target). Change DB password and Vault together in one runbook: create pending/new DB credential → update Vault → verify app → revoke old DB credential.

## Step 8 — Validate real-time reflection (verify checklist)
1. Before: `kubectl exec deploy/payments -n payments -- sha256sum /mnt/secrets/db-password` + record /health hash. Do not cat the secret.
2. Rotate Vault secret (Step 7). Note time.
3. Watch: `kubectl exec ... -- ls -l --time-style=full-iso /mnt/secrets/` and repeat sha256sum every 30s. File checksum must change within rotation poll interval (CSI rotation ~2 min default; ESO = refreshInterval).
4. App: /health secretVersionHash changes, DB pool reconnect log appears, no 5xx spike, synthetic transaction passes.
5. Audit: OCI Audit shows secret-bundle read by workload identity after rotation.
6. Negative test: wrong namespace/SA cannot read secret (policy deny in audit).
7. Rollback drill: promote Previous version to Current, confirm file + hash revert, app still healthy.
8. Failure drill: Vault unreachable → app keeps last good value, alerts, does not crash-loop.

## Common failures
- Pod stuck ContainerCreating: CSI provider auth/policy — check provider pod logs + Audit deny.
- File never updates: rotation disabled, env-var secret used, or app caches forever.
- DB login fails after rotation: DB password and Vault changed out of order; use dual-credential window.
- Every pod can read every secret: instance principal node identity too broad; move to workload identity.

## Security checklist
Private vault per env, customer-managed key, least-privilege policy scoped to secret name, no secret in Git/CI logs/image, audit alert on secret read by unusual principal, rotation drill quarterly, break-glass procedure documented.
