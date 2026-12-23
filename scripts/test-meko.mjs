// Meko proxy + MemoryStore helpers (no network, no keys)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../app.js');
let pass=0, fail=0;
const check=(n,c)=>{ c?pass++:fail++; console.log(c?'PASS':'FAIL',n); };
const call=A.mekoToolCall('memory_add',{text:'x',agent_id:'solwatch'});
check('tool call shape', call.method==='tools/call' && call.params.name==='memory_add' && call.params.arguments.text==='x');
check('parse ok', A.parseMekoResult({result:{content:[{type:'text',text:'saved'}]}}).text==='saved');
check('parse not-configured error', /not configured/.test(A.parseMekoResult({error:{message:'Meko proxy not configured'}}).error));
check('parse tool error', !A.parseMekoResult({result:{isError:true}}).ok);

// Worker route behaviour with mocked fetch
const worker=(await import('../proxy/worker.js')).default;
const req=(path,body,origin='https://solwatch.pages.dev')=>new Request('https://proxy'+path,
  {method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
let r=await worker.fetch(req('/meko',call),{});
check('meko no secret -> not configured', r.status===500 && /not configured/.test(await r.text()));
r=await worker.fetch(req('/meko',A.mekoToolCall('memory_delete_all',{})),{MEKO_API_KEY:'test'});
check('meko tool allowlist blocks delete', r.status===403);
r=await worker.fetch(req('/meko',call,'https://evil.example'),{MEKO_API_KEY:'test'});
check('meko origin allowlist', r.status===403);
let seen=[];
globalThis.fetch=async(url,opts)=>{ seen.push([url,opts]);
  if(seen.length===1) return new Response('{}',{headers:{'Mcp-Session-Id':'s1'}});
  return new Response(JSON.stringify({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text:'ok'}]}}),
    {headers:{'Content-Type':'application/json'}}); };
r=await worker.fetch(req('/meko',call),{MEKO_API_KEY:'test-key'});
const body=await r.text();
check('meko forwards tools/call with bearer+session', r.status===200 && /ok/.test(body) &&
  seen.at(-1)[0]==='https://mcp.mekodata.ai/mcp' &&
  seen.at(-1)[1].headers.Authorization==='Bearer test-key' &&
  seen.at(-1)[1].headers['User-Agent']==='meko-mcp-installer/1.0' &&
  seen.every(([,o])=>o.headers['User-Agent']==='meko-mcp-installer/1.0') &&
  seen.at(-1)[1].headers['Mcp-Session-Id']==='s1' &&
  JSON.parse(seen.at(-1)[1].body).params.name==='memory_add');
check('cors header for allowed origin', r.headers.get('Access-Control-Allow-Origin')==='https://solwatch.pages.dev');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
