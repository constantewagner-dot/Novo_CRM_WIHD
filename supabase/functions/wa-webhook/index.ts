// Recebe mensagens do WhatsApp (Z-API ou API oficial da Meta) e grava no CRM — inclusive as enviadas pelo celular.
// Deploy: supabase functions deploy wa-webhook --no-verify-jwt   (no painel: desative "Verify JWT")
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const TIPOS: Record<string, string> = { image: '📷 Imagem', audio: '🎧 Áudio', video: '🎬 Vídeo', document: '📄 Documento', sticker: 'Figurinha', location: '📍 Localização', contacts: '👤 Contato' };
const ST: Record<string, string> = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou' };
const ZST: Record<string, string> = { SENT: 'enviada', RECEIVED: 'entregue', READ: 'lida', PLAYED: 'lida' };

async function conversa(tel: string, nome: string | null) {
  let { data: c } = await sb.from('wa_conversas').select('id').eq('telefone', tel).maybeSingle();
  if (!c) {
    const { data: cli } = await sb.rpc('wa_achar_cliente', { p: tel });
    ({ data: c } = await sb.from('wa_conversas').insert({ telefone: tel, nome, cliente_id: cli }).select('id').single());
  }
  return c!.id as string;
}
async function grava(tel: string, nome: string | null, direcao: 'in' | 'out', texto: string, wa_id: string | undefined, status: string) {
  if (wa_id) { const { data: ja } = await sb.from('wa_mensagens').select('id').eq('wa_id', wa_id).maybeSingle(); if (ja) return; }  // evita duplicar
  await sb.from('wa_mensagens').insert({ conversa_id: await conversa(tel, nome), direcao, texto, status, wa_id });
}

async function zapi(b: any) {
  if (b.type === 'MessageStatusCallback') {
    const m = ZST[String(b.status).toUpperCase()];
    if (m) for (const id of b.ids ?? []) await sb.from('wa_mensagens').update({ status: m }).eq('wa_id', id).eq('direcao', 'out');
    return;
  }
  if (b.type !== 'ReceivedCallback' || b.isGroup || b.broadcast || !b.phone) return;
  const tel = String(b.phone).replace(/\D/g, '');
  const legenda = b.image?.caption ?? b.document?.caption ?? b.video?.caption ?? '';
  const tipo = b.image ? 'image' : b.audio ? 'audio' : b.video ? 'video' : b.document ? 'document' : b.sticker ? 'sticker' : b.location ? 'location' : b.contact ? 'contacts' : '';
  const texto = b.text?.message ?? (tipo ? TIPOS[tipo] + (legenda ? `: ${legenda}` : '') : '[mensagem]');
  await grava(tel, b.fromMe ? null : (b.senderName ?? b.chatName ?? null), b.fromMe ? 'out' : 'in', texto, b.messageId, b.fromMe ? 'app' : 'recebida');
}

async function meta(body: any) {
  for (const e of body.entry ?? []) for (const ch of e.changes ?? []) {
    const v = ch.value;
    for (const s of v.statuses ?? []) if (ST[s.status]) await sb.from('wa_mensagens').update({ status: ST[s.status] }).eq('wa_id', s.id).eq('direcao', 'out');
    for (const m of v.messages ?? []) {
      const legenda = m.text?.body ?? m.image?.caption ?? m.document?.caption ?? m.video?.caption ?? '';
      const texto = m.text?.body ?? ((TIPOS[m.type] ?? `[${m.type}]`) + (legenda ? `: ${legenda}` : ''));
      await grava(m.from, v.contacts?.[0]?.profile?.name ?? null, 'in', texto, m.id, 'recebida');
    }
    // Coexistência: mensagens enviadas pelo aplicativo WhatsApp Business no celular
    if (ch.field === 'smb_message_echoes') for (const m of v.message_echoes ?? []) {
      const legenda = m.text?.body ?? m.image?.caption ?? m.document?.caption ?? '';
      await grava(m.to, null, 'out', m.text?.body ?? ((TIPOS[m.type] ?? `[${m.type}]`) + (legenda ? `: ${legenda}` : '')), m.id, 'app');
    }
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const { data: cf } = await sb.from('wa_config').select('verify_token').eq('id', 1).maybeSingle();
  const segredo = cf?.verify_token || Deno.env.get('WA_VERIFY_TOKEN');
  if (req.method === 'GET') { // verificação do webhook pela Meta
    return segredo && url.searchParams.get('hub.verify_token') === segredo ? new Response(url.searchParams.get('hub.challenge')) : new Response('forbidden', { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  if (body.instanceId || body.type === 'ReceivedCallback' || body.type === 'MessageStatusCallback') { // Z-API: a URL leva ?s=<frase secreta>
    if (!segredo || url.searchParams.get('s') !== segredo) return new Response('forbidden', { status: 403 });
    await zapi(body);
  } else await meta(body);
  return new Response('ok');
});
