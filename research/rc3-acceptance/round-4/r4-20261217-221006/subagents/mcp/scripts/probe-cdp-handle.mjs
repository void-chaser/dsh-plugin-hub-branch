const t=await (await fetch('http://127.0.0.1:9212/json')).json();
const ws=new WebSocket(t[0].webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r));
let id=1; const pending=new Map(); ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.method==='Page.javascriptDialogOpening') console.log('EVENT',JSON.stringify(m.params).slice(0,500)); if(m.id&&pending.has(m.id)){pending.get(m.id)(m); pending.delete(m.id);}});
function send(method,params={}){ return new Promise(res=>{ const my=id++; pending.set(my,res); ws.send(JSON.stringify({id:my,method,params})); setTimeout(()=>res({timeout:true}),4000); }); }
const h=await send('Page.handleJavaScriptDialog',{accept:true}); console.log('handleDirect', JSON.stringify(h).slice(0,400));
const r=await send('Runtime.evaluate',{expression:'JSON.stringify({title:document.title,head:document.body.innerText.slice(0,200)})',returnByValue:true}); console.log('eval', JSON.stringify(r).slice(0,800));
ws.close();