const fs=require('fs');const pw=fs.readFileSync('C:/GenStudio/secrets/selftest.pw','utf8').trim();
(async()=>{const r=await fetch('http://127.0.0.1:8787/api/login',{method:'POST',headers:{'x-requested-with':'genstudio','content-type':'application/json'},body:JSON.stringify({username:'gs_selftest',password:pw})});
const c=r.headers.get('set-cookie').split(';')[0];const a=await (await fetch('http://127.0.0.1:8787/api/apps',{headers:{cookie:c}})).json();
for(const x of a.apps){const dis=x.inputs.flatMap(i=>(i.options||[]).filter(o=>o.disabled).map(o=>i.key+':'+o.value));console.log(x.id.padEnd(24),x.missing.length?'MANQUE '+x.missing.join(','):'OK',dis.length?' options grisées: '+dis.join(','):'')}})();
