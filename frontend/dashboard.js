"use strict";
const el = id => document.getElementById(id);
const fmt = n => new Intl.NumberFormat().format(n);
const timeLabel = date => date.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"});
const showMs = n => n < 1 ? n.toFixed(1) + " ms" : Math.round(n) + " ms";
const state = {paused:false, running:false, samples:[], events:[], last:null};
const NS = "http://www.w3.org/2000/svg";

function uptimeFormat(s) {
  const d = Math.floor(s/86400), h = Math.floor(s/3600)%24, m = Math.floor(s/60)%60;
  return d ? d+"d "+h+"h" : h ? h+"h "+m+"m" : m ? m+"m "+(s%60)+"s" : s+"s";
}

function setText(id, value) { el(id).textContent = value; }
function setStatus(id, ok) {
  const node = el(id);
  node.textContent = ok ? "Healthy" : "Failed";
  node.className = "check " + (ok ? "good" : "bad");
}
function addEvent(message, level = "info") {
  state.events.unshift({message, level, time:new Date()});
  state.events = state.events.slice(0,6);
  el("eventList").replaceChildren(...state.events.map(event => {
    const row = document.createElement("div"); row.className = "event-row";
    const dot = document.createElement("span"); dot.className = "event-dot "+event.level;
    const copy = document.createElement("span"); copy.className = "event-copy"; copy.textContent = event.message;
    const time = document.createElement("span"); time.className = "event-time"; time.textContent = timeLabel(event.time);
    row.append(dot,copy,time); return row;
  }));
}

async function query(path, valid) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), 4500);
  const began = performance.now();
  try {
    const response = await fetch(path,{cache:"no-store",signal:controller.signal,headers:{Accept:"application/json"}});
    if (!response.ok) throw new Error("HTTP "+response.status);
    const data = await response.json();
    if (!valid(data)) throw new Error("Invalid API response");
    return {ok:true,data,ms:performance.now()-began};
  } catch(error) {
    return {ok:false,error:error.name==="AbortError"?"Request timed out":error.message};
  } finally {
    clearTimeout(timer);
  }
}

function svgNode(tag, attrs, parent, text) {
  const node = document.createElementNS(NS,tag);
  Object.entries(attrs).forEach(([key,value])=>node.setAttribute(key,value));
  if (text!==undefined) node.textContent=text;
  parent.append(node);
  return node;
}

function renderChart() {
  const svg = el("chart"), entries = state.samples;
  const values = entries.filter(s=>s.ms!==null).map(s=>s.ms);
  svg.replaceChildren();
  const max = Math.max(10, ...values);
  const scale = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max/(scale/2))*(scale/2);
  const left=56,right=624,yTop=15,bottom=207;
  const x = i => left+(right-left)*(entries.length===1?0.5:i/Math.max(1,entries.length-1));
  const y = ms => bottom-(bottom-yTop)*ms/top;
  for(let i=0;i<=4;i++){
    const val=top*i/4, py=y(val);
    svgNode("line",{x1:left,y1:py,x2:right,y2:py,stroke:"#29394e","stroke-dasharray":"4 5"},svg);
    svgNode("text",{x:left-10,y:py+4,"text-anchor":"end",fill:"#859ab3","font-size":"12"},svg,String(Math.round(val*10)/10));
  }
  if(entries.length){
    [0, ...(entries.length>2?[Math.floor((entries.length-1)/2)]:[]), ...(entries.length>1?[entries.length-1]:[])].forEach(i=>{
      svgNode("text",{x:x(i),y:233,"text-anchor":i===0&&entries.length>1?"start":i===entries.length-1&&entries.length>1?"end":"middle",fill:"#859ab3","font-size":"11"},svg,timeLabel(entries[i].time));
    });
  }
  let line="", previous=false;
  entries.forEach((s,i)=>{
    if(s.ms===null){previous=false;return;}
    line+=(previous?" L":" M")+x(i)+" "+y(s.ms);
    previous=true;
  });
  if(line) svgNode("path",{d:line,fill:"none",stroke:"#41deba","stroke-width":"2.5","stroke-linejoin":"round","stroke-linecap":"round"},svg);
  entries.forEach((s,i)=>{
    if(s.ms!==null){
      const c=svgNode("circle",{cx:x(i),cy:y(s.ms),r:entries.length===1||i===entries.length-1?4:2.4,fill:"#41deba"},svg);
      svgNode("title",{},c,timeLabel(s.time)+" · "+showMs(s.ms));
    }else{
      const px=x(i);
      const marker=svgNode("path",{d:"M"+(px-3)+" "+(bottom-3)+" l6 6 m-6 0 l6 -6",stroke:"#fc898a","stroke-width":"2"},svg);
      svgNode("title",{},marker,timeLabel(s.time)+" · failed check");
    }
  });
  el("chartEmpty").hidden=values.length>0;
  el("chartEmpty").textContent=entries.length?"No successful latency samples yet":"Waiting for measured samples…";
  svg.setAttribute("aria-label",values.length?values.length+" successful latency samples, latest "+showMs(values[values.length-1]):"No successful latency samples");
  setText("minimum",values.length?showMs(Math.min(...values)):"—");
  setText("average",values.length?showMs(values.reduce((a,b)=>a+b,0)/values.length):"—");
  setText("maximum",values.length?showMs(Math.max(...values)):"—");
  setText("sampleCount",values.length);
}

