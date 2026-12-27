// usage slot: loopback-only webhook receiver for Provider Usage report push acceptance.
// argv: node usage-report-receiver.mjs <port> <logPath>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const port=Number(process.argv[2]); const logPath=process.argv[3]; fs.mkdirSync(path.dirname(logPath),{recursive:true});
let seq=0; function log(o){ fs.appendFileSync(logPath, JSON.stringify({at:new Date().toISOString(),...o})+'\n'); }
const server=http.createServer(async (req,res)=>{ let body=''; for await (const c of req) body+=c; seq++;
  if(req.method==='GET' && req.url==='/health'){ res.writeHead(200,{'content-type':'application/json'}); res.end(JSON.stringify({ok:true,seq})); return; }
  let json=null; try{json=JSON.parse(body);}catch{}
  const rec={seq,method:req.method,url:req.url,contentType:req.headers['content-type']||null,bodyLength:body.length,json,raw:json?undefined:body.slice(0,1000)};
  log({kind:'hit',...rec});
  res.writeHead(200,{'content-type':'application/json'}); res.end(JSON.stringify({ok:true,received:seq}));
});
server.listen(port,'127.0.0.1',()=>log({kind:'listening',port}));