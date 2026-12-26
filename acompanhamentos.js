// WIHD CRM - Acompanhamentos: Voos, Hospedagens, Transportes, Cruzeiros, Seguros e Adicionais
(function () {
  const T = {
    voo: {l: 'Voos', s: 'Todos os voos, organizados pelos próximos embarques.', f: 'Companhia', d: 'Nº do voo', k: ['Voos no período', 'Passageiros', 'Sem companhia']},
    hospedagem: {l: 'Hospedagens', s: 'Hospedagens das vendas, organizadas pelos próximos check-ins.', f: 'Hotel', d: 'Quarto / reserva', k: ['Em estadia agora', 'Noites', 'Sem reserva']},
    transporte: {l: 'Transportes', s: 'Transportes das vendas, organizados pela próxima data.', f: 'Locadora / serviço', d: 'Veículo', k: ['Em uso agora', 'Diárias', 'Sem reserva']},
    cruzeiro: {l: 'Cruzeiros', s: 'Cruzeiros, organizados pelos próximos embarques.', f: 'Companhia', d: 'Navio / cabine', k: ['A bordo agora', 'Noites', 'Sem cabine']},
    seguro: {l: 'Seguros', s: 'Seguros viagem, organizados pelos próximos inícios de cobertura.', f: 'Seguradora', d: 'Apólice / plano', k: ['Coberturas ativas', 'Dias de cobertura', 'Sem plano']},
    adicional: {l: 'Adicionais', s: 'Serviços adicionais, organizados pelos próximos inícios.', f: 'Fornecedor', d: 'Serviço', k: ['Em andamento', 'Valor no período', 'Sem data']}
  };
  const STATUS = ['Pendente', 'Confirmado', 'Em andamento', 'Concluído', 'Cancelado'];
  let tipo = 'voo', per = 'prox', rows = [], janela = 48, rotCli = '', rotFoco = '';
  const dias = (a, b) => a && b ? Math.max(0, Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5)) : 0;
  const maisDias = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const ativo = (r, h) => r.status !== 'Cancelado' && r.data_ida && r.data_ida <= h && (r.data_volta ? r.data_volta >= h : r.data_ida === h);
  const soma = (a, f) => a.reduce((s, x) => s + Number(f(x) || 0), 0);

  function filtro(a, p, h) {
    if (p === 'todos') return a;
    if (p === 'prox') return a.filter(r => ativo(r, h) || (r.data_ida && r.data_ida >= h));
    const lim = maisDias(p === '7' ? 7 : 30);
    return a.filter(r => ativo(r, h) || (r.data_ida && r.data_ida >= h && r.data_ida <= lim));
  }

  async function run() {
    const {data} = await sb.from('viagens').select('*').order('data_ida', {ascending: true, nullsFirst: false}).limit(2000);
    rows = data || []; show();
  }
  function show() {
    if (tipo === 'checkin') return showCheckin();
    if (tipo === 'roteiro') return showRoteiro();
    const E = T[tipo], h = hojeISO(), all = rows.filter(r => r.tipo === tipo), q = ($('a_q')?.value || '').toLowerCase();
    const base = filtro(all, per, h).filter(r => !q || ((cn(r.cliente_id)) + ' ' + (r.destino || '') + ' ' + (r.fornecedor || '') + ' ' + (r.localizador || '') + ' ' + (r.detalhe || '')).toLowerCase().includes(q));
    const lista = (per === 'todos' ? [...base].reverse() : [...base]).sort((a, b) => (b.novo ? 1 : 0) - (a.novo ? 1 : 0));
    const sem = tipo === 'voo' ? base.filter(r => !r.fornecedor).length : tipo === 'adicional' ? base.filter(r => !r.data_ida).length : base.filter(r => !r.localizador).length;
    const k2 = tipo === 'voo' ? base.length : tipo === 'adicional' ? all.filter(r => ativo(r, h)).length : all.filter(r => ativo(r, h)).length;
    const k3 = tipo === 'voo' ? soma(base, r => r.passageiros) : tipo === 'adicional' ? null : soma(base, r => dias(r.data_ida, r.data_volta));
    const kp = (l, v, s) => `<div class="kpi"><small>${l}</small><b${v === sem && sem ? ' style="color:var(--bad)"' : ''}>${v}</b><small>${s}</small></div>`;
    const chips = [['prox', 'Próximos'], ['7', '7 dias'], ['30', '30 dias'], ['todos', 'Todos']].map(([k, l]) => `<button class="btn sm ${k === per ? 'gold' : 'sec'}" onclick="Acomp.per('${k}')">${l} ${filtro(all, k, h).length}</button>`).join(' ');
    $('view').innerHTML = `${barraAbas()}
      <p style="margin:0 0 12px;color:var(--mut)">${E.s}</p>
      <div class="kpis"><div class="kpi"><small>Valor total</small><b>${brl(soma(base, r => r.valor))}</b><small>${base.length} no período</small></div>
      ${kp(E.k[0], k2, 'agora')}${kp(E.k[1], k3 === null ? brl(soma(base, r => r.valor)) : k3, 'somados')}${kp(E.k[2], sem, sem ? 'pendência' : 'tudo certo')}</div>
      <div class="bar" style="flex-wrap:wrap"><input id="a_q" placeholder="Buscar cliente, ${E.f.toLowerCase()}, localizador…" value="${esc(q)}" oninput="Acomp.busca()"><span style="display:flex;gap:6px;flex-wrap:wrap">${chips}</span><button class="btn gold" onclick="Acomp.form()">+ Novo</button></div>
      <div class="panel"><table><tr><th>Cliente</th><th>Destino</th><th>${E.f}</th><th>Localizador</th><th>Ida</th><th>Volta</th><th>Valor</th><th>Status</th><th></th></tr>
      ${lista.map(r => `<tr${r.novo ? ' style="background:var(--warm)"' : ''}><td>${esc(cn(r.cliente_id))}${r.novo ? ' <span class="tag" style="background:var(--gold);color:var(--navy);font-weight:700">NOVO</span>' : ''}</td><td>${r.origem ? esc(r.origem) + ' → ' : ''}${esc(r.destino || '—')}</td><td>${esc(r.fornecedor || '—')}</td><td>${esc(r.localizador || '—')}</td><td>${dt(r.data_ida)}${r.hora_ida ? ' ' + String(r.hora_ida).slice(0, 5) : ''}</td><td>${dt(r.data_volta)}${r.hora_volta ? ' ' + String(r.hora_volta).slice(0, 5) : ''}</td><td>${brl(r.valor)}</td>
      <td><span class="tag">${ativo(r, h) ? 'Agora' : esc(r.status || '—')}</span></td><td>${tipo === 'voo' ? `<button class="btn sm ${r.checkin_feito ? 'sec' : 'gold'}" onclick="Acomp.checkin('${r.id}')">${r.checkin_feito ? 'Check-in feito' : 'Fazer check-in'}</button> ` : ''}
      <button class="btn sm sec" onclick="Acomp.form('${r.id}')">Editar</button> <button class="btn sm sec" onclick="Acomp.roteiro('${r.cliente_id}','${r.id}')">Roteiro</button> <button class="btn sm sec" onclick="portal('${r.portal_token}')">Link</button> <button class="btn sm ${r.checkin_feito ? 'gold' : 'sec'}" title="Gerar a mensagem de acompanhamento para copiar" onclick="Acomp.zap('${r.id}')">Mensagem</button></td></tr>`).join('') || `<tr><td colspan="9">Nenhum registro encontrado.</td></tr>`}</table></div>`;
    const i = $('a_q'); if (q) { i.focus(); i.setSelectionRange(q.length, q.length); }
  }
  // ===== Área de check-in: voos com check-in pendente por janela de tempo =====
  const saida = r => new Date(r.data_ida + 'T' + (r.hora_ida ? String(r.hora_ida).slice(0, 5) : '23:59') + ':00');
  function pendentesCheckin() {
    const agora = Date.now();
    return rows.filter(r => r.tipo === 'voo' && r.status !== 'Cancelado' && !r.checkin_feito && r.data_ida).map(r => ({...r, h: (saida(r).getTime() - agora) / 36e5})).filter(r => r.h >= -6 && r.h <= 168).sort((a, b) => a.h - b.h);
  }
  function barraAbas() {
    const u = pendentesCheckin().filter(x => x.h <= 24).length;
    return `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${Object.entries(T).map(([k, t]) => `<button class="btn sm ${k === tipo ? 'gold' : 'sec'}" onclick="Acomp.tipo('${k}')">${t.l}${rows.some(r => r.tipo === k && r.novo) ? ' ●' + rows.filter(r => r.tipo === k && r.novo).length : ''}</button>`).join('')}<button class="btn sm ${tipo === 'checkin' ? 'gold' : 'sec'}" onclick="Acomp.tipo('checkin')">Check-in${u ? ' ●' + u : ''}</button><button class="btn sm ${tipo === 'roteiro' ? 'gold' : 'sec'}" onclick="Acomp.tipo('roteiro')">Roteiro</button></div>`;
  }
  const falta = h => h < 0 ? `há ${Math.ceil(-h)}h (já passou)` : h < 24 ? `${Math.floor(h)}h ${Math.round((h % 1) * 60)}min` : `${Math.floor(h / 24)}d ${Math.floor(h % 24)}h`;
  function showCheckin() {
    const P = pendentesCheckin(), cnt = j => P.filter(r => r.h <= j).length, L = P.filter(r => r.h <= janela);
    const kp = (l, j) => `<div class="kpi" style="cursor:pointer" onclick="Acomp.janela(${j})"><small>${l}</small><b${j <= 24 && cnt(j) ? ' style="color:var(--bad)"' : ''}>${cnt(j)}</b><small>check-in(s) pendente(s)</small></div>`;
    const jan = h => h <= 12 ? ['12h', 'var(--badbg)', 'var(--bad)'] : h <= 24 ? ['24h', 'var(--warm)', 'var(--tx)'] : h <= 48 ? ['48h', 'var(--soft2)', 'var(--tx)'] : ['Semana', 'var(--soft2)', 'var(--mut)'];
    $('view').innerHTML = `${barraAbas()}<p style="margin:0 0 12px;color:var(--mut)">Voos com check-in pendente, do mais próximo ao mais distante. Preencha o horário de saída no voo para o tempo ser exato; sem horário, considera o fim do dia.</p>
      <div class="kpis">${kp('Próximas 12h', 12)}${kp('Próximas 24h', 24)}${kp('Próximas 48h', 48)}${kp('Próximos 7 dias', 168)}</div>
      <div class="bar" style="flex-wrap:wrap">${[[12, '12h'], [24, '24h'], [48, '48h'], [168, 'Semana']].map(([j, l]) => `<button class="btn sm ${j === janela ? 'gold' : 'sec'}" onclick="Acomp.janela(${j})">${l} ${cnt(j)}</button>`).join(' ')}</div>
      <div class="panel"><table><tr><th>Cliente</th><th>Trecho</th><th>Companhia</th><th>Voo / Localizador</th><th>Saída</th><th>Faltam</th><th>Janela</th><th></th></tr>
      ${L.map(r => { const [j, bg, cor] = jan(r.h); return `<tr><td>${esc(cn(r.cliente_id))}</td><td>${r.origem ? esc(r.origem) + ' → ' : ''}${esc(r.destino || '—')}</td><td>${esc(r.fornecedor || '—')}</td><td>${esc(r.detalhe || '—')}${r.localizador ? ' · ' + esc(r.localizador) : ''}</td>
        <td>${dt(r.data_ida)} ${r.hora_ida ? String(r.hora_ida).slice(0, 5) : '<small style="color:var(--mut)">sem horário</small>'}</td><td><b style="color:${r.h < 0 ? 'var(--bad)' : 'inherit'}">${falta(r.h)}</b></td><td><span class="tag" style="background:${bg};color:${cor}">${j}</span></td>
        <td><button class="btn sm gold" onclick="Acomp.checkin('${r.id}')">Fazer check-in</button> <button class="btn sm sec" onclick="Acomp.zap('${r.id}')">Mensagem</button> <button class="btn sm sec" onclick="Acomp.tipo('voo');Acomp.form('${r.id}')">Editar</button></td></tr>`; }).join('') || '<tr><td colspan="8">Nenhum check-in pendente nesta janela.</td></tr>'}</table></div>`;
  }

  // ===== Roteiro: visão geral da viagem, igual à do portal do cliente =====
  function showRoteiro() {
    const clis = [...new Set(rows.filter(r => r.status !== 'Cancelado' && r.data_ida).map(r => r.cliente_id))].sort((a, b) => cn(a).localeCompare(cn(b)));
    if (!rotCli || !clis.includes(rotCli)) rotCli = clis[0] || '';
    const comps = rows.filter(r => r.cliente_id === rotCli).map(r => ({...r, info: r.observacao_cliente, token: r.portal_token})), G = Roteiro.grupos(comps), h = hojeISO();
    let foco = G.findIndex(g => g.comps.some(c => c.id === rotFoco)); if (foco < 0) foco = Math.max(0, G.findIndex(g => g.fim >= h));
    $('view').innerHTML = `${barraAbas()}<p style="margin:0 0 10px;color:var(--mut)">Visão geral da viagem, a mesma que o cliente vê no portal.</p>
      <div class="bar"><select onchange="Acomp.rotSel(this.value)" style="padding:8px;border:1px solid var(--ln);border-radius:8px;min-width:240px">${clis.map(c => `<option value="${c}" ${c === rotCli ? 'selected' : ''}>${esc(cn(c))}</option>`).join('')}</select></div>
      ${G.map((g, i) => `<details class="panel" style="padding:12px 16px;margin-bottom:10px" ${i === foco ? 'open' : ''}><summary style="cursor:pointer;font-weight:700">${esc(g.titulo)} · ${dt(g.ini)}${g.fim !== g.ini ? ' → ' + dt(g.fim) : ''}</summary>
        <div class="bar" style="flex-wrap:wrap;margin:10px 0"><button class="btn sm gold" onclick="Acomp.copiarRot('${g.comps[0].portal_token}')">Copiar link do roteiro</button><button class="btn sm sec" onclick="window.open('portal.html?t=${g.comps[0].portal_token}','_blank')">Ver como o cliente</button><button class="btn sm sec" onclick="Acomp.zap('${g.comps[0].id}')">Mensagem para o cliente</button></div>${Roteiro.render(g)}</details>`).join('') || '<div class="panel" style="padding:14px">Nenhuma viagem com data para este cliente.</div>'}`;
  }
  function copiarRot(t) { const u = location.origin + location.pathname.replace(/[^/]*$/, '') + 'portal.html?t=' + t; navigator.clipboard.writeText(u).then(() => toast('Link do roteiro copiado.'), () => toast(u)); }
  async function checkin(id) { const r = rows.find(x => x.id === id), v = !r.checkin_feito; const {error} = await sb.from('viagens').update({checkin_feito: v}).eq('id', id); if (error) return toast(error.message, 1); r.checkin_feito = v; show(); }

  function form(id) {
    const E = T[tipo], r = rows.find(x => x.id === id) || {};
    $('dt').textContent = (id ? 'Editar · ' : 'Novo · ') + E.l;
    $('db').innerHTML = `<div class="w"><label>Cliente *</label><select id="a_cli"><option value="">— Selecionar —</option>${clientes.map(c => `<option value="${c.id}" ${c.id === r.cliente_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></div>
      ${['voo', 'cruzeiro', 'transporte'].includes(tipo) ? `<div><label>Origem (cidade ou aeroporto)</label><input id="a_ori" value="${esc(r.origem || '')}" placeholder="Florianópolis"></div>` : ''}<div><label>Destino / trecho</label><input id="a_des" value="${esc(r.destino || '')}"></div><div><label>${E.f}</label><input id="a_for" value="${esc(r.fornecedor || '')}"></div>
      <div><label>Localizador</label><input id="a_loc" value="${esc(r.localizador || '')}"></div><div><label>${E.d}</label><input id="a_det" value="${esc(r.detalhe || '')}"></div>
      <div><label>Ida / início</label><input id="a_ida" type="date" value="${r.data_ida || ''}"></div>${tipo === 'voo' ? `<div><label>Horário do voo de ida</label><input id="a_hora" type="time" value="${r.hora_ida ? String(r.hora_ida).slice(0, 5) : ''}"></div>` : ''}<div><label>Volta / fim</label><input id="a_vol" type="date" value="${r.data_volta || ''}"></div>${tipo === 'voo' ? `<div><label>Horário do voo de volta</label><input id="a_hora_v" type="time" value="${r.hora_volta ? String(r.hora_volta).slice(0, 5) : ''}"></div>` : ''}
      <div><label>Valor (R$)</label><input id="a_val" type="number" step="any" value="${r.valor ?? 0}"></div><div><label>Passageiros</label><input id="a_pas" type="number" min="1" value="${r.passageiros ?? 1}"></div>
      <div class="w"><label>Status</label><select id="a_sta">${STATUS.map(s => `<option ${s === (r.status || 'Pendente') ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="w"><label>Informações para o cliente (aparecem no roteiro e no portal)</label><textarea id="a_info" rows="2" placeholder="Ex.: apresentar-se no balcão 2h antes; traslado incluso">${esc(r.observacao_cliente || '')}</textarea></div>
      <div class="w"><label>Notas internas (o cliente não vê)</label><textarea id="a_not" rows="2">${esc(r.notas || '')}</textarea></div>`;
    $('df').innerHTML = `${id && me.role === 'admin' ? `<button class="btn bad" onclick="Acomp.del('${id}')">Excluir</button>` : ''}<button class="btn sec" onclick="dlg.close()">Cancelar</button><button class="btn gold" onclick="Acomp.save('${id || ''}')">Salvar</button>`;
    $('dlg').showModal();
  }
  async function save(id) {
    const cli = $('a_cli').value; if (!cli) return toast('Escolha o cliente.', 1);
    const row = {tipo, cliente_id: cli, destino: $('a_des').value || null, fornecedor: $('a_for').value || null, localizador: $('a_loc').value || null, detalhe: $('a_det').value || null,
      data_ida: $('a_ida').value || null, data_volta: $('a_vol').value || null, valor: parseFloat($('a_val').value) || 0, passageiros: parseInt($('a_pas').value) || 1, status: $('a_sta').value, notas: $('a_not').value || null, observacao_cliente: $('a_info').value || null, origem: $('a_ori')?.value || null, hora_ida: $('a_hora')?.value || null, hora_volta: $('a_hora_v')?.value || null, novo: false};
    const {error} = await (id ? sb.from('viagens').update(row).eq('id', id) : sb.from('viagens').insert(row));
    if (error) return toast(error.message, 1);
    $('dlg').close(); toast('Salvo.'); run();
  }
  async function del(id) { if (!confirm('Excluir este registro?')) return; const {error} = await sb.from('viagens').delete().eq('id', id); if (error) return toast(error.message, 1); $('dlg').close(); run(); }

  async function zap(id) {
    const r = rows.find(x => x.id === id), {data} = await sb.from('clientes').select('nome,telefone').eq('id', r.cliente_id).single();
    const link = location.origin + location.pathname.replace(/[^/]*$/, '') + 'portal.html?t=' + r.portal_token, nome = (data?.nome || '').split(' ')[0];
    const msg = r.checkin_feito ? `Olá, ${nome}! O seu check-in${r.destino ? ' para ' + r.destino : ''} foi realizado ✅. Veja os detalhes da viagem aqui: ${link}` : `Olá, ${nome}! Acompanhe os detalhes da sua viagem${r.destino ? ' para ' + r.destino : ''} aqui: ${link}`;
    $('dt').textContent = 'Mensagem de acompanhamento';
    $('db').innerHTML = `<div class="w"><label>Cliente: ${esc(data?.nome || '')}${data?.telefone ? ' · ' + esc(data.telefone) : ''}</label><textarea id="a_msg" rows="6">${esc(msg)}</textarea></div><div class="w" style="color:var(--mut);font-size:.9rem">Você pode editar o texto. Depois, copie e envie ao cliente pelo canal que preferir.</div>`;
    $('df').innerHTML = '<button class="btn sec" onclick="dlg.close()">Fechar</button><button class="btn gold" onclick="Acomp.copiarMsg()">Copiar mensagem</button>'; $('dlg').showModal();
  }
  function copiarMsg() { const t = $('a_msg'); navigator.clipboard.writeText(t.value).then(() => toast('Mensagem copiada.'), () => { t.select(); document.execCommand('copy'); toast('Mensagem copiada.'); }); }
  window.Acomp = {roteiro: (cid, id) => { rotCli = cid; rotFoco = id; tipo = 'roteiro'; go('viagens'); }, rotSel: v => { rotCli = v; rotFoco = ''; show(); }, copiarRot, zap, copiarMsg, janela: j => { janela = j; show(); }, tipo: k => { tipo = k; show(); }, per: k => { per = k; show(); }, busca: show, checkin, form, save, del};
  window.EXTRA = Object.assign(window.EXTRA || {}, {viagens: {l: 'Acompanhamentos', run}});
})();
