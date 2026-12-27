import { spawn } from 'node:child_process';
const p = spawn(process.execPath, [process.argv[4]], { cwd: process.argv[2], env: { ...process.env, R4_ECHO_LOG: process.argv[3], R4_ECHO_MARKER: 'smoke' }, stdio: ['pipe','pipe','inherit'] });
let out = ''; p.stdout.on('data', d => { out += d; });
const send = o => p.stdin.write(JSON.stringify(o) + '\n');
send({jsonrpc:'2.0', id:1, method:'initialize', params:{protocolVersion:'2025-06-18', capabilities:{}, clientInfo:{name:'smoke',version:'1'}}});
send({jsonrpc:'2.0', method:'notifications/initialized'});
send({jsonrpc:'2.0', id:2, method:'tools/list', params:{}});
setTimeout(()=>send({jsonrpc:'2.0', id:3, method:'tools/call', params:{name:'echo', arguments:{message:'hi'}}}), 300);
setTimeout(()=>{ console.log(out.slice(0,1500)); p.kill(); }, 1000);