function validStatus(d) {
  return d && d.status==="operational" && Number.isInteger(d.uptime_seconds) && d.uptime_seconds>=0 &&
    Number.isInteger(d.completed_requests) && d.completed_requests>=0 && typeof d.version==="string" &&
    typeof d.instance==="string" && Number.isFinite(Date.parse(d.started_at));
}
async function refresh(manual=false) {
  if(state.running) return;
  state.running=true;
  el("refresh").disabled=true;
  try {
    const [api,health,ready]=await Promise.all([
      query("/api/status",validStatus),
      query("/api/health",d=>d?.status==="healthy"),
      query("/api/ready",d=>d?.status==="ready")
    ]);
    const results=[api,health,ready], passed=results.filter(r=>r.ok).length;
    const status=passed===3?"good":passed===0?"bad":"warn";
    const title=status==="good"?"All service checks passed":status==="bad"?"Backend unavailable":"Service is degraded";
    const detail=status==="good"?"API, liveness and readiness responded successfully.":status==="bad"?"No backend check responded successfully. Investigate the deployment.":passed+" of 3 backend checks passed. Investigate failed endpoints.";
    el("hero").className="hero status-"+status;
    setText("headline",title);setText("statusDetail",detail);
    el("connection").className="pill "+status;
    el("connection").replaceChildren(Object.assign(document.createElement("span"),{className:"dot"}),document.createTextNode(status==="good"?" Operational":status==="bad"?" Unavailable":" Degraded"));
    setText("lastProbe",timeLabel(new Date()));
    setText("uptime",api.ok?uptimeFormat(api.data.uptime_seconds):"—");
    const latency=el("latency");latency.replaceChildren(document.createTextNode(api.ok?(api.ms<1?api.ms.toFixed(1):String(Math.round(api.ms))):"—"));
    if(api.ok){const unit=document.createElement("small");unit.textContent=" ms";latency.append(unit);}
    setText("requests",api.ok?fmt(api.data.completed_requests):"—");
    const checks=el("checks");checks.replaceChildren(document.createTextNode(String(passed)));const total=document.createElement("small");total.textContent=" / 3";checks.append(total);
    setText("version",api.ok?api.data.version:"—");setText("instance",api.ok?api.data.instance:"—");
    setText("started",api.ok?new Date(api.data.started_at).toLocaleString():"—");
    setStatus("checkApi",api.ok);setStatus("checkHealth",health.ok);setStatus("checkReady",ready.ok);
    state.samples.push({ms:api.ok?api.ms:null,time:new Date()});state.samples=state.samples.slice(-40);
    renderChart();
    const signature=results.map(r=>r.ok?"1":"0").join("");
    if(state.last!==signature||manual){
      addEvent((manual?"Manual refresh · ":"")+title+(api.ok?" · "+showMs(api.ms):" · "+api.error),status==="good"?"success":status==="bad"?"error":"warning");
    }
    state.last=signature;
  } finally {
    state.running=false;el("refresh").disabled=false;
  }
}

el("refresh").addEventListener("click",()=>refresh(true));
el("pause").addEventListener("click",()=>{
  state.paused=!state.paused;
  el("pause").setAttribute("aria-pressed",String(state.paused));
  setText("pause",state.paused?"Resume auto-refresh":"Pause auto-refresh");
  setText("refreshMode",state.paused?"Automatic checks paused":"Automatic check every 5s");
  addEvent(state.paused?"Auto-refresh paused":"Auto-refresh resumed");
  if(!state.paused) refresh();
});
el("ping").addEventListener("click",async()=>{
  el("ping").disabled=true;setText("pingResult","Sending request…");
  try{
    const result=await query("/api/ping",d=>d?.status==="ok");
    const message=result.ok?"Test request succeeded in "+showMs(result.ms):"Test request failed · "+result.error;
    setText("pingResult",timeLabel(new Date())+" · "+message);
    addEvent(message,result.ok?"success":"error");
    if(!state.paused) refresh();
  }finally{el("ping").disabled=false;}
});
document.querySelectorAll(".navlink").forEach(link=>link.addEventListener("click",()=>{
  document.querySelectorAll(".navlink").forEach(item=>item.classList.toggle("selected",item===link));
}));
function clock(){setText("clock",new Date().toLocaleDateString([], {month:"short",day:"numeric"})+" · "+timeLabel(new Date()));}
clock();setInterval(clock,1000);
renderChart();refresh();setInterval(()=>{if(!state.paused)refresh();},5000);
