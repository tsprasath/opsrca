(function(){
  "use strict";

  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); }

  var toastTimer=null;
  function toast(msg){
    var t=$("toast"); t.textContent=msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer=setTimeout(function(){t.classList.remove("show");},2600);
  }
  function copyText(text,msg){
    function done(){ toast(msg||"Copied to clipboard"); }
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(done,function(){ fallback(); });
    } else fallback();
    function fallback(){
      var ta=document.createElement("textarea"); ta.value=text; ta.style.position="fixed"; ta.style.opacity="0";
      document.body.appendChild(ta); ta.select();
      try{ document.execCommand("copy"); done(); }catch(e){ toast("Copy failed — select and copy manually"); }
      document.body.removeChild(ta);
    }
  }

  /* ---------- Rule engine ---------- */
  function R(id,title,patterns,keywords,platforms,base,summary,causes,mitigation,commands,fix,prevention){
    return {id:id,title:title,patterns:patterns,keywords:keywords,platforms:platforms,base:base,
      summary:summary,causes:causes,mitigation:mitigation,commands:commands,fix:fix,prevention:prevention};
  }
  function C(label,pct,why){ return {label:label,pct:pct,why:why}; }

  var RULES=[
    R("vm-saturation","VM CPU & memory saturation",
      ["cpu and memory utilization is high","cpu utilization is high","memory utilization is high","cpu usage.*(9\\d|100)%","memory usage.*(9\\d|100)%","load average: [\\d.]+","swap.*(used|usage)","[0-9]+% cpu"],
      ["CPU and memory utilization is high","CPU 94%","memory 92%","swap","load average"],
      ["Linux VM","AWS","Azure","GCP","OCI"],86,
      "The VM is resource-saturated: CPU and memory are both near ceiling, so processes queue, swap thrashes and latency climbs. Find the top consumer first — saturation is a symptom, the process behind it is the cause.",
      [C("Runaway process / memory leak",88,"One process consuming most CPU+memory, growing over time, is the classic signature — check top consumers and uptime since last restart."),
       C("Traffic spike or batch job",72,"A cron/batch job, backup, or genuine traffic surge can saturate a healthy VM temporarily — correlate with job schedule and request rate."),
       C("Undersized VM",64,"If utilisation is high every day at peak, the instance size no longer matches the workload — check 7-day utilisation before resizing."),
       C("Swap / disk I/O saturation",55,"High iowait and swap usage make CPU look busy while processes wait on disk — check vmstat/iostat and free space.")],
      ["Identify the top CPU/memory process (top / ps) before restarting anything — capture evidence first",
       "Restart the leaking service to reclaim memory and restore headroom",
       "Kill or pause the stuck batch/cron job if it is the consumer",
       "Scale the VM up (or add instances) if saturation is sustained and traffic-driven",
       "Clear disk space if logs/temp files are driving I/O pressure"],
      ["top -o %MEM","ps aux --sort=-%mem | head -15","ps aux --sort=-%cpu | head -15","free -h && uptime","vmstat 1 5","iostat -xz 1 5","df -h","journalctl -p err --since '1 hour ago' --no-pager | tail -50"],
      ["Profile the leaking service (heap dump / pprof / language profiler) and fix the leak — restarts are a workaround, not a fix",
       "Set systemd MemoryMax / cgroup limits so one service cannot starve the VM",
       "Right-size the VM from 7-day utilisation data, not from one spike",
       "Add log rotation and disk quotas so logs never drive I/O saturation"],
      ["Alert at 75% CPU/memory sustained 10 min (warning) and 85% (critical), plus swap usage > 20%",
       "Dashboard top processes + load average + iowait together — saturation triage in one view",
       "Weekly right-sizing review from 7-day utilisation; capacity alert before peak season"]),

    R("crashloop","CrashLoopBackOff — container restarting",
      ["crashloopbackoff","back-off restarting","restart count.*[0-9]","container.*restarting"],
      ["CrashLoopBackOff","Back-off restarting"],
      ["Kubernetes"],88,
      "The container starts, crashes, and Kubernetes keeps restarting it with back-off. The previous container's logs hold the real error — describe output only shows the symptom.",
      [C("Application crash on startup (config/code)",84,"Missing env var, bad config, or a bug in the new release crashes the process before it serves traffic."),
       C("Missing secret / env / volume mount",70,"Referenced Secret, ConfigMap or PVC does not exist or is not mounted in this namespace."),
       C("Dependency unavailable at startup",62,"App exits because DB/cache/queue is unreachable during boot and it has no retry."),
       C("Bad release just deployed",58,"Crash started right after a rollout — correlate restart start time with deployment history.")],
      ["Check previous container logs first — that is where the crash reason lives",
       "Roll back the deployment if the crash followed a release",
       "Verify referenced Secrets/ConfigMaps exist in the namespace"],
      ["kubectl get pods -n <namespace> -w","kubectl describe pod <pod> -n <namespace>","kubectl logs <pod> -n <namespace> --previous --tail=100","kubectl rollout history deployment/<app> -n <namespace>","kubectl rollout undo deployment/<app> -n <namespace>"],
      ["Fix the startup error (config validation at boot with a clear message beats a crash loop)",
       "Add startup retries with back-off for dependencies instead of exiting",
       "Gate releases with a smoke test in staging using production-like config"],
      ["Alert on restart rate: >3 restarts in 10 min per deployment",
       "Alert on unavailable replicas vs desired for >5 min"]),

    R("oom","OOMKilled — memory limit exceeded",
      ["oomkilled","exit code 137","oom-kill","memory cgroup out of memory","killed process.*memory"],
      ["OOMKilled","137","OOM"],
      ["Kubernetes","Linux VM"],90,
      "The kernel killed the process for exceeding its memory limit (exit 137). Either the limit is too low for real usage or the app leaks — memory graph shape tells you which: sawtooth growth = leak, spike = load/payload.",
      [C("Memory leak in application",80,"Steady growth until the limit, repeated on a cycle, points to a leak."),
       C("Memory limit set too low",72,"Usage spikes with traffic or large payloads and the limit was guessed, not measured."),
       C("Traffic / payload spike",60,"A surge or one huge request pushed working set over the limit."),
       C("No limit on a neighbour starving the node",45,"Node-level pressure evicts/kills pods when requests are not set honestly.")],
      ["Raise the memory limit temporarily to restore service, then investigate — do not just raise and forget",
       "Roll back if OOM started with the last release",
       "Scale replicas to spread load while you profile"],
      ["kubectl describe pod <pod> -n <namespace> | grep -A3 -i oom","kubectl top pod <pod> -n <namespace> --containers","kubectl logs <pod> -n <namespace> --previous --tail=50","kubectl get events -n <namespace> --sort-by=.lastTimestamp | tail -20"],
      ["Profile heap and fix the leak, or set requests/limits from measured p95 usage + headroom",
       "Add memory-based HPA or VPA recommendations review monthly"],
      ["Alert at 80% of memory limit sustained 10 min, before the kill",
       "Alert on OOMKilled events immediately (kube-state-metrics)"]),

    R("imagepull","ImagePullBackOff / ErrImagePull",
      ["imagepullbackoff","errimagepull","failed to pull image","manifest unknown","pull access denied","image.*not found"],
      ["ImagePullBackOff","ErrImagePull","manifest unknown","Failed to pull"],
      ["Kubernetes","CI/CD"],90,
      "Kubernetes cannot pull the container image, so the pod never starts. It is almost always tag, registry credentials, or the image simply was not pushed.",
      [C("Wrong image name or tag",82,"Typo, or the tag was never built/pushed by CI — manifest unknown is the tell."),
       C("Private registry secret missing/expired",74,"imagePullSecret absent in namespace or credentials rotated."),
       C("Registry rate-limit / outage",52,"Docker Hub limits or registry downtime — check pull error detail in describe."),
       C("Node cannot reach registry (network)",44,"Egress firewall / proxy / DNS from nodes to the registry is blocked.")],
      ["Read the exact pull error in kubectl describe — it names the cause",
       "Roll back to the previous working image tag if this was a release",
       "Re-push the image or fix the tag in the deployment"],
      ["kubectl describe pod <pod> -n <namespace> | tail -30","kubectl get deployment <app> -n <namespace> -o jsonpath='{.spec.template.spec.containers[*].image}'","kubectl get secret -n <namespace> | grep -i pull","kubectl rollout undo deployment/<app> -n <namespace>"],
      ["Pin images by digest in production and verify the tag exists in CI before deploy",
       "Automate registry credential rotation and test pulls in staging"],
      ["Alert on ImagePullBackOff > 5 min",
       "CI gate: fail the pipeline if the built image cannot be pulled back"]),

    R("probe","Readiness / liveness probe failure",
      ["readiness probe failed","liveness probe failed","probe failed","unhealthy.*probe","startup probe failed"],
      ["probe failed","Readiness","Liveness"],
      ["Kubernetes"],86,
      "Probes are failing, so Kubernetes either keeps the pod out of the Service (readiness) or restarts it (liveness). Wrong path/port and slow startup are more common than real app death.",
      [C("Wrong probe path or port",76,"Probe hits /healthz but app serves /health, or port differs from containerPort."),
       C("App slow to start / dependency wait",68,"Startup exceeds probe delay — needs a startupProbe or longer initialDelaySeconds."),
       C("Health endpoint depends on DB/downstream",60,"Deep health checks fail when a dependency blips, cascading the outage."),
       C("Resource saturation making app unresponsive",52,"CPU throttling/memory pressure delays probe responses past timeout.")],
      ["Check probe config vs actual app port/path, and test the endpoint inside the pod",
       "Temporarily relax liveness (or remove it) if restarts are making things worse",
       "Check CPU throttling and recent config changes"],
      ["kubectl describe pod <pod> -n <namespace> | grep -A2 -i probe","kubectl exec <pod> -n <namespace> -- wget -qO- http://localhost:<port>/healthz","kubectl get pod <pod> -n <namespace> -o yaml | grep -A6 -i probe","kubectl top pod <pod> -n <namespace>"],
      ["Use a startupProbe for slow starters; keep liveness shallow (process alive), readiness for traffic gating",
       "Health endpoint should not depend on downstream systems for liveness"],
      ["Alert on probe failure events and endpoints count dropping to zero"]),

    R("dns","DNS resolution failure",
      ["nxdomain","no such host","name or service not known","dns resolution","server misbehaving","temporary failure in name resolution","could not resolve host"],
      ["NXDOMAIN","no such host","could not resolve","name resolution"],
      ["Kubernetes","Network","AWS","Azure","GCP","OCI"],86,
      "Name resolution is failing, so clients cannot find the service at all. In Kubernetes it is usually service name/namespace or CoreDNS; outside, record or resolver config.",
      [C("Wrong service name / namespace / FQDN",78,"Short name used cross-namespace, or record deleted/renamed."),
       C("CoreDNS / resolver unhealthy",66,"CoreDNS pods down, overloaded, or upstream forwarder broken."),
       C("DNS record missing or propagation",58,"Record not created, or TTL/propagation delay after a change."),
       C("NetworkPolicy / firewall blocking DNS (53)",46,"Egress policy blocks UDP/TCP 53 to the resolver.")],
      ["Test resolution from inside the failing pod/host, and compare with a known-good name",
       "Check CoreDNS pods and logs (Kubernetes) or resolver config (VM)",
       "Verify the record exists: dig the FQDN from outside the cluster"],
      ["kubectl exec <pod> -n <namespace> -- nslookup <service>.<namespace>.svc.cluster.local","kubectl get pods -n kube-system -l k8s-app=kube-dns","kubectl logs -n kube-system -l k8s-app=kube-dns --tail=50","dig +short <hostname>","cat /etc/resolv.conf"],
      ["Use full FQDNs cross-namespace; add DNS records to IaC so they are never hand-deleted",
       "Scale CoreDNS / enable node-local DNS cache for large clusters"],
      ["Alert on CoreDNS error rate and DNS latency (coredns_dns_responses_total)",
       "Synthetic DNS check for critical service names"]),

    R("tls","TLS / certificate failure",
      ["x509","certificate has expired","certificate expired","tls handshake","ssl.*certificate","certificate verify failed","cert-manager.*failed","unable to verify the first certificate"],
      ["x509","certificate has expired","TLS handshake","certificate"],
      ["Network","Kubernetes","AWS","Azure","GCP","OCI"],88,
      "TLS validation is failing — expired cert, wrong hostname (SAN), or incomplete chain. Browsers and APIs will hard-fail; there is no graceful degradation.",
      [C("Certificate expired",84,"Renewal automation failed or a manual cert was forgotten — check expiry date first."),
       C("Hostname not in certificate SANs",68,"Cert issued for a different domain (www vs apex, new subdomain)."),
       C("Incomplete chain / missing intermediate",58,"Server presents leaf only; some clients fail while browsers may cache intermediates."),
       C("Clock skew on client/server",36,"System time drift makes a valid cert look expired or not-yet-valid.")],
      ["Check expiry and SANs with openssl — confirm which of the causes it is",
       "Renew/reissue the certificate and reload the ingress/LB",
       "Check cert-manager / ACM / Key Vault renewal status and errors"],
      ["echo | openssl s_client -connect <host>:443 -servername <host> 2>/dev/null | openssl x509 -noout -dates -ext subjectAltName","kubectl get certificate -A","kubectl describe certificate <cert> -n <namespace>","curl -vI https://<host> 2>&1 | head -30"],
      ["Automate renewal (cert-manager / ACM / managed certs) and test the full chain",
       "Keep an inventory of every manual certificate with an owner"],
      ["Alert 30/14/7 days before expiry on every public endpoint (blackbox exporter)",
       "Alert on cert-manager renewal failures immediately"]),

    R("conn","Connection refused / timeout",
      ["connection refused","connection timed out","i/o timeout","dial tcp.*timeout","connect: connection","econnrefused","etimedout","upstream connect error"],
      ["connection refused","timed out","i/o timeout"],
      ["Network","Kubernetes","AWS","Azure","GCP","OCI","Database"],74,
      "The client cannot open a TCP connection: refused means nothing listening (or rejected), timeout means packets are dropped/filtered or the target is overloaded. The distinction points at very different fixes.",
      [C("Target service down or wrong port",78,"Process crashed, not yet ready, or client configured with the wrong port."),
       C("Security group / firewall / NetworkPolicy",70,"Timeouts especially suggest dropped packets — check SG/NSG/policy rules."),
       C("Target overloaded / backlog full",58,"Accept queue saturated under load; connections time out rather than refuse."),
       C("Wrong endpoint / stale DNS / LB target unhealthy",52,"Client points at a dead instance or deregistered target.")],
      ["Test from the client side: nc/curl to host:port, and check the target is listening (ss -tlnp)",
       "Check security group / NSG / NetworkPolicy for the port and source",
       "Check target health in the load balancer / Service endpoints"],
      ["nc -vz <host> <port>","curl -v --connect-timeout 5 http://<host>:<port>/health","ss -tlnp | grep <port>","kubectl get endpoints <service> -n <namespace>","aws ec2 describe-security-groups --group-ids <sg-id>"],
      ["Add health-based deregistration and connection retries with back-off + circuit breaker in clients",
       "Document required ports/flows in IaC, not tribal knowledge"],
      ["Blackbox TCP probes on critical host:port pairs; alert on connection error rate"]),

    R("gateway","502 / 503 / 504 gateway errors",
      ["\\b502\\b","\\b503\\b","\\b504\\b","bad gateway","service unavailable","gateway timeout","no healthy upstream","upstream prematurely closed"],
      ["502","503","504","Bad Gateway","no healthy upstream"],
      ["Kubernetes","AWS","Azure","GCP","OCI","Network"],78,
      "The gateway/LB is reachable but backends are not answering correctly: 502 = bad upstream response, 503 = no healthy backends, 504 = upstream too slow. Start at target/endpoint health.",
      [C("No healthy endpoints / targets",80,"All pods failing readiness or all LB targets unhealthy — 503 classic."),
       C("Upstream app crashing or restarting",68,"502 when the app dies mid-request or refuses connections."),
       C("Upstream too slow (timeout)",64,"504: slow queries/dependencies exceed gateway timeout."),
       C("Ingress/LB misconfiguration after change",54,"Wrong service/port/path routing introduced in a recent change.")],
      ["Check endpoint/target health first — how many healthy backends exist right now?",
       "Check app pods/instances for crashes, restarts, saturation",
       "Roll back the last ingress/app change if errors correlate with it"],
      ["kubectl get endpoints <service> -n <namespace>","kubectl get pods -n <namespace> -l app=<app>","kubectl logs -n <ingress-namespace> deploy/<ingress-controller> --tail=100","aws elbv2 describe-target-health --target-group-arn <arn>","curl -s -o /dev/null -w '%{http_code} %{time_total}s\\n' https://<host>/health"],
      ["Tune gateway timeouts to real p99 latency; add retries only for idempotent requests",
       "Readiness probes that reflect true ability to serve; graceful shutdown/draining"],
      ["Alert on 5xx rate by status code (>1% for 5 min) and healthy-host count"]),

    R("disk","Disk full / disk pressure",
      ["no space left on device","disk pressure","filesystem.*100%","disk full","no space left","inode","evicted.*disk"],
      ["No space left","DiskPressure","100%"],
      ["Linux VM","Kubernetes","AWS","Azure","GCP","OCI"],90,
      "The filesystem is full (or out of inodes), so writes fail and Kubernetes may evict pods under DiskPressure. Logs and container images are the usual culprits.",
      [C("Logs filling the disk",80,"Unrotated app/container logs grow until the disk dies — check largest directories."),
       C("Container images / build cache accumulation",66,"Old images and layers pile up on nodes and CI runners."),
       C("Data volume / PVC genuinely full",62,"Database or uploads outgrew the volume — needs expansion, not cleanup."),
       C("Core dumps / temp files",48,"Crash dumps or /tmp leftovers consuming space.")],
      ["Find the biggest consumers first (df -h, du) — do not delete blindly",
       "Rotate/truncate runaway logs and prune unused images to restore service",
       "Expand the volume/PVC if it is real data growth"],
      ["df -h && df -i","du -xh /var/log /var/lib/docker 2>/dev/null | sort -rh | head -20","journalctl --disk-usage","kubectl describe node <node> | grep -A5 Conditions","docker system df"],
      ["Enforce log rotation with size caps everywhere; ship logs off-box",
       "Image garbage-collection thresholds on nodes; PVC expansion automation/alerts"],
      ["Alert at 75% and 85% filesystem usage with days-to-full prediction (predict_linear)"]),

    R("db-pool","Database connection pool exhausted",
      ["too many connections","connection pool.*(exhausted|timeout)","remaining connection slots","max_connections","pool.*timed out","sorry, too many clients"],
      ["too many connections","connection pool","max_connections"],
      ["Database","Kubernetes","AWS","Azure","GCP","OCI"],88,
      "The database is refusing new connections or the app pool is exhausted. Usually connections are leaked/not returned, or replicas × pool size exceeds the DB limit.",
      [C("Connection leak (not closing/returning)",78,"Pool drains over hours until timeouts — check idle-in-transaction sessions."),
       C("Replicas × pool size > DB max_connections",72,"Scaling the app silently multiplies total connections past the DB ceiling."),
       C("Slow queries / locks holding connections",64,"Long transactions and lock waits pin connections so the pool empties."),
       C("Traffic spike beyond pool capacity",54,"Genuine surge needs queueing, caching, or a bigger pool + DB.")],
      ["Check active/idle-in-transaction sessions on the DB and kill stuck ones carefully",
       "Restart the leaking app pods to release connections and restore service",
       "Reduce per-pod pool size or add PgBouncer/ProxySQL in front of the DB"],
      ["psql -c \"SELECT state,count(*) FROM pg_stat_activity GROUP BY state;\"","psql -c \"SELECT pid,now()-xact_start AS dur,state,left(query,80) FROM pg_stat_activity ORDER BY dur DESC LIMIT 10;\"","kubectl rollout restart deployment/<app> -n <namespace>","aws rds describe-db-instances --db-instance-identifier <id> --query 'DBInstances[0].MaxAllocatedStorage'"],
      ["Fix connection handling (context managers / pool return on error paths); set statement + idle-in-transaction timeouts",
       "Size pools as a system: total = replicas × pool ≤ 80% of DB max_connections; use a pooler"],
      ["Alert on DB connections > 75% of max and pool wait queue length",
       "Alert on idle-in-transaction sessions older than 5 min"]),

    R("tf-lock","Terraform state lock",
      ["error acquiring the state lock","state lock","lock info:","conditionalcheckfailedexception","state is locked"],
      ["state lock","Lock Info","Error acquiring"],
      ["CI/CD","AWS","Azure","GCP","OCI"],92,
      "Terraform cannot acquire the state lock — another run holds it, or a killed run left it stale. Never force-unlock until you have proven no apply is running.",
      [C("Another apply/plan is genuinely running",76,"CI run or a teammate's apply holds the lock right now — check the lock info ID and who/when."),
       C("Stale lock from a killed run",68,"Runner died mid-apply and never released the lock."),
       C("CI concurrency: parallel pipelines on same state",58,"Two pipelines triggered together contend for one state file.")],
      ["Read the lock info (who, when, operation) and check CI for a running apply",
       "Wait for the running apply to finish — do not force-unlock a live run",
       "Only if proven stale: terraform force-unlock <LOCK_ID>"],
      ["terraform plan -lock-timeout=5m","terraform force-unlock <LOCK_ID>   # only after confirming no run is active","aws dynamodb get-item --table-name <lock-table> --key '{\"LockID\":{\"S\":\"<bucket>/<key>\"}}'","az storage blob show --container-name tfstate --name <key> --account-name <account>"],
      ["Add CI concurrency groups so one pipeline per state runs at a time",
       "Use remote state with locking (S3+DynamoDB / Azure Blob / GCS) everywhere, no local state"],
      ["Alert on pipeline runs waiting on lock > 10 min; audit force-unlock usage"]),

    R("helm","Helm release failed / rollback needed",
      ["helm.*(failed|rollback)","release.*failed","upgrade failed","rendered manifests contain","hook.*timed out","another operation.*in progress"],
      ["helm","release failed","upgrade failed"],
      ["Kubernetes","CI/CD"],84,
      "The Helm upgrade failed or is stuck — bad values, a failing hook, or a resource conflict. Helm history shows the last good revision to roll back to.",
      [C("Bad values / chart change in this release",76,"New values render invalid manifests or break the app config."),
       C("Hook job failing or timing out",62,"Pre/post-upgrade hook (migration) errors or never completes."),
       C("Resource conflict / immutable field",56,"Deployment selector or Service clusterIP changed — Kubernetes rejects the patch."),
       C("Previous release left in pending state",50,"Interrupted upgrade leaves release pending-upgrade; next run blocks.")],
      ["Check helm history/status and the failing resource events",
       "Roll back to the last deployed revision to restore service",
       "Fix values in Git, then re-deploy through the pipeline — not by hand"],
      ["helm history <release> -n <namespace>","helm status <release> -n <namespace>","helm rollback <release> <revision> -n <namespace>","kubectl get events -n <namespace> --sort-by=.lastTimestamp | tail -20","helm template <release> <chart> -f values.yaml | kubectl apply --dry-run=server -f -"],
      ["helm lint + template diff in CI on every chart/values change; use --atomic with --timeout in pipelines",
       "Keep values in Git with review; avoid manual helm edits in prod"],
      ["Alert on failed releases (helm exporter / pipeline failure notifications to Slack)"]),

    R("pipeline","CI/CD pipeline failure",
      ["pipeline failed","build failed","job failed","stage.*failed","jenkins.*failure","gitlab.*job.*failed","exit code [1-9]","script returned exit code"],
      ["pipeline failed","build failed","job failed","exit code"],
      ["CI/CD","Kubernetes"],76,
      "The pipeline failed — find the first failing stage, not the last. Test failures, expired credentials, and runner resource limits cover most cases.",
      [C("Test / build failure in code change",72,"The change broke a test or compilation — read the first error in the stage log."),
       C("Expired credentials / token / registry auth",64,"Deploy keys, cloud OIDC, or registry passwords rotated or expired."),
       C("Runner out of disk/memory",58,"No space left or OOM on the runner kills jobs mid-stage."),
       C("Dependency / registry / network flake",50,"Package registry or base-image pull failed transiently — a retry may pass, but track frequency.")],
      ["Open the first failing stage log and read the first error line",
       "Check whether main is also failing (pre-existing) vs only this branch",
       "Verify credentials/OIDC trust and runner health before re-running blindly"],
      ["kubectl get pods -n <runner-namespace>","kubectl logs <runner-pod> -n <runner-namespace> --tail=100","df -h   # on the runner host","git log --oneline -5   # what changed in this pipeline","aws sts get-caller-identity   # verify CI cloud identity"],
      ["Cache dependencies, pin base images, and add retry only for known-flaky network steps",
       "Rotate credentials via short-lived OIDC instead of long-lived keys"],
      ["Alert on main-branch pipeline failure immediately; track flaky-test rate weekly"]),

    R("iam","Permission / IAM denied",
      ["accessdenied","access denied","unauthorizedoperation","permission denied","not authorized","forbidden","\\b403\\b","insufficient permissions","does not have permission"],
      ["AccessDenied","permission denied","Forbidden","403","not authorized"],
      ["AWS","Azure","GCP","OCI","Kubernetes","CI/CD"],84,
      "An identity lacks permission for the action. Check who the caller actually is first — wrong role/profile/service account is more common than a missing policy line.",
      [C("Missing IAM policy permission",78,"Role lacks the action on the resource (or a condition/deny blocks it)."),
       C("Wrong identity assumed",70,"Pod/host/CI is using a different role or service account than expected."),
       C("Org policy / SCP / permission boundary deny",56,"A guardrail above the account blocks the action regardless of local policy."),
       C("Expired credentials / token",48,"Session token expired or key deactivated.")],
      ["Confirm caller identity, then the exact action+resource denied in the error",
       "Grant least-privilege permission via IaC — avoid AdministratorAccess as a quick fix",
       "For Kubernetes: check RBAC with kubectl auth can-i as the service account"],
      ["aws sts get-caller-identity","aws iam simulate-principal-policy --policy-source-arn <role-arn> --action-names <action> --resource-arns <arn>","az role assignment list --assignee <principal-id> -o table","gcloud projects get-iam-policy <project> --flatten='bindings[].members' --filter='bindings.members:<sa>'","kubectl auth can-i <verb> <resource> -n <namespace> --as=system:serviceaccount:<ns>:<sa>"],
      ["Manage IAM in Terraform with policy-as-code checks; break-glass process documented",
       "Use IRSA / Workload Identity / managed identity per workload, never node-wide admin"],
      ["Alert on AccessDenied spikes in CloudTrail / audit logs — often a broken deploy or probing"]),

    R("quota","Cloud quota / rate limit exceeded",
      ["quota exceeded","quota.*exceeded","limit exceeded","throttling","rate exceeded","too many requests","\\b429\\b","insufficient capacity","service quota"],
      ["quota","Throttling","429","limit exceeded"],
      ["AWS","Azure","GCP","OCI","Kubernetes"],86,
      "You have hit a service quota or API rate limit. Quotas are per-region/per-account and often far lower than expected on new accounts — request increases before you need them.",
      [C("Service quota too low for workload",80,"vCPU/instance/IP quota in this region is exhausted by current usage."),
       C("API throttling from retry storm",66,"Clients retrying aggressively amplify request rate past the limit."),
       C("Region capacity constraint",52,"Insufficient capacity for the instance type/AZ right now."),
       C("Kubernetes ResourceQuota in namespace",48,"Namespace quota blocks new pods even though the cluster has room.")],
      ["Read the exact quota/limit named in the error and check current usage",
       "Request a quota increase (support case) and, in parallel, try another AZ/region or instance family",
       "Add exponential back-off with jitter to clients to stop the retry storm"],
      ["aws service-quotas list-service-quotas --service-code ec2 --query 'Quotas[?contains(QuotaName,`Running On-Demand`)]'","az vm list-usage --location <region> -o table","gcloud compute project-info describe --project <project> | grep -A2 quotas","kubectl describe resourcequota -n <namespace>"],
      ["Request quota headroom (2× peak) for every production region as part of launch checklist",
       "IaC + alerts on quota utilisation so growth never surprises on-call"],
      ["Alert at 70% quota utilisation per region/service; review before peak events"]),

    R("evicted","Pod evicted / node pressure",
      ["evicted","node.*notready","node is not ready","memorypressure","diskpressure","pidpressure","node.*pressure"],
      ["Evicted","NotReady","MemoryPressure","DiskPressure"],
      ["Kubernetes"],84,
      "Pods are being evicted or the node is under pressure/NotReady. Eviction is Kubernetes protecting the node — find which resource (memory/disk/PID) and which workload is consuming it.",
      [C("Node memory pressure from overcommit",74,"Requests understate real usage; node runs out and evicts BestEffort/Burstable pods first."),
       C("Disk pressure (images/logs)",66,"Node filesystem full triggers eviction — see disk pattern."),
       C("Node failure / kubelet down",58,"NotReady with no heartbeat: instance, network, or kubelet problem."),
       C("One noisy-neighbour workload",52,"A single pod without limits consumes the node.")],
      ["Check node conditions and which pods were evicted, in what order",
       "Cordon/drain a sick node and let pods reschedule; replace the node if NotReady persists",
       "Set honest requests/limits on the noisy workload"],
      ["kubectl describe node <node> | grep -A8 Conditions","kubectl get pods -A --field-selector=status.phase=Failed | grep -i evict","kubectl top node <node>","kubectl cordon <node> && kubectl drain <node> --ignore-daemonsets --delete-emptydir-data"],
      ["Guaranteed QoS for critical pods; cluster autoscaler + PodDisruptionBudgets",
       "Node image/log GC thresholds tuned; right-size requests from usage data"],
      ["Alert on node NotReady > 5 min, eviction events, and node memory/disk > 85%"]),

    R("rollout","Deployment rollout stuck",
      ["progress deadline exceeded","rollout.*stuck","deployment.*not progressing","replicas unavailable","waiting for rollout","updated replicas.*0"],
      ["ProgressDeadlineExceeded","rollout","unavailable"],
      ["Kubernetes","CI/CD"],82,
      "The rollout is not progressing — new pods never become ready, so old pods keep serving (or nothing does). The new pod's describe/logs hold the reason; it is usually image, probe, or resources.",
      [C("New pods failing readiness / crashing",78,"CrashLoop, probe failure, or ImagePull on the new ReplicaSet."),
       C("Insufficient cluster capacity / quota",62,"New pods Pending: no node capacity, quota, or PVC cannot bind."),
       C("PDB blocking voluntary disruption",48,"PodDisruptionBudget prevents old pods terminating during update."),
       C("Slow image pull / large image",42,"Rollout exceeds progress deadline while pulling a huge image.")],
      ["Describe a new pod — Pending vs CrashLoop vs probe failure splits the diagnosis",
       "Roll back if user impact is growing; investigate from the failed ReplicaSet",
       "Check cluster capacity and namespace quota for Pending pods"],
      ["kubectl rollout status deployment/<app> -n <namespace> --timeout=60s","kubectl describe pod <new-pod> -n <namespace> | tail -30","kubectl get pods -n <namespace> -l app=<app> -o wide","kubectl rollout undo deployment/<app> -n <namespace>"],
      ["Set progressDeadlineSeconds realistically; slim images; pre-pull on nodes for critical apps",
       "Canary/blue-green for risky releases instead of all-at-once rollout"],
      ["Alert on rollout not complete in 15 min and unavailable replicas > 0"])
    ,R("node-notready","Node NotReady / kubelet down",
      ["node.*notready","kubelet.*not posting","node.*unknown","pleg is not healthy"],
      ["NotReady","kubelet","PLEG"],["Kubernetes","OCI"],86,
      "Node stopped reporting Ready — kubelet, runtime, network or the OCI instance itself is sick. Pods on it may be evicted after toleration timeout.",
      [C("Kubelet/container runtime hung",72,"PLEG unhealthy or runtime socket errors."),C("Node network/OCI instance issue",58,"Instance unreachable or maintenance event."),C("Resource exhaustion on node",52,"Memory/disk pressure froze kubelet.")],
      ["Describe node conditions and last heartbeat","Check OCI instance state and console connection","Drain only if node is truly lost; avoid mass eviction surprises"],
      ["kubectl describe node <node> | grep -A10 Conditions","kubectl get nodes -o wide","oci compute instance get --instance-id <ocid>"],
      ["Node auto-repair/replacement in OKE node pool; spread replicas with topology constraints"],
      ["Alert node NotReady >5m and kubelet heartbeat missing"])

    ,R("pod-pending","Pod Pending / unschedulable",
      ["pod.*pending","failedscheduling","0/\\d+ nodes are (available|suitable)","unschedulable","insufficient cpu","insufficient memory"],
      ["Pending","FailedScheduling","unschedulable"],["Kubernetes"],84,
      "Scheduler cannot place the pod: capacity, taints, affinity, PVC or quota. The FailedScheduling event says which.",
      [C("Cluster capacity full",70,"Insufficient cpu/memory on all nodes."),C("Taint/affinity mismatch",55,"No toleration or node selector matches."),C("PVC unbound / quota",48,"Volume or namespace quota blocks scheduling.")],
      ["Read FailedScheduling event verbatim","Check node allocatable vs requests","Scale node pool or right-size requests"],
      ["kubectl describe pod <pod> -n <ns> | tail -20","kubectl describe nodes | grep -A5 Allocated","kubectl get resourcequota -n <ns>"],
      ["Cluster autoscaler with headroom; requests from real usage"],
      ["Alert Pending pods >10m"])
    ,R("node-affinity","FailedScheduling — nodeAffinity / nodeSelector mismatch",
      ["nodeaffinity","nodes are suitable","does not match the pod","node selector","untolerated taint","didn't match.*affinity","no nodes match"],
      ["FailedScheduling","nodeAffinity","nodeSelector"],["Kubernetes","OpenShift"],90,
      "Scheduler rejected every node: pod nodeAffinity/nodeSelector labels do not match node labels, or taints are not tolerated. This is not capacity — adding nodes with same labels will not help.",
      [C("Node label missing/renamed",78,"Affinity requires label e.g. disktype=ssd / zone, nodes do not carry it after node pool replacement."),C("Required affinity too strict",62,"requiredDuringSchedulingIgnoredDuringExecution with wrong key/value or topology."),C("Untolerated taint",48,"Node tainted dedicated/GPU, pod has no toleration.")],
      ["Compare pod affinity/nodeSelector with actual node labels","Fix label on node pool (Terraform) or fix affinity in Git — decide which is source of truth","Do not just delete affinity in prod without checking why placement was pinned"],
      ["kubectl describe pod <pod> -n <ns> | grep -A12 -i affinity","kubectl get nodes --show-labels","kubectl describe nodes | grep -E 'Name:|Labels:|Taints:' -A6","kubectl label node <node> <key>=<value>  # only if label is truly correct"],
      ["Manage node labels in Terraform node pool, affinity in Git; prefer preferredDuringScheduling for non-critical placement"],
      ["Alert FailedScheduling >10m with reason label"])
    ,R("disk-pressure","NodeUnderDiskPressure — pods evicted, node tainted",
      ["diskpressure","nodeunderdiskpressure","low on resource: ephemeral-storage","kubelethasdiskpressure","imagefs","nodefs"],
      ["DiskPressure","Evicted","ephemeral-storage"],["Kubernetes","OpenShift"],90,
      "Kubelet disk eviction threshold crossed (nodefs.available<10% or imagefs.available<15%): node tainted DiskPressure, pods evicted, new pods not scheduled. Practical fix order: find which filesystem, free space safely, then guardrails.",
      [C("Unused images fill imagefs",72,"Many image versions cached, image GC thresholds too high/late."),C("Runaway pod logs fill nodefs",66,"/var/log/pods huge, no containerLogMaxSize rotation."),C("emptyDir / ephemeral-storage unbounded",58,"Pod writes temp data without ephemeral-storage limit or emptyDir sizeLimit.")],
      ["kubectl describe node <node> | grep -A5 DiskPressure — confirm condition","On node: df -hT and du -sh /var/log/pods/* | sort -hr | head — nodefs vs imagefs?","Free safely: crictl rmi --prune for unused images; truncate huge log in-place (never rm open log file)"],
      ["kubectl get pods -A --field-selector spec.nodeName=<node> | grep Evicted","df -hT; du -sh /var/lib/containerd /var/log/pods/* 2>/dev/null | sort -hr | head","crictl images; crictl rmi --prune","truncate -s 0 /var/log/pods/<ns>_<pod>/<container>/*.log  # only runaway log, after capture"],
      ["Kubelet: imageGCHighThresholdPercent 75, containerLogMaxSize 10Mi, containerLogMaxFiles 3; every workload ephemeral-storage requests/limits + emptyDir sizeLimit; alert disk >75%"],
      ["Alert DiskPressure=True and node disk usage trend before eviction threshold"])
    ,R("pod-terminating","Pod / namespace stuck Terminating",
      ["stuck terminating","namespace.*terminating","finalizer","deletiontimestamp"],"Terminating finalizer".split(" "),["Kubernetes","OpenShift"],86,
      "Deletion blocked by finalizer, unreachable node/kubelet, or stuck volume detach. Practical: identify finalizer owner before force-removing.",
      [C("Finalizer owner dead",72,"Operator/controller that should remove finalizer is down."),C("Node unreachable",55,"Kubelet cannot confirm pod death."),C("Volume detach stuck",48,"CSI detach pending.")],
      ["kubectl get pod <pod> -n <ns> -o yaml | grep -A5 finalizers","Fix/restart finalizer owner first","Force only with approval: patch finalizers null"],
      ["kubectl get ns <ns> -o yaml","kubectl describe pod <pod> -n <ns>","kubectl patch pod <pod> -n <ns> -p '{\"metadata\":{\"finalizers\":null}}'"],
      ["Operator health alerts, finalizer timeout runbook"],["Alert Terminating >15m"])
    ,R("no-endpoints","Service has no endpoints",
      ["no endpoints","endpoints.*none","connection refused.*service"],"endpoints selector".split(" "),["Kubernetes","OpenShift"],88,
      "Service selector matches no ready pods: label mismatch, readiness failing, or wrong namespace/port.",
      [C("Selector label mismatch",74,"Service selector != pod labels after deploy."),C("Readiness probe failing",64,"Pods running but not Ready, removed from endpoints."),C("Wrong targetPort",45,"Service port maps to closed container port.")],
      ["kubectl get endpoints <svc> -n <ns>","kubectl get pods -n <ns> --show-labels; compare selector","Fix labels/probe in Git, verify endpoints populate"],
      ["kubectl describe svc <svc> -n <ns>","kubectl get pods -n <ns> -o wide --show-labels","kubectl describe pod <pod> -n <ns> | grep -A5 Readiness"],
      ["Helm values label consistency test, readiness probe correct path/port"],["Alert endpoints=0 for prod services"])
    ,R("ingress-502","Ingress 502/503 backend error",
      ["ingress.*50[23]","502 bad gateway","503 service temporarily"],"ingress 502 503".split(" "),["Kubernetes","OpenShift"],86,
      "Ingress controller cannot reach healthy backend: no endpoints, wrong service/port, TLS backend mismatch, or controller overloaded.",
      [C("No healthy endpoints",70,"Backend pods not Ready."),C("Backend TLS mismatch",52,"Ingress expects HTTPS, app HTTP or cert invalid."),C("Wrong service/port annotation",48,"Ingress backend name/port typo.")],
      ["curl -vk https://<host>/ ; kubectl describe ingress -n <ns>","Check endpoints + ingress controller logs","Fix backend/probe/TLS in Git"],
      ["kubectl get ingress,endpoints -n <ns>","kubectl logs -n ingress-nginx deploy/ingress-nginx-controller --tail=100","kubectl describe ingress <ing> -n <ns>"],
      ["Synthetic ingress check per host, backend TLS documented"],["Alert ingress 5xx rate"])
    ,R("pvc-pending","PersistentVolumeClaim Pending",
      ["pvc.*pending","persistentvolumeclaim.*pending","no persistent volumes available","storageclass.*not found"],"PVC Pending StorageClass".split(" "),["Kubernetes","OpenShift"],87,
      "PVC cannot bind: StorageClass missing/wrong, CSI provisioner down, quota, or zone/topology mismatch.",
      [C("StorageClass wrong/missing",70,"Class name typo or not default in OKE."),C("CSI provisioner/quota",58,"OCI block volume quota or CSI pods failing."),C("Zone mismatch",45,"WaitForFirstConsumer + pod zone has no volume.")],
      ["kubectl describe pvc <pvc> -n <ns> — read events","kubectl get sc; check CSI pods in kube-system","Fix class/quota in Terraform/Git"],
      ["kubectl describe pvc <pvc> -n <ns>","kubectl get storageclass","kubectl get pods -n kube-system | grep -i csi"],
      ["StorageClass naming standard, volume quota alert"],["Alert PVC Pending >10m"])
    ,R("rollout-stuck","Deployment rollout stuck / readiness failing",
      ["rollout.*stuck","waiting for deployment.*rollout","readiness probe failed","progress deadline exceeded"],"rollout readiness".split(" "),["Kubernetes","OpenShift"],87,
      "New ReplicaSet pods never Ready: probe path/port, app startup dependency, resource limits, or image/config error.",
      [C("Readiness probe wrong",68,"Path/port changed, probe hits 404/connection refused."),C("App dependency down",58,"DB/config/secret missing at startup."),C("Resources too low",46,"CPU throttling/OOM during startup.")],
      ["kubectl rollout status deploy/<app> -n <ns>","kubectl describe pod new-pod; logs previous","Rollback if user impact: kubectl rollout undo"],
      ["kubectl rollout history deploy/<app> -n <ns>","kubectl get pods -n <ns> -w","kubectl logs <new-pod> -n <ns> --previous"],
      ["Probe contract test in CI, progressive delivery with auto-rollback"],["Alert rollout >10m"])




    ,R("pvc-pending","PVC Pending / volume attach failure",
      ["persistentvolumeclaim.*pending","failedattachvolume","volume.*attach.*failed","multi-attach error","pvc.*not bound"],
      ["PVC","FailedAttachVolume","Multi-Attach"],["Kubernetes","OCI"],82,
      "Storage is blocking the pod: no matching PV/StorageClass, OCI Block Volume attach stuck, or volume still attached to old node.",
      [C("Volume attached to dead node",64,"Multi-attach error after node loss."),C("StorageClass/provisioner issue",56,"CSI driver or OCI limits."),C("AZ/AD mismatch",46,"Volume in different availability domain than node.")],
      ["Describe PVC and pod events","Check OCI block volume attachment state","Force detach only after confirming old node/pod is gone"],
      ["kubectl describe pvc <pvc> -n <ns>","kubectl get pv,pvc -n <ns>","oci bv volume-attachment list --compartment-id <ocid>"],
      ["Use AD-aware scheduling; test CSI failover; snapshot backups"],
      ["Alert PVC Pending >10m and attach errors"])

    ,R("hpa-maxed","HPA maxed out / autoscaling ceiling",
      ["hpa.*max","horizontalpodautoscaler.*unable","scalinglimited","too many replicas","hpa.*<unknown>"],
      ["HPA","ScalingLimited","autoscaler"],["Kubernetes"],80,
      "HPA wants more replicas than maxReplicas allows, or metrics are missing so it cannot scale at all.",
      [C("maxReplicas too low for traffic",72,"CPU/memory above target at ceiling."),C("Metrics server/Prometheus adapter down",54,"<unknown> metrics in HPA status."),C("Downstream bottleneck",44,"DB/queue saturated; more pods will not help.")],
      ["Check HPA current vs desired and metrics","Raise ceiling only if downstream can take it","Check DB/queue saturation before scaling blindly"],
      ["kubectl get hpa -n <ns>","kubectl describe hpa <hpa> -n <ns>","kubectl top pods -n <ns>"],
      ["Load-test based HPA ceilings; KEDA for queue-based scaling"],
      ["Alert HPA at max >10m during traffic"])

    ,R("cpu-throttling","CPU throttling / limits too low",
      ["cpu throttling","throttled.*cpu","cfs throttl","container_cpu_cfs_throttled"],
      ["throttling","CFS","limits"],["Kubernetes"],78,
      "Container hits CPU limit and gets throttled — latency spikes while node CPU looks free. Classic limits-too-low incident.",
      [C("CPU limit below burst need",76,"Throttled periods correlate with p95 latency."),C("Single-thread bottleneck",48,"One core saturated inside container.")],
      ["Compare throttled seconds vs latency graph","Raise/remove CPU limit, keep honest requests","Profile hot path before just adding CPU"],
      ["kubectl top pod <pod> -n <ns> --containers","kubectl describe pod <pod> -n <ns> | grep -A3 Limits"],
      ["Requests for scheduling, generous/no CPU limits for latency services"],
      ["Alert throttling ratio >25% for 10m"])

    ,R("argocd-sync","Argo CD sync failed / OutOfSync",
      ["argocd.*sync.*fail","comparisonerror","syncerror","application.*outofsync","argocd.*degraded"],
      ["ArgoCD","OutOfSync","SyncError"],["CI/CD","Kubernetes"],80,
      "GitOps sync is failing: manifest error, RBAC, hook failure or drift conflict. Production may be running old version.",
      [C("Manifest/Helm render error",62,"Invalid YAML or values after merge."),C("RBAC/permission denied",52,"Argo CD SA lacks access to resource."),C("Hook/job failure",46,"PreSync hook or migration job failed.")],
      ["Open app sync status and failing resource message","Render manifests locally to reproduce","Fix in Git, never hand-edit live resources"],
      ["argocd app get <app>","argocd app sync <app> --dry-run","kubectl get application <app> -n argocd -o yaml | tail -40"],
      ["CI manifest validation; progressive sync waves"],
      ["Alert OutOfSync >30m on prod apps"])

    ,R("kafka-lag","Kafka consumer lag growing",
      ["consumer lag","kafka.*lag","messages behind","consumer group.*rebalanc"],
      ["Kafka","lag","consumer"],["Database","Kubernetes"],80,
      "Consumers cannot keep up: slow processing, poison message, rebalance loop or producer burst. Lag age matters more than count.",
      [C("Slow downstream/DB writes",66,"Processing time per message rising."),C("Poison message blocking partition",54,"Same offset retried, errors in log."),C("Rebalance loop",46,"Consumers joining/leaving repeatedly.")],
      ["Check lag per partition — one hot partition vs all","Look for repeated offset errors","Scale consumers only up to partition count"],
      ["kafka-consumer-groups.sh --bootstrap-server <broker> --describe --group <group>","kubectl logs -n <ns> deploy/<consumer> --tail=100"],
      ["DLQ for poison messages; idempotent consumers; lag-age alerts"],
      ["Alert lag age >5m, not just message count"])

    ,R("redis-memory","Redis memory full / evictions",
      ["redis.*oom","maxmemory","evicted_keys","command not allowed.*used memory","redis.*noeviction"],
      ["Redis","maxmemory","eviction"],["Database"],82,
      "Redis hit maxmemory: writes rejected (noeviction) or hot keys evicted causing DB stampede.",
      [C("Cache growth/no TTL",70,"Keys without expiry accumulate."),C("Big keys / memory fragmentation",52,"A few huge hashes/lists dominate."),C("Traffic spike cache stampede",44,"Evictions push load to database.")],
      ["Check used_memory, evicted_keys, hit rate","Find big keys and missing TTLs","Raise memory only as bridge; fix TTL policy"],
      ["redis-cli INFO memory","redis-cli INFO stats | grep evicted","redis-cli --bigkeys"],
      ["TTL on every key; separate cache vs queue instances; memory alerts at 75%"],
      ["Alert evictions >0 and memory >80%"])

    ,R("db-slow","Database slow queries / lock wait",
      ["slow query","lock wait timeout","deadlock found","queries.*waiting","pg_stat_activity.*active.*long"],
      ["deadlock","slow query","lock"],["Database"],84,
      "DB latency is queueing the whole platform: missing index, lock contention, or one runaway query/report.",
      [C("Missing index / seq scan",64,"New query pattern after release."),C("Lock contention from long transaction",58,"Sessions waiting on one blocker."),C("Runaway report/batch job",46,"Analytics query on primary.")],
      ["Find top queries by total time and blockers","Kill runaway session only with owner approval","EXPLAIN before adding indexes in prod"],
      ["psql -c \"select pid,wait_event,now()-query_start,left(query,120) from pg_stat_activity where state='active' order by 3 desc limit 10;\""],
      ["Index review in CI; read replica for reports; statement timeouts"],
      ["Alert DB p95 query time and lock waits"])

    ,R("rate-limit-429","API 429 rate limiting",
      ["429 too many requests","rate limit exceeded","throttled by","quota exceeded.*api"],
      ["429","rate limit"],["Network","OCI"],76,
      "Upstream is throttling you: retry storm, shared API key quota, or genuine traffic growth. Retries without backoff make it worse.",
      [C("Retry storm amplifying load",68,"Clients retry instantly, multiplying requests."),C("Quota/key limit reached",58,"Shared key across environments."),C("Traffic growth",42,"Legitimate demand above plan.")],
      ["Check Retry-After headers and client retry behaviour","Add exponential backoff with jitter + circuit breaker","Separate keys/quotas per environment"],
      ["curl -si <url> | grep -i -E 'retry|ratelimit'","kubectl logs -n <ns> deploy/<app> | grep -c 429"],
      ["Backoff+jitter standard; cache upstream responses; quota alerts at 70%"],
      ["Alert 429 rate >1% of upstream calls"])

    ,R("cronjob-failed","CronJob / batch job failed or missed",
      ["cronjob.*failed","job.*backofflimitexceeded","missed.*schedule","batch.*failed"],
      ["CronJob","BackoffLimitExceeded"],["Kubernetes","CI/CD"],74,
      "Scheduled job failed or never ran: image/config error, concurrency policy skipping, or node capacity at schedule time.",
      [C("Job pod error/config",62,"Same failure each run in logs."),C("ConcurrencyPolicy Forbid stuck",48,"Previous run never finished."),C("Capacity at peak hour",40,"Pods Pending during batch window.")],
      ["Check last job pods and exit codes","Verify schedule timezone (UTC vs IST classic)","Make job idempotent before manual rerun"],
      ["kubectl get cronjob,job -n <ns>","kubectl logs -n <ns> job/<job> --tail=100"],
      ["Deadline + alerting on missed runs; idempotent batch design"],
      ["Alert job failure and no success in expected window"])

    ,R("lb-health","Load balancer health check failing",
      ["health check.*fail","backend.*unhealthy","load balancer.*502","no healthy upstream","oci.*lb.*unhealthy"],
      ["health check","unhealthy","upstream"],["Network","OCI","Kubernetes"],84,
      "LB marks backends unhealthy: wrong health path/port, app readiness failing, or security list/NSG blocking health probes.",
      [C("Health endpoint broken/slow",64,"/healthz returns 500 or times out under load."),C("NSG/security list blocks probes",54,"OCI LB health source ranges not allowed."),C("App pods not ready",48,"Readiness probe failing upstream.")],
      ["Curl health endpoint from inside cluster","Check OCI LB backend health details","Verify NSG rules for LB subnet to node ports"],
      ["kubectl get endpoints -n <ns> <svc>","kubectl describe svc <svc> -n <ns>","oci lb backend-health get --load-balancer-id <ocid> --backend-set-name <set> --backend-name <backend>"],
      ["Shallow health checks separate from deep dependency checks"],
      ["Alert healthy backend count drop"])

  ];

  var SAMPLES=[
    {label:"VM CPU / memory high",platform:"Linux VM",severity:"P2",service:"vm-prod-03",
     text:"[ALERT] CPU and memory utilization is high in a VM\nHost: vm-prod-03 (Production)  Time: 22:04 IST\nCPU utilization: 94% sustained 15 min\nMemory utilization: 92% (14.7 GiB / 16 GiB)\nSwap used: 68%   Load average: 8.42, 7.91, 6.35\nTop process: java (payments-api) 382% CPU, 61% MEM, uptime 19 days\nDisk I/O wait: 18%   /var at 81%\nUser impact: API p95 latency 4.2s (normal 380ms)"},
    {label:"CrashLoop + OOMKilled",platform:"Kubernetes",severity:"P1",service:"payments-api",
     text:"$ kubectl get pods -n prod\npayments-api-7d9f8c6b5-x2k4p   0/1   CrashLoopBackOff   14   38m\nEvents:\n  Warning  BackOff    Back-off restarting failed container\n  Warning  OOMKilled  Container payments-api was OOMKilled, exit code 137\nLast state: Terminated, Reason: OOMKilled\nMemory limit: 512Mi   Requests: 256Mi\nStarted after release v2.14.0 deployed 40 min ago"},
    {label:"ImagePullBackOff",platform:"Kubernetes",severity:"P2",service:"checkout-web",
     text:"checkout-web-5c7d9f8a6-m9p2q   0/1   ImagePullBackOff   0   12m\nEvents:\n  Warning  Failed   Failed to pull image \"registry.example.com/checkout-web:v3.2.1\": manifest unknown\n  Warning  Failed   ErrImagePull: rpc error: code = NotFound\nDeployment updated by CI pipeline #4821 at 21:47"},
    {label:"502 Bad Gateway",platform:"Kubernetes",severity:"P1",service:"api-gateway",
     text:"nginx-ingress: 502 Bad Gateway for api.example.com\nupstream prematurely closed connection while reading response header\nconnect() failed (111: Connection refused) while connecting to upstream\nError rate: 38% of requests returning 502, 12% returning 504 Gateway Timeout\nEndpoints for service api-backend: <none>"},
    {label:"DB pool exhausted",platform:"Database",severity:"P1",service:"orders-db",
     text:"FATAL: remaining connection slots are reserved for non-replication superuser connections\nERROR: sorry, too many clients already\nApp log: HikariPool-1 - Connection is not available, request timed out after 30000ms (connection pool exhausted)\nActive connections: 100/100 max_connections\nApp replicas scaled 4 -> 12 during sale event, pool size 20 per pod"},
    {label:"Terraform state lock",platform:"CI/CD",severity:"P3",service:"infra-prod",
     text:"Error: Error acquiring the state lock\nLock Info:\n  ID:        8f3a2c1e-44b2-9d77\n  Path:      prod/terraform.tfstate\n  Operation: OperationTypeApply\n  Who:       ci-runner@gitlab\n  Created:   2026-12-22 21:58 IST\nTerraform has locked the state to protect it from being written by multiple users at the same time."},
    {label:"TLS certificate expired",platform:"Network",severity:"P1",service:"portal.example.com",
     text:"curl: (60) SSL certificate problem: certificate has expired\nx509: certificate has expired or is not yet valid: current time 2026-12-22T22:10:00+05:30 is after 2026-12-22T00:00:00Z\nTLS handshake failure reported by uptime monitor for portal.example.com\ncert-manager: Certificate portal-tls renewal failed 3 times"},
    {label:"Disk full on node",platform:"Kubernetes",severity:"P2",service:"worker-node-2",
     text:"Warning  Evicted   Pod batch-worker-8f7d6 was evicted: node has DiskPressure\nNode worker-node-2: DiskPressure=True, filesystem /var/lib/kubelet at 100%\nApp log: write /var/log/app.log: no space left on device\ndf -h: /dev/sda1 100G 100G 0 100% /"}
    ,{label:"Pod Pending / HPA maxed",platform:"Kubernetes",severity:"P1",service:"checkout-api",
     text:"checkout-api-6f8d9c 0/1 Pending 0 22m\nEvents: Warning FailedScheduling 0/6 nodes are available: 6 Insufficient cpu.\nHPA checkout-api: cpu 182%/70%, replicas 20/20 max, ScalingLimited=True\nUser impact: checkout p95 6s, error rate 21%"},
    {label:"Argo CD sync failed",platform:"CI/CD",severity:"P2",service:"payments",
     text:"ArgoCD Application payments OutOfSync Degraded\nSyncError: one or more objects failed to apply, reason: deployments.apps \"payments\" is forbidden: User \"system:serviceaccount:argocd:argocd-application-controller\" cannot patch resource\nLast successful sync: 2h ago, release v4.1 not in prod"},
    {label:"Kafka lag + Redis evictions",platform:"Database",severity:"P1",service:"orders",
     text:"Kafka consumer group orders-processor lag 184,203 messages, lag age 38 min and growing\nRedis INFO: used_memory 3.9G/4G maxmemory, evicted_keys 92,441, hit rate dropped 96% -> 61%\nDB CPU 91%, slow query log shows cache-miss stampede on orders table"},
    {label:"OCI LB backends unhealthy",platform:"OCI",severity:"P1",service:"api.example.com",
     text:"OCI Load Balancer backend set api-bs: 0/4 backends healthy\nHealth check GET /healthz port 8080 failing: connection timeout\nPods Running and Ready in OKE, curl from inside cluster returns 200 in 40ms\nStarted after NSG rule change this morning"}
    ,{label:"NodeAffinity FailedScheduling",platform:"Kubernetes",severity:"P2",service:"payments-api",
     text:"Warning FailedScheduling 0/3 nodes are suitable: [node1.example.com does not match the pod's nodeAffinity requirements, node2.example.com does not match the pod's nodeAffinity requirements, node3.example.com does not match the pod's nodeAffinity requirements]\npod/payments-api-7d9f8c6b5-x2k4p 0/1 Pending 0 18m\nnodeAffinity required: disktype=ssd, topology.kubernetes.io/zone=ap-mumbai-1a\nkubectl get nodes --show-labels: node1 disktype=hdd zone=ap-mumbai-1b\nStarted after OKE node pool replacement this morning"}


  ];

  /* ---------- State ---------- */
  var matches=[];        // ranked matched rules with score + evidence
  var selected=0;
  var timeline=[
    {time:"22:04",event:"Alert fired — CPU and memory utilisation high on vm-prod-03"},
    {time:"22:07",event:"On-call acknowledged; triage started with OpsRCA"},
    {time:"22:15",event:"Mitigation applied; latency recovering (edit me)"}
  ];

  function analyze(){
    var text=$("logInput").value||"";
    var platform=$("platform").value;
    var lines=text.split(/\n/);
    matches=[];
    RULES.forEach(function(rule){
      var evidence=[],hits=0;
      rule.patterns.forEach(function(p){
        var re=new RegExp(p,"i");
        lines.forEach(function(line,idx){
          if(re.test(line)){ hits++; if(!evidence.some(function(e){return e.idx===idx;})) evidence.push({idx:idx,line:line}); }
        });
      });
      if(hits>0){
        var score=rule.base+Math.min(evidence.length*3,9)+(rule.platforms.indexOf(platform)>=0?5:0);
        score=Math.min(score,97);
        evidence.sort(function(a,b){return a.idx-b.idx;});
        matches.push({rule:rule,score:score,evidence:evidence.slice(0,6)});
      }
    });
    matches.sort(function(a,b){return b.score-a.score;});
    selected=0;
    renderResult();
    renderPostmortem();
  }

  function highlight(line,keywords){
    var out=esc(line);
    keywords.forEach(function(k){
      var idx=out.toLowerCase().indexOf(k.toLowerCase());
      if(idx>=0){
        out=out.slice(0,idx)+"<mark>"+out.slice(idx,idx+k.length)+"</mark>"+out.slice(idx+k.length);
      }
    });
    return out;
  }

  function sevClass(){ return "sev-"+$("severity").value.toLowerCase(); }

  function renderResult(){
    var body=$("resultBody");
    var platform=$("platform").value, env=$("environment").value, sev=$("severity").value;
    var service=$("service").value.trim();
    if(!($("logInput").value||"").trim()){
      $("resultSub").textContent="Ranked causes, evidence, mitigation and commands appear here.";
      body.innerHTML='<div class="empty-state"><div class="big">&gt;_</div>Paste an alert or pick a sample incident,<br>then hit <b style="color:var(--text)">Analyse incident</b>.</div>';
      return;
    }
    if(matches.length===0){
      $("resultSub").textContent="No known pattern matched — generic triage below.";
      body.innerHTML=
        '<div class="result-head"><span class="sev '+sevClass()+'">'+esc(sev)+'</span><b>Unrecognised pattern — start with triage</b></div>'+
        '<p style="color:var(--muted)">No rule matched this text yet. That usually means a novel failure or too little log context. Work the basics, then add more log lines and re-analyse:</p>'+
        '<div class="result-block warn"><h4>Immediate triage</h4><ul>'+
        '<li>What changed in the last 2 hours? Deploys, config, infra, traffic.</li>'+
        '<li>Scope: one host/pod, one AZ, one region, or global?</li>'+
        '<li>Check saturation: CPU, memory, disk, network, connection pools.</li>'+
        '<li>Check dependencies: DB, cache, queue, DNS, certificates, quotas.</li></ul></div>'+
        '<div class="result-block info"><h4>Diagnostic commands</h4>'+cmdHtml(genericCommands(platform))+'</div>';
      wireCopyButtons();
      return;
    }
    var m=matches[selected], rule=m.rule;
    $("resultSub").textContent=matches.length+" pattern"+(matches.length>1?"s":"")+" detected · "+platform+" · "+env+(service?" · "+service:"");

    var tabs="";
    if(matches.length>1){
      tabs='<div class="pattern-tabs" role="tablist" aria-label="Detected patterns">'+matches.map(function(mm,i){
        return '<button type="button" class="pattern-tab'+(i===selected?" active":"")+'" data-idx="'+i+'">'+esc(mm.rule.title.split("—")[0].trim())+" · "+mm.score+"%</button>";
      }).join("")+"</div>";
    }

    var causes=rule.causes.map(function(c){
      var cls=c.pct>=75?"":(c.pct>=55?"mid":"low");
      return '<div class="conf-row"><span class="cause">'+esc(c.label)+'</span><span class="conf-pct">'+c.pct+'%</span>'+
        '<span class="conf-bar '+cls+'"><i style="width:'+c.pct+'%"></i></span>'+
        '<span class="why">'+esc(c.why)+'</span></div>';
    }).join("");

    var evidence=m.evidence.map(function(e){
      return "<div><span class=\"ln\">"+(e.idx+1)+"</span>"+highlight(e.line,rule.keywords)+"</div>";
    }).join("");

    body.innerHTML=
      '<div class="result-head"><span class="sev '+sevClass()+'">'+esc(sev)+'</span>'+
      '<div><b style="font-size:1.05rem">'+esc(rule.title)+'</b>'+
      '<div style="color:var(--faint);font-size:.88rem">Pattern confidence '+m.score+'% · '+esc(platform)+' · '+esc(env)+(service?" · "+esc(service):"")+'</div></div></div>'+
      tabs+
      '<p style="color:var(--muted);margin:16px 0 4px">'+esc(rule.summary)+'</p>'+
      '<div class="result-block"><h4>Ranked likely root causes</h4>'+causes+'</div>'+
      '<div class="result-block info"><h4>Evidence from your log</h4><div class="evidence">'+evidence+'</div></div>'+
      '<div class="result-block warn"><h4>Immediate mitigation</h4><ul>'+rule.mitigation.map(function(x){return "<li>"+esc(x)+"</li>";}).join("")+"</ul></div>"+
      '<div class="result-block info"><h4>Diagnostic commands</h4>'+cmdHtml(rule.commands)+
      '<div class="btn-row"><button type="button" class="btn btn-ghost btn-sm" id="copyAllCmds">Copy all commands</button></div></div>'+
      '<div class="result-block"><h4>Permanent fix</h4><ul>'+rule.fix.map(function(x){return "<li>"+esc(x)+"</li>";}).join("")+"</ul></div>"+
      '<div class="result-block"><h4>Prevention &amp; alerts</h4><ul>'+rule.prevention.map(function(x){return "<li>"+esc(x)+"</li>";}).join("")+"</ul></div>";

    var tabBtns=body.querySelectorAll(".pattern-tab");
    Array.prototype.forEach.call(tabBtns,function(btn){
      btn.addEventListener("click",function(){ selected=parseInt(btn.getAttribute("data-idx"),10); renderResult(); renderPostmortem(); });
    });
    var copyAll=$("copyAllCmds");
    if(copyAll) copyAll.addEventListener("click",function(){ copyText(rule.commands.join("\n"),"All commands copied"); });
    wireCopyButtons();
  }

  function cmdHtml(cmds){
    return cmds.map(function(c){
      return '<div class="cmd"><code>'+esc(c)+'</code><button type="button" class="copy-btn" data-cmd="'+esc(c)+'">Copy</button></div>';
    }).join("");
  }
  function wireCopyButtons(){
    var btns=document.querySelectorAll(".copy-btn");
    Array.prototype.forEach.call(btns,function(b){
      b.addEventListener("click",function(){ copyText(b.getAttribute("data-cmd"),"Command copied"); });
    });
  }
  function genericCommands(platform){
    if(platform==="Kubernetes") return ["kubectl get pods -A | grep -v Running","kubectl get events -A --sort-by=.lastTimestamp | tail -30","kubectl top nodes && kubectl top pods -A --sort-by=memory | head -15"];
    if(platform==="AWS") return ["aws sts get-caller-identity","aws cloudwatch describe-alarms --state-value ALARM","aws ec2 describe-instance-status --include-all-instances"];
    if(platform==="Azure") return ["az account show","az monitor metrics list --resource <resource-id> --metric Percentage\\ CPU","az vm list -d -o table"];
    if(platform==="GCP") return ["gcloud config list","gcloud compute instances list","gcloud logging read 'severity>=ERROR' --limit=20"];
    if(platform==="OCI") return ["oci iam region list","oci compute instance list --compartment-id <compartment-ocid>","oci monitoring alarm list --compartment-id <compartment-ocid>"];
    return ["uptime && free -h && df -h","top -o %MEM","journalctl -p err --since '1 hour ago' --no-pager | tail -50","ss -tlnp"];
  }

  /* ---------- Timeline ---------- */
  function renderTimeline(){
    var list=$("tlList");
    if(timeline.length===0){ list.innerHTML='<li><span class="tl-event">No entries yet — add the first event above.</span></li>'; return; }
    list.innerHTML=timeline.map(function(t,i){
      return '<li><span class="tl-time">'+esc(t.time)+'</span><span class="tl-event">'+esc(t.event)+'</span>'+
        '<button type="button" class="tl-del" data-i="'+i+'" aria-label="Delete timeline entry">×</button></li>';
    }).join("");
    Array.prototype.forEach.call(list.querySelectorAll(".tl-del"),function(b){
      b.addEventListener("click",function(){ timeline.splice(parseInt(b.getAttribute("data-i"),10),1); renderTimeline(); renderPostmortem(); });
    });
  }
  function addTimeline(){
    var time=$("tlTime").value.trim(), ev=$("tlEvent").value.trim();
    if(!ev){ toast("Add an event description first"); $("tlEvent").focus(); return; }
    if(!time){ var d=new Date(); time=("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2); }
    timeline.push({time:time,event:ev});
    timeline.sort(function(a,b){return a.time<b.time?-1:(a.time>b.time?1:0);});
    $("tlTime").value=""; $("tlEvent").value="";
    renderTimeline(); renderPostmortem(); toast("Timeline entry added");
  }

  /* ---------- Postmortem ---------- */
  function postmortemMd(){
    var sev=$("severity").value, platform=$("platform").value, env=$("environment").value;
    var service=$("service").value.trim()||"<service>";
    var impact=$("impact").value.trim()||"<describe user impact: who was affected, how, for how long>";
    var today=new Date().toISOString().slice(0,10);
    var m=matches[selected];
    var title=m?m.rule.title:"Incident under investigation";
    var lines=[];
    lines.push("# Postmortem: "+title+" — "+service);
    lines.push("");
    lines.push("- **Date:** "+today);
    lines.push("- **Severity:** "+sev+"  |  **Platform:** "+platform+"  |  **Environment:** "+env);
    lines.push("- **Service / resource:** "+service);
    lines.push("- **Status:** Draft (blameless — focus on systems, not people)");
    lines.push("");
    lines.push("## Summary");
    lines.push(m?m.rule.summary:"<One paragraph: what happened, in plain language.>");
    lines.push("");
    lines.push("## User impact");
    lines.push(impact);
    lines.push("");
    lines.push("## Timeline");
    if(timeline.length){ timeline.forEach(function(t){ lines.push("- **"+t.time+"** — "+t.event); }); }
    else lines.push("- <HH:MM> — <event>");
    lines.push("");
    lines.push("## Root cause (ranked hypotheses)");
    if(m){ m.rule.causes.forEach(function(c,i){ lines.push((i+1)+". **"+c.label+"** ("+c.pct+"% confidence) — "+c.why); }); }
    else lines.push("1. <Confirmed root cause, with evidence>");
    lines.push("");
    lines.push("## Evidence");
    if(m && m.evidence.length){ lines.push("```"); m.evidence.forEach(function(e){ lines.push(e.line); }); lines.push("```"); }
    else lines.push("<Log lines / graphs / links that prove the root cause>");
    lines.push("");
    lines.push("## Mitigation (what restored service)");
    if(m){ m.rule.mitigation.forEach(function(x){ lines.push("- "+x); }); } else lines.push("- <Action taken>");
    lines.push("");
    lines.push("## Permanent fix");
    if(m){ m.rule.fix.forEach(function(x){ lines.push("- [ ] "+x); }); } else lines.push("- [ ] <Fix> — owner, due date");
    lines.push("");
    lines.push("## Prevention & detection");
    if(m){ m.rule.prevention.forEach(function(x){ lines.push("- [ ] "+x); }); } else lines.push("- [ ] <Alert / dashboard / runbook>");
    lines.push("");
    lines.push("## What went well / what was hard");
    lines.push("- Went well: <fast detection, clear comms, safe rollback…>");
    lines.push("- Was hard: <missing dashboard, unclear ownership, noisy alerts…>");
    lines.push("");
    lines.push("---");
    lines.push("_Draft generated with OpsRCA. Verify root cause with evidence before publishing._");
    return lines.join("\n");
  }
  function renderPostmortem(){ $("mdPreview").textContent=postmortemMd(); }

  /* ---------- Samples ---------- */
  function loadSample(i,btn){
    var s=SAMPLES[i];
    $("logInput").value=s.text;
    $("platform").value=s.platform;
    $("severity").value=s.severity;
    $("service").value=s.service;
    Array.prototype.forEach.call(document.querySelectorAll(".sample-btn"),function(b){b.classList.remove("active");});
    if(btn) btn.classList.add("active");
    analyze();
  }
  var samplesEl=$("samples");
  SAMPLES.forEach(function(s,i){
    var b=document.createElement("button");
    b.type="button"; b.className="sample-btn"; b.textContent=s.label;
    b.addEventListener("click",function(){ loadSample(i,b); document.getElementById("resultCard").scrollIntoView({behavior:"smooth",block:"nearest"}); });
    samplesEl.appendChild(b);
  });

  /* ---------- Pattern grid ---------- */
  $("patternGrid").innerHTML=RULES.map(function(r){
    return "<span><b>"+esc(r.title.split("—")[0].trim())+"</b></span>";
  }).join("");

  /* ---------- Wiring ---------- */
  $("analyzeBtn").addEventListener("click",function(){
    if(!($("logInput").value||"").trim()){ toast("Paste an alert/log or pick a sample first"); $("logInput").focus(); return; }
    analyze(); toast(matches.length?("Analysis complete — "+matches.length+" pattern"+(matches.length>1?"s":"")+" detected"):"No pattern matched — triage steps shown");
  });
  $("clearBtn").addEventListener("click",function(){
    $("logInput").value=""; $("impact").value=""; matches=[]; selected=0;
    Array.prototype.forEach.call(document.querySelectorAll(".sample-btn"),function(b){b.classList.remove("active");});
    renderResult(); renderPostmortem();
  });
  ["platform","severity","environment"].forEach(function(id){
    $(id).addEventListener("change",function(){ if(($("logInput").value||"").trim()) analyze(); else { renderResult(); renderPostmortem(); } });
  });
  ["service","impact"].forEach(function(id){ $(id).addEventListener("input",renderPostmortem); });
  $("tlAddBtn").addEventListener("click",addTimeline);
  $("tlEvent").addEventListener("keydown",function(e){ if(e.key==="Enter"){ e.preventDefault(); addTimeline(); } });
  $("copyMdBtn").addEventListener("click",function(){ copyText(postmortemMd(),"Postmortem copied — paste it anywhere"); });
  $("copySummaryBtn").addEventListener("click",function(){
    var m=matches[selected];
    var text=m?("OpsRCA summary — "+$("severity").value+" "+m.rule.title+" ("+m.score+"% pattern confidence)\n"+
      "Top cause: "+m.rule.causes[0].label+" ("+m.rule.causes[0].pct+"%)\n"+
      "Mitigate: "+m.rule.mitigation[0]+"\n"+
      "First command: "+m.rule.commands[0])
      :"OpsRCA: no pattern matched yet — run an analysis first.";
    copyText(text,"RCA summary copied");
  });
  $("downloadMdBtn").addEventListener("click",function(){
    var blob=new Blob([postmortemMd()],{type:"text/markdown"});
    var a=document.createElement("a");
    a.href=URL.createObjectURL(blob);
    a.download="opsrca-postmortem-"+new Date().toISOString().slice(0,10)+".md";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(a.href); },2000);
    toast("Postmortem downloaded");
  });

  Array.prototype.forEach.call(document.querySelectorAll(".plan-btn"),function(b){
    b.addEventListener("click",function(){
      $("wlPlan").value=b.getAttribute("data-plan");
      document.getElementById("demo").scrollIntoView({behavior:"smooth"});
      toast("Plan selected — add your details to join");
    });
  });

  /* ---------- Init: preload VM sample so the demo is alive on open ---------- */
  renderTimeline();
  loadSample(0,samplesEl.children[0]);
})();
