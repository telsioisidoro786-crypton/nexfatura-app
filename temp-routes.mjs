const base = 'http://127.0.0.1:8787';
const lr = await fetch(base + '/api/admin/login', {
  method: 'POST', headers: {'Content-Type':'application/json'},
  body: JSON.stringify({username:'admin',password:'nexfatura'}),
});
const cookie = lr.headers.get('set-cookie').split(';')[0];
const H = {Cookie: cookie, 'Content-Type':'application/json'};
const testes = [
  ['POST','/api/admin/licensas'],
  ['POST','/api/admin/licenses',{businessName:'Teste 405'}],
  ['PATCH','/api/admin/licenses/1',{revoked:0}],
  ['POST','/api/admin/messages',{title:'t',body:'b',targetType:'all'}],
  ['DELETE','/api/admin/messages/999'],
  ['POST','/api/admin/logout',{}],
];
for (const [m,r,b] of testes) {
  try {
    const resp = await fetch(base + r, { method:m, headers:H, body: b ? JSON.stringify(b) : undefined });
    console.log(m, r, '=>', resp.status);
  } catch(e){ console.log(m,r,'ERRO',e.message); }
}
