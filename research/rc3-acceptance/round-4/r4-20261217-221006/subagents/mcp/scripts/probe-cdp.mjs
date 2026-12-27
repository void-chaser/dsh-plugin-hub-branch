const t=await (await fetch('http://127.0.0.1:9212/json')).json();
const ws=new WebSocket(t[0].webSocketDebuggerUrl);
await new Promise(r=>ws.addEventListener('open',r));
let id=1; const pending=new Map(); ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id&&pending.has(m.id)){pending.get(m.id)(m); pending.delete(m.id);}});
function send(method,params={}){ return new Promise(res=>{ const my=id++; pending.set(my,res); ws.send(JSON.stringify({id:my,method,params})); setTimeout(()=>res({timeout:true}),5000); }); }
const r=await send('Runtime.evaluate',{expression:'JSON.stringify({t:document.title, len:document.body.innerText.length, head:document.body.innerText.slice(0,300), dialog: !!document.querySelector("[role=dialog]")})',returnByValue:true, timeout:4000});
console.log(JSON.stringify(r).slice(0,1500)); ws.close();