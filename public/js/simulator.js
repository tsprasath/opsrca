(function(){
var labs=[
{id:'crashloop',title:'1 · CrashLoopBackOff + OOMKilled',desc:'payments-api keeps restarting after release. Find why and fix memory.',pod:'payments-api',tasks:['Identify OOMKilled / exit 137','Raise memory limit (kubectl set resources)','Verify pod Running'],hint:'kubectl describe pod payments-api, then logs --previous. Fix: kubectl set resources deployment/payments-api --limits=memory=1Gi',
out:{'get pods':'NAME            READY  STATUS            RESTARTS  AGE\npayments-api    0/1    CrashLoopBackOff  14        38m\ncheckout-web    1/1    Running           0         2d',
'describe pod':'Name: payments-api\nLast State: Terminated\n  Reason: OOMKilled\n  Exit Code: 137\nLimits: memory 512Mi\nEvents: Warning BackOff restarting failed container',
'logs':'java.lang.OutOfMemoryError: Java heap space\nStarted payments-api v2.14.0\nGC overhead limit exceeded',
'top pod':'NAME          CPU(cores)  MEMORY(bytes)\npayments-api  420m        511Mi / 512Mi'}},
{id:'imagepull',title:'2 · ImagePullBackOff',desc:'checkout-web cannot pull new image after CI deploy.',pod:'checkout-web',tasks:['Identify manifest unknown','Fix image tag (kubectl set image)','Verify pod Running'],hint:'describe pod shows manifest unknown. Fix: kubectl set image deployment/checkout-web checkout-web=registry.example.com/checkout-web:v3.2.0',
out:{'get pods':'NAME          READY  STATUS            RESTARTS  AGE\ncheckout-web  0/1    ImagePullBackOff  0         12m',
'describe pod':'Failed to pull image "registry.example.com/checkout-web:v3.2.1": manifest unknown\nErrImagePull: rpc error: code = NotFound',
'logs':'Error from server: container is waiting to start: ImagePullBackOff'}},
{id:'pending',title:'3 · Pod Pending + HPA maxed',desc:'checkout-api Pending during sale, HPA at ceiling.',pod:'checkout-api',tasks:['Identify FailedScheduling / Insufficient cpu','Scale deployment or node capacity (kubectl scale)','Verify HPA / pods'],hint:'describe pod, get hpa. Fix path: kubectl scale deployment/checkout-api --replicas=24 and raise HPA max in real cluster.',
out:{'get pods':'NAME          READY  STATUS   RESTARTS  AGE\ncheckout-api  0/1    Pending  0         22m',
'describe pod':'Warning FailedScheduling 0/6 nodes are available: 6 Insufficient cpu.',
'get hpa':'NAME          REFERENCE              TARGETS   MIN  MAX  REPLICAS\ncheckout-api  Deployment/checkout    182%/70%  4    20   20',
'logs':'No logs: pod not scheduled yet.'}},
{id:'dns',title:'4 · DNS resolution failure',desc:'orders cannot resolve payments service.',pod:'orders',tasks:['Test DNS (nslookup)','Identify CoreDNS / NetworkPolicy','Fix policy (kubectl apply)'],hint:'nslookup payments, get pods -n kube-system, describe networkpolicy. Fix: kubectl apply -f allow-dns.yaml',
out:{'get pods':'NAME    READY  STATUS   RESTARTS  AGE\norders  1/1    Running  3         1h',
'describe pod':'Events: Warning DNSConfigForming; app log: dial tcp: lookup payments: no such host',
'logs':'ERROR dial tcp: lookup payments.prod.svc.cluster.local: no such host\nRetry 5 failed',
'nslookup':'Server: 10.96.0.10\n** server can\'t find payments: NXDOMAIN'}},
{id:'pvc',title:'5 · PVC Pending / Multi-Attach',desc:'db pod stuck, volume attached to dead node.',pod:'db-0',tasks:['Identify PVC Pending / Multi-Attach','Check volume attachment (describe pvc)','Fix attachment (kubectl delete pod / apply)'],hint:'describe pvc data-db-0. Confirm old node gone, then kubectl delete pod db-0 --force in drill.',
out:{'get pods':'NAME  READY  STATUS   RESTARTS  AGE\ndb-0  0/1    Pending  0         18m',
'describe pvc':'Status: Pending\nWarning FailedAttachVolume Multi-Attach error: volume is already attached to node worker-2',
'describe pod':'Warning FailedAttachVolume: Multi-Attach error for volume pvc-123',
'logs':'No logs: volume not mounted.'}},
{id:'argocd',title:'6 · Argo CD OutOfSync',desc:'payments release not reaching prod, sync failing.',pod:'payments',tasks:['Check Argo CD app status','Identify RBAC forbidden','Fix in Git / resync (argocd app sync)'],hint:'argocd app get payments. Fix RBAC in Git, then argocd app sync payments.',
out:{'get pods':'NAME      READY  STATUS   RESTARTS  AGE\npayments  1/1    Running  0         3d  (old version v4.0)',
'argocd app get':'Name: payments\nSync Status: OutOfSync\nHealth: Degraded\nSyncError: deployments.apps "payments" is forbidden: argocd cannot patch resource',
'logs':'argocd-application-controller: permission denied patching deployment/payments'}}
,{id:'tf-lock-lab',title:'7 · Terraform state lock',desc:'CI apply stuck: state locked by old runner. Resolve safely.',pod:'infra-prod',tasks:['Identify lock ID / who holds it','Verify no apply running, force-unlock','Verify plan clean'],hint:'terraform plan shows Lock Info. Check CI first, then: terraform force-unlock <LOCK_ID>. Verify: terraform plan',
out:{'terraform plan':'Error: Error acquiring the state lock\nLock Info:\n  ID: 8f3a2c1e-44b2-9d77\n  Path: prod/terraform.tfstate\n  Operation: OperationTypeApply\n  Who: ci-runner@gitlab\n  Created: 2026-12-28 09:12 IST',
'get pods':'NAME          READY  STATUS   RESTARTS  AGE\nci-runner-7   0/1    Error    0         2h  (old apply runner, dead)',
'logs':'gitlab-ci: runner lost connection during apply, job cancelled'}},
{id:'tf-drift',title:'8 · Terraform drift in prod',desc:'Someone changed OCI NSG manually. Plan wants to revert live traffic rule.',pod:'oci-nsg',tasks:['Read plan diff carefully','Identify manual change / drift','Import or codify fix (terraform apply)'],hint:'terraform plan -refresh-only, read diff. Codify the good manual change in code, then terraform apply. Never blind-apply drift revert on prod.',
out:{'terraform plan':'-/+ oci_core_network_security_group_rule.allow_lb will be replaced\n  ~ source: "10.0.1.0/24" -> "0.0.0.0/0"  # manual change in console\nPlan: 1 to add, 0 to change, 1 to destroy.\nWARNING: destroying this rule will cut LB health checks.',
'logs':'OCI audit: NSG rule modified manually by console user yesterday 18:40 IST'}},
{id:'tf-apply-fail',title:'9 · Terraform apply failed — quota',desc:'OKE node pool scale failed mid-apply. Partial state, prod half-changed.',pod:'oke-nodepool',tasks:['Identify quota error','Check partial state (terraform state list)','Fix quota/shape and re-apply'],hint:'terraform apply error: LimitExceeded. Check state list, request quota or smaller shape, then terraform apply again.',
out:{'terraform apply':'Error: 400-LimitExceeded, Shape VM.Standard.E5.Flex OCPU limit exceeded in AD-1\nNode pool partially updated: 4/6 nodes created.',
'terraform state list':'oci_containerengine_node_pool.prod\noci_core_subnet.oke_nodes\noci_core_network_security_group.oke',
'logs':'OCI limits: E5 OCPU used 48/50 in compartment prod'}},
{id:'argo-drift',title:'10 · Argo CD drift — manual kubectl edit',desc:'Prod deployment edited by hand, Argo CD OutOfSync, self-heal fighting on-call.',pod:'checkout',tasks:['Check Argo CD diff','Identify manual edit vs Git','Codify in Git and sync (argocd app sync)'],hint:'argocd app diff checkout. Put the hotfix into Git values, then argocd app sync checkout.',
out:{'argocd app get':'Name: checkout\nSync Status: OutOfSync\nHealth: Healthy\nDiff: spec.replicas 6 (live) vs 3 (git); image v2.9.1-hotfix (live) vs v2.9.0 (git)',
'get pods':'NAME        READY  STATUS   RESTARTS  AGE\ncheckout    6/6    Running  0         45m  (manual scale during incident)',
'logs':'kubectl audit: deployment/checkout scaled manually by on-call during P1'}},
{id:'helm-values',title:'11 · Helm/GitOps values break deploy',desc:'Argo CD sync fails: Helm template error after values change.',pod:'api',tasks:['Read template error','Render locally (helm template)','Fix values in Git and sync'],hint:'argocd app get api shows template error. helm template to reproduce, fix values.yaml indentation/type, argocd app sync api.',
out:{'argocd app get':'SyncError: failed to render helm chart: template: api/templates/deployment.yaml:24: nil pointer evaluating interface {}.image.tag\nValues: image: "api:v1.4"  (string, expected map)',
'helm template':'Error: template: api/templates/deployment.yaml:24: nil pointer evaluating interface {}.image.tag',
'logs':'Last commit changed values.yaml image from map to string'}},
{id:'gitops-secret',title:'12 · GitOps secret not decrypting',desc:'SealedSecret/ESO failing, pods stuck CreateContainerConfigError.',pod:'payments',tasks:['Identify secret error','Check SealedSecret / ExternalSecret status','Rotate/fix secret and sync'],hint:'describe pod shows secret not found. kubectl get externalsecret, fix vault path/role, argocd app sync payments.',
out:{'get pods':'NAME      READY  STATUS                       RESTARTS  AGE\npayments  0/1    CreateContainerConfigError   0         26m',
'describe pod':'Error: secret "payments-db" not found\nExternalSecret payments-db: SecretSyncedError, vault path secret/prod/payments: permission denied',
'logs':'external-secrets: failed to get secret from vault: 403 permission denied'}}
,{id:'zpr-block',title:'13 · OCI ZPR blocking app→DB',desc:'After zero-trust rollout, app cannot reach DB. NSG looks correct.',pod:'payments',tasks:['Identify ZPR deny (not NSG)','Check security attributes on VNIC','Fix ZPR policy intent (apply)'],hint:'Logs show connection timeout, NSG allows 1521. ZPR attribute app missing on OKE node VNIC. Fix: add security attribute, then kubectl apply -f zpr-policy.yaml in drill.',
out:{'get pods':'NAME      READY  STATUS   RESTARTS  AGE\npayments  1/1    Running  2         1h',
'logs':'ERROR ORA-12170 TNS connect timeout to db.prod:1521\nNSG check: ingress 1521 from app NSG = ALLOW\nVCN Flow Log: REJECT src=10.0.2.15 dst=10.0.3.20:1521 (ZPR policy deny: missing attribute app)',
'describe pod':'Node: oke-node-3, VNIC security attributes: network (app attribute missing after node pool replacement)'}},
{id:'cloud-guard',title:'14 · Cloud Guard: public bucket alert',desc:'Critical Cloud Guard problem: Object Storage bucket made public.',pod:'bucket-prod',tasks:['Identify public bucket exposure','Remove public access (apply fix)','Verify Cloud Guard resolved'],hint:'Cloud Guard detector: bucket public. Fix: oci os bucket update --public-access-type NoPublicAccess (apply in drill), then check problem resolved.',
out:{'logs':'Cloud Guard Problem: CRITICAL - Bucket "customer-docs" is publicly accessible\nDetector: OCI Object Storage bucket public\nCreated by: console user, 12 min ago\nSecurity Zone recipe should have blocked this compartment',
'get pods':'No pods: this is an OCI tenancy incident. Check Cloud Guard + Audit logs.'}},
{id:'bastion-mfa',title:'15 · Admin access without MFA',desc:'Audit shows console login without MFA from unusual region.',pod:'iam-admin',tasks:['Identify risky login in audit','Revoke sessions / enforce MFA (apply)','Verify IAM policy'],hint:'Audit log: login success, MFA=false, region unusual. Revoke sessions, enforce MFA in IAM Domain sign-on policy (apply in drill).',
out:{'logs':'OCI Audit: ConsoleLogin SUCCESS user=admin@example.com mfa=false source=185.x.x.x region=eu-frankfurt (usual: ap-mumbai)\nFollowed by: CreateApiKey, ListBuckets',
'get pods':'No pods: identity incident. Contain first, investigate second.'}}
,{id:'openshift-route',title:'16 · OpenShift Route 503',desc:'Route returns 503, pods Running. HAProxy/router cannot reach service.',pod:'web',tasks:['Check Route + Service endpoints (oc get route)','Identify selector/port mismatch','Fix Route/Service (oc apply)'],hint:'oc get route web, oc get endpoints web, oc describe route web. Fix service selector/targetPort, then oc apply -f route.yaml in drill.',
out:{'get pods':'NAME   READY  STATUS   RESTARTS  AGE\nweb    2/2    Running  0         1h',
'oc get route':'NAME  HOST/PORT              PATH  SERVICES  PORT  TERMINATION\nweb   web.apps.example.com         web       web   edge\nEndpoints: <none>  (service selector app=web-v2, pods labelled app=web)',
'logs':'HAProxy: backend web has no server available, 503 Service Unavailable'}},
{id:'openshift-scc',title:'17 · OpenShift SCC permission denied',desc:'Pod cannot start: SCC forbids runAsUser / privileged container.',pod:'agent',tasks:['Identify SCC denial in events','Check service account SCC (oc adm policy)','Fix SCC binding / securityContext (apply)'],hint:'oc describe pod agent shows SCC error. Use restricted-v2 compatible securityContext, or oc adm policy add-scc-to-user with approval. Fix in Git, oc apply.',
out:{'get pods':'NAME   READY  STATUS              RESTARTS  AGE\nagent  0/1    CreateContainerError 0         14m',
'describe pod':'Warning Failed: container has runAsUser 0 which is outside the range allowed by SCC restricted-v2\nError: container has runAsNonRoot and image will run as root',
'logs':'kubelet: CreateContainerError, SCC validation failed'}},
{id:'openshift-operator',title:'18 · OpenShift Operator degraded',desc:'ClusterOperator degraded, marketplace/operator upgrade stuck.',pod:'operator',tasks:['Check ClusterOperator status (oc get co)','Identify CSV / InstallPlan failure','Fix subscription/approval (apply)'],hint:'oc get co, oc get csv -n openshift-operators, oc describe installplan. Approve InstallPlan or fix catalog source, then oc apply subscription fix.',
out:{'oc get co':'NAME        VERSION  AVAILABLE  PROGRESSING  DEGRADED\nmonitoring  4.16     True       False        True\nMessage: PrometheusOperatorDegraded: failed to reconcile',
'logs':'OLM: InstallPlan pending manual approval, CSV stuck Installing\nCatalogSource marketplace: connection timeout to registry.redhat.io',
'get pods':'NAME                         READY  STATUS   RESTARTS  AGE\nprometheus-operator-abc      0/1    Pending  0         32m'}},
{id:'openshift-build',title:'19 · OpenShift BuildConfig failed',desc:'S2I/Docker build failing, ImageStream not updated, deploy stuck old version.',pod:'api-build',tasks:['Check build logs (oc logs build)','Identify Dockerfile/S2I error','Fix source and start build (oc start-build)'],hint:'oc get builds, oc logs build/api-12. Fix Dockerfile base image/auth, then oc start-build api.',
out:{'oc get builds':'NAME      TYPE     FROM     STATUS    STARTED        DURATION\napi-12    Docker   Git      Failed    9 minutes ago  1m12s',
'logs':'STEP 3/8: FROM registry.redhat.io/ubi9/nodejs-20\nError: initializing source docker://registry.redhat.io/ubi9/nodejs-20: unauthorized: access to the requested resource is not authorized\nBuild failed: pull secret missing in namespace',
'get pods':'NAME   READY  STATUS   RESTARTS  AGE\napi    1/1    Running  0         3d  (old image)'}}
,{id:'vault-rotation',title:'20 · OCI Vault rotation not reflecting',desc:'DB password rotated in Vault, app still using old value, login failing.',pod:'payments',tasks:['Identify env-var snapshot problem','Check mounted secret file checksum','Fix to CSI file mount + reload (apply)'],hint:'Env vars never update in running pod. Use CSI mounted file /mnt/secrets with rotation + app watch. Fix: kubectl apply -f secretproviderclass.yaml and rollout.',
out:{'get pods':'NAME      READY  STATUS   RESTARTS  AGE\npayments  1/1    Running  0         6d',
'logs':'DB login failed: password authentication failed\nSecret source: env var DB_PASSWORD from k8s Secret (pod started 6d ago)\nVault secret prod-payments-db-password: Current version 7 (rotated 20m ago), Previous version 6',
'describe pod':'Environment: DB_PASSWORD from secret payments-db (snapshot at pod start)\nNo CSI volume mount found'}}
,{id:'disk-pressure',title:'21 · NodeUnderDiskPressure evictions',desc:'Node tainted DiskPressure, pods Evicted ephemeral-storage.',pod:'payments',tasks:['Check node DiskPressure condition','Find nodefs vs imagefs culprit (df)','Prune images / truncate log (crictl)'],hint:'df -hT first. Images: crictl rmi --prune. Logs: truncate in-place, never rm. Then ephemeral-storage limits.',
out:{'get pods':'NAME      READY  STATUS   RESTARTS  AGE\npayments  0/1    Evicted  0         2h\nThe node was low on resource: ephemeral-storage',
'describe node':'Conditions: DiskPressure True KubeletHasDiskPressure\nTaints: node.kubernetes.io/disk-pressure:NoSchedule',
'df -h':'Filesystem  Size Used Avail Use% Mounted\n/dev/sda1   100G  93G  7G    93%  /\n/var/log/pods 41G, containerd images 38G'}}
,{id:'pod-terminating',title:'22 · Pod stuck Terminating',desc:'Pod Terminating 45m, finalizer blocking.',pod:'payments',tasks:['Check finalizers','Identify owner','Patch finalizer (apply)'],hint:'get pod -o yaml finalizers. Fix owner first, force patch only approved.',out:{'get pods':'payments 1/1 Terminating 0 45m','describe pod':'DeletionTimestamp set, finalizers: [cleanup.example.com/finalizer], owner operator down'}}
,{id:'no-endpoints',title:'23 · Service no endpoints',desc:'Service exists, endpoints none, connection refused.',pod:'payments',tasks:['Check endpoints','Compare selector labels','Fix labels (apply)'],hint:'describe svc selector vs get pods --show-labels.',out:{'get pods':'payments 1/1 Running app=payments-v2','describe svc':'Selector app=payments, Endpoints: <none>'}}
,{id:'ingress-502',title:'24 · Ingress 502 backend',desc:'Ingress 502, backend pods not ready.',pod:'payments',tasks:['Check ingress','Check endpoints','Fix readiness (apply)'],hint:'Ingress -> service -> endpoints -> readiness.',out:{'get pods':'payments 0/1 Running readiness probe failed','logs':'ingress upstream connect error, no live upstreams'}}
,{id:'pvc-pending',title:'25 · PVC Pending',desc:'PVC Pending, StorageClass not found.',pod:'payments',tasks:['Describe PVC','Check StorageClass','Fix class (apply)'],hint:'describe pvc events tell exact reason.',out:{'get pods':'payments 0/1 Pending','describe pod':'PVC payments-data Pending, storageclass oci-bv not found'}}
,{id:'rollout-stuck',title:'26 · Rollout stuck readiness',desc:'Deployment rollout stuck, new pod readiness 404.',pod:'payments',tasks:['Rollout status','Check probe logs','Rollback/fix probe (apply)'],hint:'rollout status, describe new pod, logs.',out:{'get pods':'payments-new 0/1 Running, payments-old 1/1 Running','logs':'Readiness probe failed: HTTP 404 /healthz, app serves /health'}}






];
var cur=labs[0],done={},start=Date.now(),timer=null,score=0;
var term=document.getElementById('sim-term'),input=document.getElementById('sim-input');
function print(t){term.textContent+=t+'\n';term.scrollTop=term.scrollHeight;}
function tasks(){document.getElementById('sim-tasks').innerHTML='<b>Tasks</b><br>'+cur.tasks.map(function(t,i){return (done[i]?'✅ ':'⬜ ')+t}).join('<br>');}
function load(lab){cur=lab;done={};start=Date.now();document.getElementById('sim-title').textContent=lab.title;document.getElementById('sim-desc').textContent=lab.desc;term.textContent='';print('Lab started: '+lab.title);print(lab.desc);print('Type help for commands. Investigate, fix, then Check.');tasks();
document.querySelectorAll('#sim-labs button').forEach(function(b){b.style.outline=b.dataset.id===lab.id?'2px solid #38bdf8':'none'});}
labs.forEach(function(lab){var b=document.createElement('button');b.className='btn btn-ghost';b.textContent=lab.title;b.dataset.id=lab.id;b.onclick=function(){load(lab)};document.getElementById('sim-labs').appendChild(b);});
timer=setInterval(function(){var s=Math.floor((Date.now()-start)/1000);document.getElementById('sim-timer').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');},1000);
function mark(i){if(!done[i]){done[i]=true;score+=100;document.getElementById('sim-score').textContent=score;}tasks();}
function run(){
var cmd=input.value.trim();if(!cmd)return;print('student@opsrca $ '+cmd);input.value='';var c=cmd.toLowerCase();
if(c==='help'){print('Commands: kubectl get pods | describe pod <name> | logs <name> --previous | top pod | get hpa | describe pvc <name> | nslookup <svc> | argocd app get <app> | fix commands from hint | check');return;}
if(c==='check'){check();return;}
var matched=false;
Object.keys(cur.out).forEach(function(k){if(c.indexOf(k)>-1){print(cur.out[k]);matched=true;mark(0);}});
if(c.indexOf('set resources')>-1||c.indexOf('set image')>-1||c.indexOf('scale deployment')>-1||c.indexOf('apply -f')>-1||c.indexOf('delete pod')>-1||c.indexOf('argocd app sync')>-1||c.indexOf('force-unlock')>-1||c.indexOf('terraform apply')>-1||c.indexOf('oc apply')>-1||c.indexOf('oc start-build')>-1||c.indexOf('add-scc')>-1){print('✓ Fix applied in simulator. Now verify with kubectl get pods, then Check.');mark(1);matched=true;}
if(c.indexOf('get pods')>-1&&done[1]){print(cur.pod+'  1/1  Running  0  1m');mark(2);matched=true;}
if(!matched)print('Simulated cluster: command not recognised in this lab. Try help, or Hint.');
}
function check(){var n=Object.keys(done).length;if(n>=3){print('🎉 Lab complete: '+n+'/3 tasks pass. Debrief: evidence first, fix second, prevention alert always.');}else{print('Checker: '+n+'/3 tasks pass. Still failing: '+cur.tasks.filter(function(t,i){return !done[i]}).join('; '));}tasks();}
document.getElementById('sim-run').onclick=run;
document.getElementById('sim-check').onclick=check;
document.getElementById('sim-hint').onclick=function(){print('Hint: '+cur.hint);};
input.addEventListener('keydown',function(e){if(e.key==='Enter')run();});
load(labs[0]);
})();
