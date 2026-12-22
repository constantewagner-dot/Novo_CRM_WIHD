// Cria colaboradores a partir do CRM. Só administradores podem usar.
// Deploy: supabase functions deploy criar-usuario   (ou cole este código em Edge Functions no painel do Supabase)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ ok: false, erro: 'Sessão expirada. Entre novamente.' }, 401);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: p } = await admin.from('profiles').select('role,ativo').eq('id', user.id).single();
  if (!p?.ativo || p.role !== 'admin') return json({ ok: false, erro: 'Somente administrador pode criar colaboradores.' }, 403);

  const { nome, email, senha, role } = await req.json();
  if (!email || !senha || String(senha).length < 8) return json({ ok: false, erro: 'Informe e-mail e uma senha com pelo menos 8 caracteres.' }, 400);
  const { data, error } = await admin.auth.admin.createUser({ email: String(email).trim(), password: senha, email_confirm: true, user_metadata: { nome } });
  if (error) return json({ ok: false, erro: error.message }, 400);
  await admin.from('profiles').update({ nome: nome || String(email).split('@')[0], role: ['admin', 'vendedor', 'financeiro'].includes(role) ? role : 'vendedor' }).eq('id', data.user.id);
  return json({ ok: true });
});
