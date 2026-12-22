// Envia mensagens pelo WhatsApp. Dois modos (tela "Configurar WhatsApp" do CRM):
//  - zapi: celular + aplicativo juntos, conectado por QR code (serviço Z-API, não oficial da Meta)
//  - meta: API oficial (Cloud API) — com coexistência, o app WhatsApp Business continua funcionando no celular
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ ok: false, motivo: 'erro', detalhe: 'Sessão expirada. Entre novamente.' });

  const sb = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: p } = await sb.from('profiles').select('ativo').eq('id', user.id).single();
  if (!p?.ativo) return json({ ok: false, motivo: 'erro', detalhe: 'Usuário sem acesso.' });

  const body = await req.json();
  const { data: cf } = await sb.from('wa_config').select('*').eq('id', 1).maybeSingle();
  const provider = cf?.provider || 'meta';
  const { conversa_id, texto, usar_template, nome } = body;
  const conversa = async () => (await sb.from('wa_conversas').select('telefone').eq('id', conversa_id).single()).data;
  const grava = (registro: string, wa_id?: string) => sb.from('wa_mensagens').insert({ conversa_id, direcao: 'out', texto: registro, status: 'enviada', wa_id, autor: user.id });

  // ---------- Z-API (QR code) ----------
  if (provider === 'zapi') {
    if (!cf?.zapi_instance || !cf?.zapi_token) return json({ ok: false, motivo: 'nao_configurado' });
    const base = `https://api.z-api.io/instances/${cf.zapi_instance}/token/${cf.zapi_token}`;
    const Z = (path: string, init: RequestInit = {}) => fetch(base + path, { ...init, headers: { 'Content-Type': 'application/json', ...(cf.zapi_client_token ? { 'Client-Token': cf.zapi_client_token } : {}) } });
    const lerJson = async (r: Response) => await r.json().catch(() => ({}));
    if (body.ping) {
      const r = await Z('/status'), j = await lerJson(r);
      return r.ok && j.connected ? json({ ok: true, nome: 'Z-API conectado', numero: j.smartphoneConnected === false ? '(celular offline)' : '(celular online)' }) : json({ ok: false, motivo: 'erro', detalhe: j.error || j.message || 'Instância desconectada. Escaneie o QR code.' });
    }
    if (body.acao === 'zapi_qr') {
      const r = await Z('/qr-code/image'), j = await lerJson(r);
      return j.value ? json({ ok: true, imagem: j.value }) : json({ ok: false, motivo: 'erro', detalhe: j.error || j.message || 'Não foi possível gerar o QR code (talvez já esteja conectado).' });
    }
    if (body.acao === 'webhooks') {
      const a = await Z('/update-webhook-received-delivery', { method: 'PUT', body: JSON.stringify({ value: body.url }) });
      const b = await Z('/update-webhook-message-status', { method: 'PUT', body: JSON.stringify({ value: body.url }) });
      return a.ok && b.ok ? json({ ok: true }) : json({ ok: false, motivo: 'erro', detalhe: 'O Z-API não aceitou a configuração automática. Cole a URL nos webhooks "Ao receber" e "Status da mensagem" pelo painel do Z-API.' });
    }
    const c = await conversa(); if (!c) return json({ ok: false, motivo: 'erro', detalhe: 'Conversa não encontrada.' });
    const r = await Z('/send-text', { method: 'POST', body: JSON.stringify({ phone: c.telefone, message: texto }) }), j = await lerJson(r);
    if (!r.ok) return json({ ok: false, motivo: 'erro', detalhe: j.error || j.message || 'Falha ao enviar pelo Z-API.' });
    await grava(texto, j.messageId || j.id);
    return json({ ok: true });
  }

  // ---------- API oficial da Meta (Cloud API) ----------
  const token = cf?.token || Deno.env.get('WA_TOKEN'), phone = cf?.phone_id || Deno.env.get('WA_PHONE_ID');
  if (!token || !phone) return json({ ok: false, motivo: 'nao_configurado' });
  const G = (path: string, init: RequestInit = {}) => fetch(`https://graph.facebook.com/v21.0/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  if (body.ping) {
    const r = await G(`${phone}?fields=display_phone_number,verified_name`), j = await r.json();
    return r.ok ? json({ ok: true, nome: j.verified_name, numero: j.display_phone_number }) : json({ ok: false, motivo: 'erro', detalhe: j.error?.message ?? 'Falha ao conectar.' });
  }
  const c = await conversa(); if (!c) return json({ ok: false, motivo: 'erro', detalhe: 'Conversa não encontrada.' });
  let payload: Record<string, unknown>, registro: string;
  if (usar_template) {
    const tpl = cf?.template_nome || 'hello_world', lang = cf?.template_idioma || 'en_US', vars = cf?.template_vars ?? 0;
    payload = { messaging_product: 'whatsapp', to: c.telefone, type: 'template', template: { name: tpl, language: { code: lang }, ...(vars > 0 ? { components: [{ type: 'body', parameters: [{ type: 'text', text: nome || 'cliente' }] }] } : {}) } };
    registro = `Modelo "${tpl}" enviado`;
  } else {
    payload = { messaging_product: 'whatsapp', to: c.telefone, type: 'text', text: { body: texto, preview_url: true } };
    registro = texto;
  }
  const r = await G(`${phone}/messages`, { method: 'POST', body: JSON.stringify(payload) }), j = await r.json();
  if (!r.ok) return json({ ok: false, motivo: j.error?.code === 131047 ? 'janela' : 'erro', detalhe: j.error?.message ?? 'Falha ao enviar.' });
  await grava(registro, j.messages?.[0]?.id);
  return json({ ok: true });
});
