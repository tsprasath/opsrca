window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};
function opsrcaTrack(event,data){
  try{ window.va('event',{name:event,data:data||{}}); }catch(e){}
}
document.addEventListener('DOMContentLoaded',function(){
  opsrcaTrack('page_view',{path:location.pathname});
  var ocSend=document.getElementById('oc-send');
  if(ocSend)ocSend.addEventListener('click',function(){opsrcaTrack('chatbot_question',{});});
  var simCheck=document.getElementById('sim-check');
  if(simCheck)simCheck.addEventListener('click',function(){opsrcaTrack('lab_check',{});});
  var simSel=document.getElementById('sim-labs');
  if(simSel)simSel.addEventListener('change',function(){opsrcaTrack('lab_start',{lab:simSel.value});});
  var demoPlay=document.getElementById('demo-play');
  if(demoPlay)demoPlay.addEventListener('click',function(){opsrcaTrack('demo_play',{});});
  var dl=document.getElementById('downloadMdBtn');
  if(dl)dl.addEventListener('click',function(){opsrcaTrack('postmortem_download',{});});
  var cp=document.getElementById('copyMdBtn');
  if(cp)cp.addEventListener('click',function(){opsrcaTrack('postmortem_copy',{});});

  var ab=document.getElementById('analyzeBtn');
  if(ab)ab.addEventListener('click',function(){opsrcaTrack('analyze_click',{});});
  document.querySelectorAll('.sample-btn').forEach(function(b){b.addEventListener('click',function(){opsrcaTrack('sample_click',{sample:b.textContent});});});
});
