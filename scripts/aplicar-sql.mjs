// Aplica no Supabase as migrações SQL que ainda não foram aplicadas, usando só o token de acesso (Management API).
// Scripts com "-- sentinel: <condição>" são considerados já aplicados quando a condição for verdadeira
// (assim a instalação que você já fez manualmente não é refeita).
import fs from 'node:fs';
import path from 'node:path';

const ref = process.env.PROJECT_REF, token = process.env.SUPABASE_ACCESS_TOKEN;
if (!ref || !token) { console.error('Faltam PROJECT_REF e/ou SUPABASE_ACCESS_TOKEN (segredo do GitHub).'); process.exit(1); }

async function q(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${t}`);
  try { return JSON.parse(t); } catch { return t; }
}

await q(`create table if not exists public.crm_migracoes (nome text primary key, aplicado_em timestamptz default now(), obs text);
         alter table public.crm_migracoes enable row level security;
         revoke all on public.crm_migracoes from anon, authenticated;`);
const feitas = new Set((await q('select nome from public.crm_migracoes')).map((r) => r.nome));
const dir = path.join('supabase', 'migrations');

for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
  if (feitas.has(f)) continue;
  const sql = fs.readFileSync(path.join(dir, f), 'utf8'), m = sql.match(/^-- sentinel: (.+)$/m);
  if (m) {
    const r = await q(`select (${m[1]}) as ok`);
    if (r[0]?.ok) { await q(`insert into public.crm_migracoes(nome, obs) values ('${f}', 'já existia')`); console.log('= já aplicada:', f); continue; }
  }
  console.log('> aplicando', f);
  try { await q(sql); } catch (e) { console.error(`Erro em ${f}:`, e.message); process.exit(1); }
  await q(`insert into public.crm_migracoes(nome, obs) values ('${f}', 'aplicada pelo workflow')`);
}
console.log('Banco atualizado.');
