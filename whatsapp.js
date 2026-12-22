// WIHD CRM - Chat WhatsApp (usa globais do index.html: sb, $, esc, cn, clientes, ENT, list, toast)
(function () {
  let convs = [], atual = null, modelos = [], canal = null, aba = 'conv', perfis = [], cfgWa = {}, foraJanela = false;
  const pnome = id => perfis.find(p => p.id === id)?.nome || '';
  const digits = s => String(s || '').replace(/\D/g, '');
  const hora = t => new Date(t).toLocaleString('pt-BR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
  const nomeConv = c => (c.cliente_id && cn(c.cliente_id) !== '—') ? cn(c.cliente_id) : (c.nome || '+' + c.telefone);

  function css() {
    if ($('wa_css')) return;
    const s = document.createElement('style'); s.id = 'wa_css';
    s.textContent = `.wa{display:grid;grid-template-columns:320px 1fr;height:72vh;background:var(--card);border-radius:8px;overflow:hidden}
.wl{border-right:1px solid var(--ln);overflow:auto}.wl input{width:calc(100% - 20px);margin:10px;padding:8px 10px;border:1px solid var(--ln);border-radius:8px}
.wi{padding:10px 14px;border-bottom:1px solid var(--ln);cursor:pointer}.wi:hover{background:var(--soft)}.wi.on{background:var(--warm)}
.wi small{display:block;color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nl{background:var(--gold);color:var(--navy);border-radius:20px;padding:0 8px;font-size:.8rem;font-weight:700;float:right}
.wc{display:flex;flex-direction:column;min-width:0}.wh{padding:10px 16px;background:var(--navy);color:#fff}.wh small{color:#cdd6e6}
.wm{flex:1;overflow:auto;padding:14px;background:var(--chat);display:flex;flex-direction:column;gap:6px}
.wb{max-width:72%;padding:8px 12px;border-radius:10px;background:var(--card);align-self:flex-start;white-space:pre-wrap;word-break:break-word}
.wb.out{background:var(--bout);align-self:flex-end}.wb small{display:block;color:var(--mut);font-size:.72rem}
.wf{display:flex;gap:8px;padding:10px;border-top:1px solid var(--ln);flex-wrap:wrap}.wf textarea{flex:1;min-width:200px;padding:8px 10px;border:1px solid var(--ln);border-radius:8px}
.wf select{padding:8px;border:1px solid var(--ln);border-radius:8px;max-width:160px}.wv{margin:auto;color:var(--mut)}
@media(max-width:800px){.wa{grid-template-columns:1fr;height:76vh}.wa.abre .wl{display:none}.wa:not(.abre) .wc{display:none}.wa-back{display:inline-block!important}}.wa-back{display:none}`;
    document.head.appendChild(s);
  }

  async function loadConvs() { const {data} = await sb.from('wa_conversas').select('*').order('ultima_em', {ascending: false, nullsFirst: false}); convs = data || []; }

  async function run() {
    css();
    ENT.wa_modelos = {l: 'Modelos', tb: 'wa_modelos', order: 'titulo', box: 'lbox', f: [{k: 'titulo', l: 'Título', w: 1, req: 1}, {k: 'texto', l: 'Texto (use {nome} para o nome do cliente)', t: 'area', w: 1, req: 1}], cols: ['titulo', 'texto']};
    $('view').innerHTML = `<div style="display:flex;gap:6px;margin-bottom:12px"><button class="btn sm ${aba === 'conv' ? 'gold' : 'sec'}" onclick="Wa.aba('conv')">Conversas</button><button class="btn sm ${aba === 'mod' ? 'gold' : 'sec'}" onclick="Wa.aba('mod')">Modelos de mensagem</button>${me.role === 'admin' ? '<button class="btn sm sec" onclick="Wa.config()">Configurar WhatsApp</button>' : ''}<span class="tag" id="wa_st" style="align-self:center"></span></div><div id="wbox"></div>`;
    if (aba === 'mod') {
      $('wbox').innerHTML = `<div class="bar"><button class="btn gold" onclick="abrirForm('wa_modelos')">+ Novo modelo</button></div><div id="lbox"></div>`;
      return list('wa_modelos');
    }
    const [, m, pf] = await Promise.all([loadConvs(), sb.from('wa_modelos').select('*').order('titulo'), sb.from('profiles').select('id,nome')]);
    modelos = m.data || []; perfis = pf.data || [];
    const st = await sb.rpc('wa_config_status'); cfgWa = st.data || {}; if ($('wa_st')) $('wa_st').textContent = cfgWa.configurado ? '● WhatsApp conectado' : '○ WhatsApp não configurado';
    $('wbox').innerHTML = `<div class="wa"><div class="wl"><div style="display:flex;gap:6px;padding:10px 10px 0"><button class="btn gold sm" style="flex:1" onclick="Wa.nova()">+ Nova conversa</button></div><input id="wa_q" placeholder="Buscar…" oninput="Wa.lista()"><div id="wa_list"></div></div><div class="wc" id="wa_chat"></div></div>`;
    lista(); chat();
    if (canal) sb.removeChannel(canal);
    canal = sb.channel('wa-live').on('postgres_changes', {event: '*', schema: 'public', table: 'wa_mensagens'}, async p => {
      if (!$('wa_list')) return; // saiu da tela
      await loadConvs(); lista();
      if (atual && p.new?.conversa_id === atual) { msgs(); sb.from('wa_conversas').update({nao_lidas: 0}).eq('id', atual); }
    }).subscribe();
  }

  function lista() {
    const q = ($('wa_q')?.value || '').toLowerCase();
    $('wa_list').innerHTML = convs.filter(c => (nomeConv(c) + c.telefone).toLowerCase().includes(q)).map(c => `<div class="wi ${c.id === atual ? 'on' : ''}" onclick="Wa.abrir('${c.id}')">
      ${c.nao_lidas ? `<span class="nl">${c.nao_lidas}</span>` : ''}<b>${esc(nomeConv(c))}</b><small>${esc(c.ultima_msg || 'Sem mensagens')}</small></div>`).join('') || '<p style="padding:14px;color:var(--mut)">Nenhuma conversa. Clique em “+ Nova conversa”.</p>';
  }

  function chat() {
    const c = convs.find(x => x.id === atual);
    if (!c) return $('wa_chat').innerHTML = '<p class="wv">Selecione uma conversa</p>';
    $('wa_chat').innerHTML = `<div class="wh" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><span><button class="btn sm sec wa-back" onclick="Wa.voltar()">←</button> <b>${esc(nomeConv(c))}</b> <small>${c.telefone.startsWith('portal-') ? 'via portal do cliente' : '+' + esc(c.telefone)}</small></span><span><small>Atendente: ${esc(pnome(c.atendente_id) || 'ninguém')}</small> ${c.atendente_id === me.id ? '' : '<button class="btn sm gold" onclick="Wa.assumir()">Assumir atendimento</button>'}</span></div><div class="wm" id="wa_msgs"></div><div id="wa_jan" style="display:none;padding:6px 12px;background:var(--warm);font-size:.85rem"></div>
      <div class="wf"><select id="wa_mod" onchange="Wa.modelo()"><option value="">Modelos…</option>${modelos.map(m => `<option value="${m.id}">${esc(m.titulo)}</option>`).join('')}</select>
      <textarea id="wa_txt" rows="2" placeholder="Escreva uma mensagem" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();Wa.enviar()}"></textarea><button class="btn gold" onclick="Wa.enviar()">Enviar</button></div>`;
    msgs();
  }

  const tick = s => s === 'lida' ? '<span style="color:#34b7f1">✓✓</span>' : s === 'entregue' ? '✓✓' : s === 'falhou' ? '⚠️' : '✓';
  async function msgs() {
    const {data} = await sb.from('wa_mensagens').select('*').eq('conversa_id', atual).order('criado_em').limit(300);
    const box = $('wa_msgs'); if (!box) return; const c = convs.find(x => x.id === atual);
    box.innerHTML = (data || []).map(m => `<div class="wb ${m.direcao}">${esc(m.texto)}<small>${m.direcao === 'out' && m.autor ? esc(pnome(m.autor)) + ' · ' : ''}${hora(m.criado_em)}${m.status === 'portal' ? ' · via portal' : ''}${m.status === 'app' ? ' · enviada pelo celular' : ''} ${m.direcao === 'out' ? tick(m.status) : ''}</small></div>`).join('') || '<p class="wv">Sem mensagens ainda.</p>';
    box.scrollTop = box.scrollHeight;
    const ult = [...(data || [])].reverse().find(m => m.direcao === 'in');
    foraJanela = !!c && cfgWa.provider !== 'zapi' && !c.telefone.startsWith('portal-') && (!ult || Date.now() - new Date(ult.criado_em).getTime() > 864e5);
    const j = $('wa_jan'); if (j) { j.style.display = foraJanela ? 'block' : 'none'; j.textContent = ult ? 'Mais de 24h sem mensagem do cliente: o WhatsApp só permite enviar o modelo aprovado.' : 'O cliente ainda não respondeu: o primeiro contato é feito com o modelo aprovado do WhatsApp.'; }
  }

  async function assumir() {
    const {error} = await sb.from('wa_conversas').update({atendente_id: me.id}).eq('id', atual); if (error) return toast(error.message, 1);
    await loadConvs(); chat(); lista(); toast('Você assumiu este atendimento.');
  }

  async function abrir(id) {
    atual = id; document.querySelector('.wa')?.classList.add('abre'); chat();
    await sb.from('wa_conversas').update({nao_lidas: 0}).eq('id', id);
    await loadConvs(); lista();
  }

  function modelo() {
    const m = modelos.find(x => x.id === $('wa_mod').value); if (!m) return;
    const c = convs.find(x => x.id === atual);
    $('wa_txt').value = m.texto.replace(/\{nome\}/g, nomeConv(c).split(' ')[0]);
    $('wa_mod').value = ''; $('wa_txt').focus();
  }

  async function chamar(corpo) {
    const {data, error} = await sb.functions.invoke('wa-send', {body: corpo});
    if (data) return data;
    if (error) { try { return await error.context.json(); } catch (e) {} }
    return {ok: false, motivo: 'funcao', detalhe: 'A função wa-send não está publicada no Supabase (veja o README).'};
  }
  const erroWa = r => r.motivo === 'nao_configurado' ? 'WhatsApp ainda não configurado. O administrador deve abrir WhatsApp › Configurar WhatsApp.' : r.motivo === 'janela' ? 'Fora da janela de 24h do WhatsApp: use o modelo aprovado.' : (r.detalhe || 'Falha ao enviar.');
  async function enviar() {
    const ta = $('wa_txt'), texto = ta.value.trim(); if (!atual) return;
    const c = convs.find(x => x.id === atual), soPortal = c.telefone.startsWith('portal-');
    const atende = async () => { if (!c.atendente_id) { await sb.from('wa_conversas').update({atendente_id: me.id}).eq('id', atual); c.atendente_id = me.id; chat(); } };
    if (soPortal) { if (!texto) return; await sb.from('wa_mensagens').insert({conversa_id: atual, direcao: 'out', texto, status: 'enviada'}); await atende(); ta.value = ''; return msgs(); }
    let corpo;
    if (foraJanela) {
      if (!confirm(`Passaram mais de 24h desde a última mensagem do cliente. O WhatsApp só permite enviar o modelo aprovado (“${cfgWa.template_nome || 'hello_world'}”). Enviar o modelo agora?`)) return;
      corpo = {conversa_id: atual, usar_template: true, nome: nomeConv(c).split(' ')[0]};
    } else { if (!texto) return; corpo = {conversa_id: atual, texto}; }
    const r = await chamar(corpo);
    if (!r.ok) return toast(erroWa(r), 1);
    ta.value = ''; await atende(); msgs();
  }
  // Envio direto a um cliente, de qualquer tela (orçamentos, portal…), sem sair do aplicativo
  async function enviarCliente(cid, texto) {
    const {data: cl} = await sb.from('clientes').select('nome,telefone').eq('id', cid).single(); let tel = (cl?.telefone || '').replace(/\D/g, ''); if (tel.length >= 10 && tel.length <= 11) tel = '55' + tel;
    if (tel.length < 12) { toast('Cliente sem telefone válido cadastrado.', 1); return false; }
    let {data: c} = await sb.from('wa_conversas').select('id').eq('telefone', tel).maybeSingle();
    if (!c) { const ins = await sb.from('wa_conversas').insert({telefone: tel, cliente_id: cid, nome: cl.nome}).select('id').single(); if (ins.error) { toast(ins.error.message, 1); return false; } c = ins.data; }
    const nome = (cl.nome || '').split(' ')[0]; let r = await chamar({conversa_id: c.id, texto, nome});
    if (r.ok) { toast('Mensagem enviada pelo WhatsApp.'); return true; }
    if (r.motivo === 'janela') {
      navigator.clipboard?.writeText(texto).catch(() => {});
      if (confirm('Mais de 24h sem resposta deste cliente: o WhatsApp só aceita o modelo aprovado para iniciar a conversa. Enviar o modelo agora? (O seu texto foi copiado; quando o cliente responder, reenvie pelo chat.)')) { r = await chamar({conversa_id: c.id, usar_template: true, nome}); if (r.ok) toast('Modelo enviado. Aguarde a resposta do cliente.'); else toast(erroWa(r), 1); }
      return false;
    }
    toast(erroWa(r), 1); return false;
  }
  function urlWebhook() { const v = ($('wc_v')?.value || '').trim(), z = $('wc_prov')?.value === 'zapi'; return SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/wa-webhook' + (z ? '?s=' + encodeURIComponent(v) : ''); }
  function provTroca() { const z = $('wc_prov').value === 'zapi'; $('wc_zapi').style.display = z ? 'contents' : 'none'; $('wc_meta').style.display = z ? 'none' : 'contents'; $('wc_zb').style.display = z ? 'contents' : 'none'; $('wc_url').value = urlWebhook(); }
  function configurar() {
    const c = cfgWa || {}, prov = c.provider || 'zapi', vt = c.verify_token || ('wihd' + Math.random().toString(36).slice(2, 10));
    $('dt').textContent = 'Configurar WhatsApp';
    $('db').innerHTML = `<div class="w"><label>Como conectar</label><select id="wc_prov" onchange="Wa.provTroca()"><option value="zapi" ${prov === 'zapi' ? 'selected' : ''}>Celular + aplicativo juntos, por QR code (Z-API)</option><option value="meta" ${prov === 'meta' ? 'selected' : ''}>API oficial da Meta (coexistência com WhatsApp Business)</option></select></div>
      <div class="w"><label>Frase secreta do webhook (protege o recebimento)</label><input id="wc_v" value="${esc(vt)}" oninput="Wa.provTroca()"></div>
      <div class="w"><label>URL do webhook (cole no provedor)</label><input id="wc_url" readonly onclick="this.select()"></div>
      <div id="wc_zapi" style="display:${prov === 'zapi' ? 'contents' : 'none'}"><div class="w" style="font-size:.9rem;color:var(--mut)">No z-api.io crie uma instância e copie o <b>ID da instância</b>, o <b>token da instância</b> e o <b>token de segurança da conta</b>. Salve, clique em <b>Conectar por QR code</b> e escaneie com o celular (WhatsApp › Aparelhos conectados). Depois clique em <b>Ativar recebimento</b>.</div>
        <div><label>ID da instância</label><input id="wc_zi" value="${esc(c.zapi_instance || '')}"></div><div><label>Token da instância ${c.zapi_salvo ? '(salvo)' : ''}</label><input id="wc_zt" type="password" autocomplete="off" placeholder="${c.zapi_salvo ? 'deixe em branco para manter' : ''}"></div>
        <div class="w"><label>Token de segurança da conta (Client-Token, se ativado)</label><input id="wc_zc" type="password" autocomplete="off" placeholder="deixe em branco para manter"></div></div>
      <div id="wc_meta" style="display:${prov === 'meta' ? 'contents' : 'none'}"><div class="w" style="font-size:.9rem;color:var(--mut)">Cole o token permanente e o ID do número da Meta. Para usar o mesmo número no celular, o número deve estar no <b>WhatsApp Business</b> e ter sido conectado pela <b>coexistência</b>. Na Meta, assine o campo <b>messages</b> (e <b>smb_message_echoes</b> para ver o que você envia pelo celular).</div>
        <div class="w"><label>Token de acesso permanente ${c.token_salvo ? '(salvo; deixe em branco para manter)' : ''}</label><input id="wc_t" type="password" autocomplete="off"></div>
        <div><label>ID do número de telefone</label><input id="wc_p" value="${esc(c.phone_id || '')}"></div><div><label>Variáveis do modelo</label><select id="wc_x"><option value="0">0 (sem variáveis)</option><option value="1" ${c.template_vars == 1 ? 'selected' : ''}>1 (nome do cliente)</option></select></div>
        <div><label>Modelo aprovado (nome)</label><input id="wc_n" value="${esc(c.template_nome || 'hello_world')}"></div><div><label>Idioma do modelo</label><input id="wc_l" value="${esc(c.template_idioma || 'en_US')}"></div></div>
      <div class="w" id="wc_r"></div>`;
    $('df').innerHTML = '<span style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end"><button class="btn sec" onclick="dlg.close()">Fechar</button><button class="btn sec" onclick="Wa.testar()">Testar conexão</button><span id="wc_zb" style="display:contents"><button class="btn sec" onclick="Wa.qr()">Conectar por QR code</button><button class="btn sec" onclick="Wa.webhooks()">Ativar recebimento</button></span><button class="btn gold" onclick="Wa.salvarCfg()">Salvar</button></span>';
    $('dlg').showModal(); provTroca();
  }
  async function salvarCfg() {
    const v = id => $(id)?.value?.trim() ?? '';
    const {error} = await sb.rpc('wa_config_salvar', {p_token: v('wc_t'), p_phone: v('wc_p'), p_verify: v('wc_v'), p_tpl: v('wc_n'), p_lang: v('wc_l'), p_vars: parseInt(v('wc_x')) || 0, p_provider: v('wc_prov'), p_zi: v('wc_zi'), p_zt: v('wc_zt'), p_zc: v('wc_zc')});
    if (error) return toast(error.message, 1); const st = await sb.rpc('wa_config_status'); cfgWa = st.data || {}; if ($('wa_st')) $('wa_st').textContent = cfgWa.configurado ? '● WhatsApp conectado' : '○ WhatsApp não configurado'; toast('Configuração salva. Agora teste a conexão.');
  }
  async function testar() { $('wc_r').textContent = 'Testando…'; const r = await chamar({ping: true}); $('wc_r').innerHTML = r.ok ? `✅ Conectado: ${esc(r.nome || '')} ${esc(r.numero || '')}` : `❌ ${esc(erroWa(r))}`; }
  async function conectarQR() {
    $('wc_r').textContent = 'Gerando QR code…'; const r = await chamar({acao: 'zapi_qr'});
    $('wc_r').innerHTML = r.ok ? `<div style="text-align:center"><img alt="QR code" style="max-width:260px;background:#fff;padding:8px;border-radius:8px" src="${String(r.imagem).startsWith('data:') ? r.imagem : 'data:image/png;base64,' + r.imagem}"><div style="color:var(--mut);font-size:.9rem">No celular: WhatsApp › Aparelhos conectados › Conectar um aparelho. O código expira em poucos segundos; se falhar, gere outro.</div></div>` : `❌ ${esc(erroWa(r))}`;
  }
  async function ativarWebhooks() { $('wc_r').textContent = 'Configurando…'; const r = await chamar({acao: 'webhooks', url: urlWebhook()}); $('wc_r').innerHTML = r.ok ? '✅ Recebimento ativado (mensagens recebidas, enviadas pelo celular e status).' : `❌ ${esc(erroWa(r))}`; }

  function nova() {
    $('dt').textContent = 'Nova conversa';
    $('db').innerHTML = `<div class="w"><label>Cliente</label><select id="wn_cli"><option value="">— Número avulso —</option>${clientes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></div>
      <div class="w"><label>Telefone com DDD (usado se não escolher cliente, ou se o cliente não tiver telefone)</label><input id="wn_tel" placeholder="(47) 99999-8888"></div>`;
    $('df').innerHTML = '<button class="btn sec" onclick="dlg.close()">Cancelar</button><button class="btn gold" onclick="Wa.criar()">Abrir conversa</button>';
    $('dlg').showModal();
  }

  async function criar() {
    const cid = $('wn_cli').value; let tel = digits($('wn_tel').value);
    if (cid && !tel) { const {data} = await sb.from('clientes').select('telefone').eq('id', cid).single(); tel = digits(data?.telefone); }
    if (tel.length < 10) return toast('Informe um telefone válido com DDD.', 1);
    if (tel.length <= 11) tel = '55' + tel;
    let c = convs.find(x => x.telefone === tel);
    if (!c) {
      const {data, error} = await sb.from('wa_conversas').insert({telefone: tel, cliente_id: cid || null}).select().single();
      if (error) return toast(error.message, 1);
      c = data; await loadConvs();
    }
    $('dlg').close(); abrir(c.id);
  }

  window.WaApp = {enviarCliente};
  function voltar() { document.querySelector('.wa')?.classList.remove('abre'); atual = null; lista(); chat(); }
  window.Wa = {voltar, config: configurar, salvarCfg, testar, provTroca, qr: conectarQR, webhooks: ativarWebhooks, assumir, aba: k => { aba = k; run(); }, lista, abrir, modelo, enviar, nova, criar};
  window.EXTRA = Object.assign(window.EXTRA || {}, {whatsapp: {l: 'WhatsApp', run}});
})();
