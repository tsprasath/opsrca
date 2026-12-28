# Incident patterns (37)

The browser engine matches your input against these patterns, ranks the likely causes and returns mitigation, commands and prevention steps.

## Kubernetes workloads
- CrashLoopBackOff, container restarting
- OOMKilled, memory limit exceeded
- ImagePullBackOff / ErrImagePull
- Readiness / liveness probe failure
- Pod evicted / node pressure
- Deployment rollout stuck
- Deployment rollout stuck / readiness failing
- Pod / namespace stuck Terminating
- CronJob / batch job failed or missed
- HPA maxed out / autoscaling ceiling
- CPU throttling / limits too low

## Scheduling, nodes and storage
- Pod Pending / unschedulable
- FailedScheduling: nodeAffinity / nodeSelector mismatch
- Node NotReady / kubelet down
- NodeUnderDiskPressure, pods evicted, node tainted
- PersistentVolumeClaim Pending
- PVC Pending / volume attach failure
- Disk full / disk pressure
- VM CPU and memory saturation

## Networking and edge
- DNS resolution failure
- TLS / certificate failure
- Connection refused / timeout
- 502 / 503 / 504 gateway errors
- Service has no endpoints
- Ingress 502/503 backend error
- Load balancer health check failing

## Delivery and infrastructure as code
- Terraform state lock
- Helm release failed / rollback needed
- CI/CD pipeline failure
- Argo CD sync failed / OutOfSync

## Data, messaging and limits
- Database connection pool exhausted
- Database slow queries / lock wait
- Kafka consumer lag growing
- Redis memory full / evictions
- API 429 rate limiting
- Cloud quota / rate limit exceeded
- Permission / IAM denied

## Chatbot-only coverage
The Rust chatbot has additional rules for OpenShift (Route 503, SCC denials, degraded operators, failed builds), OCI Vault rotation, OCI Zero Trust and ZPR, Terraform drift, Helm render errors and GitOps secrets.
