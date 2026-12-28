(function(){
var scenes=[
{label:'SCENE 1 · ALERT FIRES',title:'Production is paging you.',caption:'A real alert lands at 2 AM. No context, just pressure.',screen:'🔴 P1  payments-api\nCrashLoopBackOff · 14 restarts · 38m\nOOMKilled · exit code 137\nMemory 511Mi / 512Mi\nUser impact: checkout failing'},
{label:'SCENE 2 · PASTE INTO OPSRCA',title:'Paste the alert. Nothing uploads.',caption:'Logs stay in your browser · anonymous usage analytics only, never log content. Analysis starts instantly.',screen:'$ opsrca analyze alert.txt\n✓ Evidence lines extracted\n✓ 37 patterns matched\n✓ Commands generated\n🔒 Private by design'},
{label:'SCENE 3 · ROOT CAUSE RANKED',title:'Root cause in 30 seconds.',caption:'Evidence-ranked causes, not generic advice.',screen:'Ranked root causes\n88%  Memory leak / limit too low\n72%  Traffic spike after release\n64%  Undersized container\n\nMitigate: kubectl logs --previous\nFix: set resources memory=1Gi'},
{label:'SCENE 4 · CHATBOT + SIMULATOR',title:'Ask, practise, verify.',caption:'Rust chatbot answers instantly. Simulator drills build muscle memory.',screen:'💬 Ask OpsRCA: "Kafka lag growing"\n🤖 Per-partition lag → poison message?\n     DLQ + idempotent consumer\n\n🧪 Simulator: 26 labs · auto-checked'},
{label:'SCENE 5 · POSTMORTEM SHIPPED',title:'Close the loop while the details are fresh.',caption:'Timeline, blameless postmortem, prevention actions — exported.',screen:'✓ Postmortem draft ready (Markdown)\n✓ Timeline captured\n✓ Prevention: memory alert at 85%\n✓ Action owners assigned\n\nOpsRCA — free beta · opsrca.vercel.app'}
];
var i=0,playing=false,timer=null,prog=null;
var label=document.getElementById('demo-scene-label'),title=document.getElementById('demo-scene-title'),screen=document.getElementById('demo-screen'),cap=document.getElementById('demo-caption'),bar=document.getElementById('demo-progress'),btn=document.getElementById('demo-play');
function show(n){i=n;var sc=scenes[i];label.textContent=sc.label;title.textContent=sc.title;cap.textContent=sc.caption;screen.textContent='';var txt=sc.screen,pos=0;clearInterval(prog);var type=setInterval(function(){screen.textContent=txt.slice(0,++pos);if(pos>=txt.length)clearInterval(type);},9);
var start=Date.now();prog=setInterval(function(){var pct=((i+(Date.now()-start)/5200)/scenes.length)*100;bar.style.width=Math.min(100,pct)+'%';},100);}
function next(){if(i<scenes.length-1){show(i+1);}else{stop();btn.textContent='▶ Replay demo';bar.style.width='100%';}}
function stop(){playing=false;clearInterval(timer);clearInterval(prog);}
btn.onclick=function(){if(playing){stop();btn.textContent='▶ Play demo';return;}playing=true;btn.textContent='⏸ Pause';if(i>=scenes.length-1&&bar.style.width==='100%')show(0);else show(i);timer=setInterval(next,5200);};
document.getElementById('demo-restart').onclick=function(){stop();show(0);bar.style.width='0';btn.textContent='▶ Play demo';};
show(0);
// autoplay when visible
if('IntersectionObserver' in window){var seen=false;new IntersectionObserver(function(e){if(e[0].isIntersecting&&!seen){seen=true;btn.click();}},{threshold:.35}).observe(document.getElementById('product-demo'));}
})();
