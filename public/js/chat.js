(function(){
var box=document.getElementById('oc-box'),msgs=document.getElementById('oc-msgs'),input=document.getElementById('oc-input');
function add(text,me){var d=document.createElement('div');d.style.cssText='white-space:pre-wrap;padding:10px 12px;border-radius:12px;max-width:88%;'+(me?'align-self:flex-end;background:#0369a1;color:#fff':'align-self:flex-start;background:#1e293b');d.textContent=text;msgs.appendChild(d);msgs.scrollTop=msgs.scrollHeight;return d;}
document.getElementById('oc-toggle').onclick=function(){var open=box.style.display!=='flex';box.style.display=open?'flex':'none';document.getElementById('oc-toggle').style.display=open?'none':'block';if(open&&!msgs.children.length)add('Hi, I am OpsRCA chatbot. Paste any alert/log and I will reply instantly with likely cause and exact checks.');};
async function send(){var text=input.value.trim();if(!text)return;add(text,true);input.value='';var wait=add('Analysing…');
try{var r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:text})});var j=await r.json();wait.textContent=j.reply||'No reply.';}
catch(e){wait.textContent='Chat engine unreachable. Use the RCA demo above, or retry in a minute.';}
msgs.scrollTop=msgs.scrollHeight;}
document.getElementById('oc-send').onclick=send;
input.addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}});
})();
