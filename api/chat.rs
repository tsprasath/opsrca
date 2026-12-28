use serde::Deserialize;
use serde_json::{json, Value};
use http_body_util::BodyExt;
use vercel_runtime::{run, service_fn, Error, Request};

#[derive(Deserialize)]
struct ChatIn { message: String }

#[tokio::main]
async fn main() -> Result<(), Error> { run(service_fn(handler)).await }

async fn handler(req: Request) -> Result<Value, Error> {
    let bytes = req.into_body().collect().await.map(|c| c.to_bytes()).unwrap_or_default();
    let raw = String::from_utf8_lossy(&bytes[..bytes.len().min(64 * 1024)]).to_string();
    let msg = serde_json::from_str::<ChatIn>(&raw).map(|c| c.message).unwrap_or(raw);
    Ok(json!({ "reply": answer(&msg), "engine": "opsrca-rust", "patterns": 37 }))
}

fn answer(msg: &str) -> String {
    let t = msg.to_lowercase();
    let rules: &[(&[&str], &str)] = &[



        (&["stuck terminating", "finalizer"], "Pod/namespace stuck Terminating:\n1) kubectl get pod <pod> -n <ns> -o yaml | grep -A5 finalizers\n2) Fix/restart finalizer owner first; check node/kubelet and volume detach.\n3) Force only approved: kubectl patch pod <pod> -n <ns> -p '{\"metadata\":{\"finalizers\":null}}'\nVerify object gone, no orphan volume."),
        (&["no endpoints", "endpoints none"], "Service no endpoints:\n1) kubectl get endpoints <svc> -n <ns>\n2) kubectl describe svc <svc> -n <ns>; kubectl get pods --show-labels compare selector.\n3) Check readiness probe and targetPort. Fix in Git, verify endpoints populate."),
        (&["ingress 502", "ingress 503", "bad gateway"], "Ingress 502/503:\n1) kubectl describe ingress -n <ns>; kubectl get endpoints -n <ns>\n2) Ingress controller logs: no live upstreams = backend not Ready.\n3) Check backend TLS/port annotations. Verify curl host 200."),
        (&["pvc pending", "persistentvolumeclaim pending", "storageclass"], "PVC Pending:\n1) kubectl describe pvc <pvc> -n <ns> read events.\n2) kubectl get storageclass; CSI pods in kube-system; OCI volume quota/zone.\n3) Fix class/quota in Terraform/Git. Verify PVC Bound."),
        (&["rollout stuck", "readiness probe failed", "progress deadline"], "Rollout stuck:\n1) kubectl rollout status deploy/<app> -n <ns>\n2) Describe new pod + logs: probe path/port, dependency, resources.\n3) User impact? kubectl rollout undo. Fix probe contract in CI."),
        (&["diskpressure", "disk pressure", "ephemeral-storage", "nodeunderdiskpressure"], "NodeUnderDiskPressure practical fix:\n1) kubectl describe node <node> | grep -A5 DiskPressure\n2) On node df -hT + du -sh /var/log/pods/* | sort -hr | head - nodefs logs vs imagefs images?\n3) Free safely: crictl rmi --prune; truncate runaway log in-place, never rm open file.\n4) Permanent: image GC 75%, containerLogMaxSize 10Mi x3, ephemeral-storage limits + emptyDir sizeLimit, alert disk >75%.\nVerify DiskPressure=False and evicted pods reschedule."),
        (&["nodeaffinity", "nodes are suitable", "does not match the pod", "node selector", "untolerated taint"], "FailedScheduling: nodeAffinity/nodeSelector mismatch — not capacity.\n1) kubectl describe pod <pod> -n <ns> | grep -A12 -i affinity\n2) kubectl get nodes --show-labels\n3) Compare required label key=value vs node labels; check taints/tolerations.\nFix source of truth: label node pool in Terraform OR fix affinity in Git. Adding same-label nodes will not help."),
        (&["crashloop", "oomkilled", "exit code 137"], "Likely OOMKilled / CrashLoopBackOff.\n1) kubectl describe pod <pod> -n <ns> — check Last State and limits.\n2) kubectl logs <pod> -n <ns> --previous --tail=100\n3) Raise memory limit only after checking leak vs legit growth; add memory alert at 85%."),
        (&["imagepull", "errimagepull", "manifest unknown"], "ImagePullBackOff: tag missing, registry auth, or rate limit.\n1) kubectl describe pod <pod> -n <ns> | tail -20\n2) Verify image:tag exists in registry and imagePullSecret is in namespace.\n3) Fix tag in Git/Helm values, never hand-edit deployment."),
        (&["pending", "failedscheduling", "insufficient cpu"], "Pod Pending: scheduler cannot place it.\n1) kubectl describe pod <pod> -n <ns> — read FailedScheduling event.\n2) kubectl describe nodes | grep -A5 Allocated\n3) Scale OKE node pool or right-size requests; check quota/taints/PVC."),
        (&["hpa", "scalinglimited"], "HPA at ceiling or metrics missing.\n1) kubectl get hpa -n <ns>; kubectl describe hpa <hpa> -n <ns>\n2) Check downstream DB/queue before raising maxReplicas.\n3) Alert when HPA at max >10 min."),
        (&["502 bad gateway", "504 gateway", "bad gateway", "no healthy upstream", "502", "504"], "Gateway errors: no healthy endpoints or upstream timeout.\n1) kubectl get endpoints -n <ns> <svc>\n2) kubectl logs deploy/<app> -n <ns> --tail=100\n3) Check readiness probes, LB health path, NSG rules."),
        (&["certificate", "tls", "x509", "ssl"], "TLS failure: expired cert or renewal broken.\n1) echo | openssl s_client -connect <host>:443 -servername <host> 2>/dev/null | openssl x509 -noout -dates\n2) kubectl describe certificate -n <ns>\n3) Fix cert-manager issuer/DNS, alert 14 days before expiry."),
        (&["dns", "nxdomain", "no such host"], "DNS failure: CoreDNS, search domains, or upstream resolver.\n1) kubectl run -it --rm debug --image=busybox --restart=Never -- nslookup <svc>.<ns>.svc.cluster.local\n2) kubectl logs -n kube-system deploy/coredns --tail=50\n3) Check NetworkPolicy egress to DNS port 53."),
        (&["disk full", "no space left"], "Disk pressure/full.\n1) df -h; du -sh /var/log/* /var/lib/containerd/* 2>/dev/null | sort -h | tail\n2) kubectl describe node <node> | grep -A8 Conditions\n3) Rotate logs, prune images, expand volume; alert at 80%."),
        (&["connection pool", "too many clients", "remaining connection slots"], "DB connection pool exhausted.\n1) Check active connections per app/replica.\n2) replicas x pool size must stay below DB max_connections.\n3) Add PgBouncer/pooler, statement timeouts, pool saturation alert."),
        (&["state lock", "force-unlock"], "Terraform state lock.\n1) Confirm no apply is actually running in CI.\n2) terraform force-unlock <LOCK_ID> only after that check.\n3) Use remote backend locking + CI concurrency group."),
        (&["syncerror", "argocd sync fail"], "Argo CD sync failed.\n1) argocd app get <app>\n2) Read failing resource message: manifest, RBAC, or hook.\n3) Fix in Git and resync; alert OutOfSync >30 min on prod."),
        (&["kafka", "consumer lag"], "Kafka lag growing.\n1) kafka-consumer-groups.sh --describe --group <group> — per-partition lag.\n2) One hot partition = poison message/key skew; all = slow downstream.\n3) DLQ + idempotent consumer; alert on lag age."),
        (&["redis", "maxmemory", "evicted_keys"], "Redis memory pressure.\n1) redis-cli INFO memory; INFO stats | grep evicted\n2) redis-cli --bigkeys; check keys without TTL.\n3) Fix TTL policy; alert memory >80% and evictions >0."),
        (&["cpu", "memory utilization", "load average"], "VM/node saturation.\n1) top -o %MEM; ps aux --sort=-%mem | head\n2) Check swap, iowait, recent deploy/batch job.\n3) Restart leaking service, kill stuck job, scale if sustained; alert CPU/mem >85% 10 min."),
        (&["quota", "rate limit", "429"], "Quota/rate limit.\n1) Check Retry-After and client retry behaviour — retry storms amplify.\n2) Exponential backoff with jitter + circuit breaker.\n3) Separate keys/quotas per environment; alert at 70% quota."),
        (&["permission", "forbidden", "accessdenied", "iam"], "Permission denied.\n1) Read exact principal + action + resource in error.\n2) kubectl auth can-i <verb> <resource> -n <ns> --as=system:serviceaccount:<ns>:<sa>\n3) Grant least-privilege role in Git/Terraform, never cluster-admin shortcut."),
        (&["pvc", "persistentvolumeclaim", "multi-attach"], "PVC/volume attach issue.\n1) kubectl describe pvc <pvc> -n <ns>\n2) Check OCI block volume attachment and AD mismatch.\n3) Force detach only after old pod/node confirmed gone."),
        (&["notready", "kubelet"], "Node NotReady.\n1) kubectl describe node <node> | grep -A10 Conditions\n2) Check OCI instance state, kubelet/runtime, disk/memory pressure.\n3) OKE node auto-repair; topology spread for replicas."),
        (&["deadlock", "slow query", "lock wait"], "DB slow query/lock contention.\n1) Find blockers and top queries by total time in pg_stat_activity.\n2) EXPLAIN before prod index changes.\n3) Statement timeouts; reports on read replica."),

        (&["drift", "manual change", "console change"], "Terraform/GitOps drift detected.\n1) terraform plan -refresh-only — read diff line by line.\n2) Was manual change a hotfix? Codify it in code/Git first.\n3) Never blind-apply a drift revert on prod — it can cut LB/NSG traffic.\n4) Prevention: drift detection schedule + console change alerts."),
        (&["limitexceeded", "quota exceeded", "ocpu limit"], "OCI quota / LimitExceeded during apply.\n1) terraform state list — check partial state, prod may be half-changed.\n2) Check compartment limits: oci limits value list.\n3) Request quota increase or smaller shape (E5/A1 Flex), then re-apply.\n4) Alert quota at 70% before sale/release days."),
        (&["helm", "template error", "nil pointer"], "Helm template/render failure in GitOps.\n1) helm template <chart> -f values.yaml — reproduce locally.\n2) Common: values type changed (string vs map), indentation, missing key.\n3) Fix values in Git, argocd app sync <app>.\n4) CI: helm lint + template render on every PR."),
        (&["sealedsecret", "externalsecret", "secret not found", "createcontainerconfigerror"], "GitOps secret failing.\n1) kubectl describe pod <pod> -n <ns> — exact secret name.\n2) kubectl get externalsecret,sealedsecret -n <ns> — sync status.\n3) Check vault path, role/policy, sealed-secrets controller key rotation.\n4) Never commit plain secrets to Git to unblock."),
        (&["gitops", "self-heal", "outofsync"], "Argo CD GitOps issue.\n1) argocd app get <app>; argocd app diff <app>\n2) Manual kubectl edit vs Git? Codify hotfix in Git, then sync.\n3) RBAC forbidden? Fix Argo CD SA role in Git.\n4) Alert OutOfSync >30 min on prod; disable self-heal only during declared incident."),

        (&["zero trust", "zpr", "cloud guard", "security zone"], "OCI Zero Trust check.\nIdentity: IAM Domains + MFA + least-privilege policies + compartments.\nNetwork: private OKE/DB subnets, NSG per tier, ZPR intent policy app->db only, WAF+LB at edge, Bastion for admin.\nData: Vault/KMS customer keys, TLS everywhere, Data Safe, immutable backups.\nDetect: Cloud Guard + Security Zones + Vulnerability Scanning + Audit/Flow Logs to SIEM.\nIncident: public resource or ZPR deny? Check Cloud Guard problem, ZPR attributes on VNIC, and Audit log first."),

        (&["openshift", "route 503", "scc", "clusteroperator", "buildconfig", "imagestream"], "OpenShift incident check.\nRoute 503: oc get route,endpoints -n <ns>; selector/targetPort mismatch is classic.\nSCC denied: oc describe pod; fix securityContext for restricted-v2, avoid privileged SCC.\nOperator degraded: oc get co; oc get csv,installplan -n openshift-operators.\nBuild failed: oc logs build/<name>; check pull secret and base image auth.\nGitOps: fix in Git/Argo CD, never oc edit prod by hand."),

        (&["vault", "secret rotation", "secret not updating", "external secrets"], "OCI Vault runtime secret check.\nEnv var = snapshot, never updates. Use CSI mounted file /mnt/secrets + rotation, app watches checksum and reloads pool.\nIdentity: workload identity policy cluster+namespace+SA, least privilege secret-family.\nRotate: update Vault secret, new=Current old=Previous, change DB credential in same runbook.\nVerify: sha256sum mounted file changes within ~2m, /health hash changes, OCI Audit read, synthetic txn passes. Never print secret value."),
        (&["cronjob", "backofflimitexceeded"], "CronJob failed/missed.\n1) kubectl get cronjob,job -n <ns>; kubectl logs job/<job> --tail=100\n2) Check schedule timezone UTC vs IST and concurrency policy.\n3) Idempotent job + missed-run alert."),
    ];
    // Most specific match wins: the rule whose longest matching keyword is longest.
    let best = rules
        .iter()
        .filter_map(|(keys, reply)| {
            keys.iter().filter(|k| t.contains(**k)).map(|k| k.len()).max().map(|score| (score, *reply))
        })
        // On equal scores the earlier rule wins.
        .fold(None, |best: Option<(usize, &str)>, cand| match best {
            Some(b) if b.0 >= cand.0 => Some(b),
            _ => Some(cand),
        });
    if let Some((_, reply)) = best { return reply.to_string(); }
    if t.contains("hello") || (t=="hi"||t.starts_with("hi ")||t=="hello"||t.starts_with("hello ")) || t.trim().is_empty() {
        return "Hi, I am OpsRCA chatbot (Rust engine). Paste any alert/log — CrashLoop, OOMKilled, 502, DNS, TLS, Kafka lag, HPA, Argo CD, OCI LB — and I will reply instantly with likely cause and exact checks. No human needed.".into();
    }
    "I could not match a known pattern yet. Paste more evidence: kubectl describe output, events, error lines, what changed recently (deploy/config/traffic), and user impact. Meanwhile check: recent changes, pod/node status, endpoints, DB saturation, and error rate trend.".into()
}
