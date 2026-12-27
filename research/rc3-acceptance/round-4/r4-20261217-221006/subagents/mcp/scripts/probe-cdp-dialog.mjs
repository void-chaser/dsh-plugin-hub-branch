const t=await (await fetch('http://127.0.0.1:9212/json')).json();
const ws=new WebSocket(t[0].webSocketDebuggerUrl);
await new Promise(r=>ws.addEventListener('open',r));
let id=1; let dialog=null; const pending=new Map();
ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.method==='Page.javascriptDialogOpening'){ dialog=m.params; console.log('DIALOG EVENT', JSON.stringify(m.params).slice(0,1000)); } if(m.id&&pending.has(m.id)){pending.get(m.id)(m); pending.delete(m.id);}});
function send(method,params={}){ return new Promise(res=>{ const my=id++; pending.set(my,res); ws.send(JSON.stringify({id:my,method,params})); setTimeout(()=>res({timeout:true}),4000); }); }
await send('Page.enable');
const r=await send('Runtime.evaluate',{expression:'1+1',returnByValue:true});
console.log('eval', JSON.stringify(r).slice(0,500), 'dialogSeen', !!dialog);
if(dialog){ const h=await send('Page.handleJavaScriptDialog',{accept:true}); console.log('handled', JSON.stringify(h).slice(0,300)); }
await new Promise(r=>setTimeout(r,500));
const r2=await send('Runtime.evaluate',{expression:'JSON.stringify({t:document.title, head:document.body.innerText.slice(0,200)})',returnByValue:true});
console.log('after', JSON.stringify(r2).slice(0,1000)); ws.close();