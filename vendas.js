// WIHD CRM - Vendas: valor cobrado, custos, comissões (agência e vendedor), pagamento e itens do pacote
(function () {
  const TIPOS = [['milhas_proprias', 'Milhas próprias'], ['milhas_terceiros', 'Milhas de terceiros'], ['dinheiro', 'Dinheiro / consolidadora'], ['pacote', 'Pacote']];
  const FORMAS = ['PIX', 'Cartão de crédito', 'Cartão de débito', 'Boleto', 'Transferência (TED)', 'Dinheiro', 'Link de pagamento', 'Milhas/pontos', 'Outro'];
  const PORTAIS = ['Site da companhia aérea', 'LATAM', 'GOL', 'Azul', 'Smiles', 'TudoAzul', 'LATAM Pass', 'PassHub', 'Decolar', 'Booking', 'Hotelbeds', 'Consolidadora', 'Outro'];
  const ITEM_TIPOS = ['voo', 'hospedagem', 'transporte', 'cruzeiro', 'seguro', 'passeio', 'outro'], PG = ['Pendente', 'Parcial', 'Pago'];
  let rows = [], rec = {}, com = {}, perfis = [], itens = [], mes = hojeISO().slice(0, 7), padrao = 25;
  const n = x => Number(x || 0), fm = x => Number(x || 0).toLocaleString('pt-BR'), soma = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const pct = x => x.toLocaleString('pt-BR', {maximumFractionDigits: 1}) + '%', tipoL = k => TIPOS.find(t => t[0] === k)?.[1] || '—', pacote = s => /pacote/i.test(s || '');
  const pctDo = id => n(perfis.find(p => p.id === id)?.comissao_pct);
  const cpmDe = v => v.cpm != null && v.cpm !== '' ? n(v.cpm) : padrao;
  const custoMilhas = v => n(v.milhas) / 1000 * cpmDe(v);
  const custo = v => custoMilhas(v) + n(v.taxas) + n(v.custo_outros) + n(v.custo_itens);
  const encargos = v => n(v.valor) * (n(v.taxa_cartao_pct) + n(v.imposto_pct)) / 100;
  const lucro = v => n(v.valor) - custo(v) - encargos(v);
  const margem = v => n(v.valor) ? lucro(v) / n(v.valor) * 100 : 0;
  const comAg = v => v.ag_modo === 'valor' ? n(v.ag_valor) : n(v.valor) * n(v.comissao_pct ?? 10) / 100;
  const comVend = v => v.vend_valor == null || v.vend_valor === '' ? comAg(v) * pctDo(v.vendedor || me.id) / 100 : v.vend_modo === 'valor' ? n(v.vend_valor) : comAg(v) * n(v.vend_valor) / 100;
  const podeFin = () => ['admin', 'financeiro'].includes(me.role);

  async function run() {
    const [c, v, k, tr, pf] = await Promise.all([sb.from('config_app').select('valor_milha').maybeSingle(), sb.from('vendas').select('*').order('data_venda', {ascending: false}).limit(2000), sb.from('comissoes').select('venda_id,valor,status'),
      sb.from('transacoes').select('venda_id,valor,pago,pago_em').eq('tipo', 'receita').not('venda_id', 'is', null), sb.from('profiles').select('id,nome,comissao_pct').order('nome')]);
    padrao = (Number(c.data?.valor_milha) || 0.025) * 1000; rows = v.data || []; perfis = pf.data || [];
    com = Object.fromEntries((k.data || []).map(x => [x.venda_id, x])); rec = {};
    (tr.data || []).forEach(x => { const r = rec[x.venda_id] || (rec[x.venda_id] = {tot: 0, pago: 0, ult: ''}); r.tot += n(x.valor); if (x.pago) { r.pago += n(x.valor); if ((x.pago_em || '') > r.ult) r.ult = x.pago_em; } });
    show();
  }

  function show() {
    const q = ($('v_q')?.value || '').toLowerCase();
    const L = rows.filter(v => (!mes || (v.data_venda || '').startsWith(mes)) && (!q || (cn(v.cliente_id) + ' ' + (v.localizador || '') + ' ' + (v.destino || '') + ' ' + (v.servico || '') + ' ' + (v.portal_emissao || '')).toLowerCase().includes(q)));
    const tv = soma(L, v => n(v.valor)), tl = soma(L, lucro), tc = soma(L, custo), tm = soma(L, v => n(v.milhas)), cmi = soma(L, custoMilhas), emis = L.filter(v => n(v.milhas) > 0).length, ca = soma(L, comAg), cvd = soma(L, comVend);
    const kp = (l, v, s, cor) => `<div class="kpi"><small>${l}</small><b${cor ? ` style="color:${cor}"` : ''}>${v}</b><small>${s}</small></div>`;
    $('view').innerHTML = `<div class="kpis">${kp('Lucro líquido', brl(tl), (tv ? pct(tl / tv * 100) : '0%') + ' das vendas', tl < 0 ? 'var(--bad)' : 'var(--ok)')}${kp('Total vendido', brl(tv), 'Ticket médio: ' + brl(L.length ? tv / L.length : 0))}${kp('Custo total', brl(tc), 'fornecedores, milhas e taxas')}
      ${kp('Comissão da agência', brl(ca), 'prevista nas vendas')}${kp('Comissão dos vendedores', brl(cvd), 'prevista nas vendas')}${kp('Milhas usadas', fm(tm), 'Custo médio: ' + brl(tm ? cmi / tm * 1000 : 0) + '/milheiro · ' + emis + ' emissões')}</div>
      <div class="bar" style="flex-wrap:wrap"><input type="month" value="${mes}" onchange="Vend.mes(this.value)" style="flex:0 0 auto"><button class="btn sm sec" onclick="Vend.mes('')">Todos os meses</button>
      <input id="v_q" placeholder="Buscar cliente, localizador, destino, portal…" value="${esc(q)}" oninput="Vend.busca()"><button class="btn sec" onclick="Vend.csv()">Exportar CSV</button><button class="btn gold" onclick="Vend.form()">+ Nova venda</button></div>
      <div class="panel"><table><tr><th>Data da venda</th><th>Localizador</th><th>Cliente</th><th>Serviço</th><th>Portal de emissão</th><th>Valor cobrado</th><th>Custo</th><th>Lucro</th><th>Margem</th><th>Pagamento</th><th>Comissões</th><th></th></tr>
      ${L.map(v => { const r = rec[v.id], c = com[v.id]; return `<tr><td>${dt(v.data_venda)}</td><td>${esc(v.localizador || '—')}</td><td>${esc(cn(v.cliente_id))}</td><td>${esc(v.servico || '—')}<br><small style="color:var(--mut)">${tipoL(v.tipo_venda)}</small></td><td>${esc(v.portal_emissao || '—')}</td><td><b>${brl(v.valor)}</b></td>
        <td>${custo(v) ? brl(custo(v)) : '<span class="tag">sem custo</span>'}</td><td style="color:${lucro(v) < 0 ? 'var(--bad)' : 'var(--ok)'}"><b>${brl(lucro(v))}</b></td><td>${pct(margem(v))}</td>
        <td><span class="tag">${esc(v.pgto_status || 'Pendente')}</span><br><small style="color:var(--mut)">${esc(v.forma_pagamento || '—')}${v.parcelas > 1 ? ' · ' + v.parcelas + 'x' : ''}${(r?.ult || v.data_pagamento) ? ' · pago em ' + dt(r?.ult || v.data_pagamento) : ''}${r ? '<br>' + brl(r.pago) + ' de ' + brl(r.tot) : ''}</small></td>
        <td><small>Agência ${brl(c ? c.base ?? comAg(v) : comAg(v))}<br>Vendedor ${brl(c ? c.valor : comVend(v))}${c ? ' <span class="tag">' + (c.status === 'rascunho' ? 'a confirmar' : c.status) + '</span>' : ''}</small></td>
        <td><button class="btn sm sec" onclick="Vend.form('${v.id}')">Editar</button>${!r && podeFin() ? ` <button class="btn sm gold" onclick="Fin.parcelar('${v.id}')">Cobrar</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="12">Nenhuma venda neste período.</td></tr>'}</table></div>`;
    const i = $('v_q'); if (q) { i.focus(); i.setSelectionRange(q.length, q.length); }
  }

  const itemRow = (x, i) => `<div class="w it-row" style="border:1px solid var(--ln);border-radius:8px;padding:8px"><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px">
    <div><label>Tipo</label><select data-k="tipo">${ITEM_TIPOS.map(t => `<option ${t === x.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></div><div><label>Descrição</label><input data-k="descricao" value="${esc(x.descricao || '')}"></div>
    <div><label>Onde foi comprado</label><input data-k="comprado_em" list="v_portais" value="${esc(x.comprado_em || '')}"></div><div><label>Valor pago (R$)</label><input data-k="custo" type="number" step="any" value="${x.custo ?? ''}" oninput="Vend.calc()"></div>
    <div><label>Forma de pagamento</label><select data-k="forma_pagamento"><option value="">—</option>${FORMAS.map(t => `<option ${t === x.forma_pagamento ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div><label>Data da compra</label><input data-k="data_compra" type="date" value="${x.data_compra || ''}"></div><div><label>Data do pagamento</label><input data-k="data_pagamento" type="date" value="${x.data_pagamento || ''}"></div>
    <div><label>Pago?</label><select data-k="pago"><option value="false">Não</option><option value="true" ${x.pago ? 'selected' : ''}>Sim</option></select></div></div><button class="btn sm bad" style="margin-top:6px" onclick="Vend.rmItem(${i})">Remover item</button></div>`;
  function desenhaItens() { $('v_itens').innerHTML = itens.map(itemRow).join('') || '<div class="w" style="color:var(--mut)">Nenhum item. Clique em “+ Item do pacote”.</div>'; calc(); }
  function coletarItens() {
    itens = [...document.querySelectorAll('#v_itens .it-row')].map((r, i) => { const o = Object.fromEntries([...r.querySelectorAll('[data-k]')].map(e => [e.dataset.k, e.value])); return {...o, id: itens[i]?.id, custo: n(o.custo), pago: o.pago === 'true'}; });
  }
  function servChange() { $('v_pacote').style.display = pacote($('v_serv').value) ? 'contents' : 'none'; calc(); }

  async function form(id) {
    const v = rows.find(x => x.id === id) || {}; itens = [];
    if (id) { const {data} = await sb.from('venda_itens').select('*').eq('venda_id', id).order('criado_em'); itens = data || []; }
    $('dt').textContent = id ? 'Editar venda' : 'Nova venda';
    const f = (i, l, val, t = 'number', w, ex = '') => `<div${w ? ' class="w"' : ''}><label>${l}</label><input id="${i}" type="${t}" step="any" value="${esc(val ?? '')}" ${t === 'number' ? 'oninput="Vend.calc()"' : ''} ${ex}></div>`;
    const sel = (i, l, opts, val, ex = '') => `<div><label>${l}</label><select id="${i}" ${ex}>${opts.map(o => { const [k, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(k)}" ${k === val ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}</select></div>`;
    const agm = v.ag_modo || 'pct', vm = v.vend_modo || 'pct', vdd = v.vendedor || me.id;
    $('db').innerHTML = `<datalist id="v_portais">${PORTAIS.map(p => `<option value="${p}">`).join('')}</datalist>
      <div class="w"><label>Cliente *</label><select id="v_cli"><option value="">— Selecionar —</option>${clientes.map(c => `<option value="${c.id}" ${c.id === v.cliente_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></div>
      ${f('v_data', 'Data da venda *', v.data_venda || hojeISO(), 'date')}${f('v_loc', 'Localizador', v.localizador, 'text')}
      <div><label>Serviço</label><select id="v_serv" onchange="Vend.servChange()"><option value="">— Selecionar —</option>${SERV.map(s => `<option ${s === v.servico ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      ${sel('v_tipo', 'Tipo de venda', [['', '—'], ...TIPOS], v.tipo_venda || '')}${f('v_dest', 'Destino', v.destino, 'text')}${f('v_portal', 'Portal / site onde foi feita a emissão', v.portal_emissao, 'text', 0, 'list="v_portais"')}
      <div class="w"><b>Valor e custos</b></div>${f('v_val', 'Valor final cobrado do cliente (R$) *', v.valor)}${f('v_out', 'Custo com fornecedor (R$)', v.custo_outros)}
      ${f('v_mil', 'Milhas utilizadas', v.milhas)}${f('v_cpm', 'CPM do milheiro (R$) — vazio = padrão ' + padrao, v.cpm)}${f('v_tax', 'Taxas de embarque pagas (R$)', v.taxas)}${f('v_cart', 'Taxa da maquininha/cartão (%)', v.taxa_cartao_pct)}${f('v_imp', 'Impostos (%)', v.imposto_pct)}
      <div class="w"><b>Comissões</b> <small style="color:var(--mut)">informe em % ou em R$</small></div>
      ${sel('v_agm', 'Comissão da agência em', [['pct', '% do valor da venda'], ['valor', 'R$ (valor fixo)']], agm, 'onchange="Vend.calc()"')}${f('v_agv', 'Comissão da agência', agm === 'valor' ? v.ag_valor : (v.comissao_pct ?? 10))}
      ${sel('v_vm', 'Comissão do vendedor em', [['pct', '% da comissão da agência'], ['valor', 'R$ (valor fixo)']], vm, 'onchange="Vend.calc()"')}${f('v_vv', 'Comissão do vendedor (vazio = % padrão do vendedor)', v.vend_valor)}
      ${podeFin() ? sel('v_vend', 'Vendedor', perfis.map(p => [p.id, p.nome]), vdd, 'onchange="Vend.calc()"') : ''}
      <div class="w"><b>Pagamento do cliente</b></div>${sel('v_fp', 'Forma de pagamento', [['', '—'], ...FORMAS], v.forma_pagamento || '')}${f('v_par', 'Parcelas', v.parcelas ?? 1)}${f('v_dpg', 'Data em que o pagamento foi efetivado', v.data_pagamento, 'date')}${sel('v_pg', 'Situação do pagamento', PG, v.pgto_status || 'Pendente')}
      <div id="v_pacote" style="display:${pacote(v.servico) || itens.length ? 'contents' : 'none'}"><div class="w"><b>Itens do pacote</b> <small style="color:var(--mut)">cada compra que faz parte do pacote: onde foi comprada, valor e forma de pagamento. Cada item gera uma conta a pagar no financeiro.</small></div>
        <div class="w" id="v_itens"></div><div class="w"><button class="btn sm sec" type="button" onclick="Vend.addItem()">+ Item do pacote</button></div></div>
      <div class="w" id="v_prev" style="background:var(--soft);border-radius:8px;padding:10px"></div><div class="w"><label>Observações</label><textarea id="v_obs" rows="2">${esc(v.observacoes || '')}</textarea></div>`;
    $('df').innerHTML = `${id && me.role === 'admin' ? `<button class="btn bad" onclick="Vend.del('${id}')">Excluir</button>` : ''}<button class="btn sec" onclick="dlg.close()">Cancelar</button><button class="btn gold" onclick="Vend.save('${id || ''}')">Salvar</button>`;
    $('dlg').showModal(); desenhaItens();
  }
  function lido() {
    const g = i => $(i)?.value === '' || $(i) == null ? null : parseFloat($(i).value), agm = $('v_agm').value, agv = g('v_agv');
    coletarItens();
    return {valor: g('v_val') || 0, milhas: Math.round(g('v_mil') || 0), cpm: g('v_cpm'), taxas: g('v_tax') || 0, custo_outros: g('v_out') || 0, custo_itens: soma(itens, x => n(x.custo)), taxa_cartao_pct: g('v_cart') || 0, imposto_pct: g('v_imp') || 0,
      ag_modo: agm, ag_valor: agm === 'valor' ? agv || 0 : null, comissao_pct: agm === 'pct' ? (agv ?? 10) : 10, vend_modo: $('v_vm').value, vend_valor: g('v_vv'), vendedor: $('v_vend')?.value || me.id};
  }
  function calc() {
    if (!$('v_prev')) return; const v = lido(), l = lucro(v);
    $('v_prev').innerHTML = `Custo total <b>${brl(custo(v))}</b>${n(v.custo_itens) ? ` (itens do pacote ${brl(v.custo_itens)})` : ''} · Taxas/impostos <b>${brl(encargos(v))}</b> · Lucro líquido <b style="color:${l < 0 ? 'var(--bad)' : 'var(--ok)'}">${brl(l)}</b> (${pct(margem(v))}) · Comissão da agência <b>${brl(comAg(v))}</b> · Comissão do vendedor <b>${brl(comVend(v))}</b>`;
  }
  async function save(id) {
    const cli = $('v_cli').value, d = lido(); if (!cli || !d.valor || !$('v_data').value) return toast('Preencha cliente, valor cobrado e data da venda.', 1);
    const row = {cliente_id: cli, data_venda: $('v_data').value, localizador: $('v_loc').value || null, servico: $('v_serv').value || null, tipo_venda: $('v_tipo').value || null, destino: $('v_dest').value || null, portal_emissao: $('v_portal').value || null,
      valor: d.valor, milhas: d.milhas, cpm: d.cpm, taxas: d.taxas, custo_outros: d.custo_outros, taxa_cartao_pct: d.taxa_cartao_pct, imposto_pct: d.imposto_pct, ag_modo: d.ag_modo, ag_valor: d.ag_valor, comissao_pct: d.comissao_pct, vend_modo: d.vend_modo, vend_valor: d.vend_valor,
      forma_pagamento: $('v_fp').value || null, parcelas: parseInt($('v_par').value) || 1, data_pagamento: $('v_dpg').value || null, pgto_status: $('v_pg').value, observacoes: $('v_obs').value || null};
    if (podeFin()) row.vendedor = d.vendedor;
    const {data, error} = await (id ? sb.from('vendas').update(row).eq('id', id) : sb.from('vendas').insert(row)).select().single();
    if (error) return toast(error.message, 1);
    await salvarItens(data.id, data);
    if (!id && row.pgto_status === 'Pago' && podeFin()) await sb.from('transacoes').insert({tipo: 'receita', categoria: 'Venda', descricao: `${row.destino || row.servico || 'Venda'} (${cn(cli)})`, valor: row.valor, data: row.data_venda, vencimento: row.data_pagamento || row.data_venda, pago: true, pago_em: row.data_pagamento || row.data_venda, cliente_id: cli, venda_id: data.id, forma_pagamento: row.forma_pagamento});
    $('dlg').close(); toast(id ? 'Venda salva.' : 'Venda salva. A comissão foi criada em Financeiro › Comissões, para você ajustar e confirmar.'); run();
  }
  async function salvarItens(vid, venda) {
    const manter = itens.filter(x => x.id).map(x => x.id), {data: exist} = await sb.from('venda_itens').select('id').eq('venda_id', vid);
    const remover = (exist || []).map(x => x.id).filter(i => !manter.includes(i)); if (remover.length) await sb.from('venda_itens').delete().in('id', remover);
    if (!itens.length) return;
    const lin = itens.map(x => ({id: x.id || crypto.randomUUID(), venda_id: vid, tipo: x.tipo || 'outro', descricao: x.descricao || null, comprado_em: x.comprado_em || null, custo: n(x.custo), forma_pagamento: x.forma_pagamento || null, data_compra: x.data_compra || null, data_pagamento: x.data_pagamento || null, pago: !!x.pago}));
    const {error} = await sb.from('venda_itens').upsert(lin, {onConflict: 'id'}); if (error) return toast('Itens: ' + error.message, 1);
    if (!podeFin()) return;   // contas a pagar de cada item (apenas admin/financeiro)
    const {data: tx} = await sb.from('transacoes').select('id,item_id').in('item_id', lin.map(x => x.id));
    for (const x of lin) {
      const dc = x.data_compra || venda.data_venda, dp = x.data_pagamento || dc, r = {tipo: 'despesa', categoria: 'Fornecedor · ' + x.tipo, descricao: `${x.descricao || x.tipo} (pacote ${venda.destino || ''})`.trim(), fornecedor: x.comprado_em, valor: x.custo, data: dc, vencimento: dp, pago: x.pago, pago_em: x.pago ? dp : null, forma_pagamento: x.forma_pagamento, venda_id: vid, item_id: x.id};
      const e = (tx || []).find(t => t.item_id === x.id); await (e ? sb.from('transacoes').update(r).eq('id', e.id) : sb.from('transacoes').insert(r));
    }
  }
  async function del(id) { if (!confirm('Excluir esta venda (e seus itens e comissão)?')) return; const {error} = await sb.from('vendas').delete().eq('id', id); if (error) return toast(error.message, 1); $('dlg').close(); run(); }
  async function editar(id) { if (!rows.find(x => x.id === id)) await run(); form(id); }

  function csv() {
    const L = rows.filter(v => !mes || (v.data_venda || '').startsWith(mes)), num = x => n(x).toFixed(2).replace('.', ',');
    const lin = [['Data da venda', 'Localizador', 'Cliente', 'Serviço', 'Portal de emissão', 'Valor cobrado', 'Custo total', 'Lucro líquido', 'Margem %', 'Comissão agência', 'Comissão vendedor', 'Forma de pagamento', 'Pagamento efetivado em', 'Situação']].concat(L.map(v => [dt(v.data_venda), v.localizador || '', cn(v.cliente_id), v.servico || '', v.portal_emissao || '', num(v.valor), num(custo(v)), num(lucro(v)), num(margem(v)), num(comAg(v)), num(comVend(v)), v.forma_pagamento || '', dt(v.data_pagamento), v.pgto_status || '']));
    const blob = new Blob(['\ufeff' + lin.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')], {type: 'text/csv;charset=utf-8'});
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `vendas-${mes || 'todas'}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  window.Vend = {reload: run, mes: v => { mes = v; show(); }, busca: show, form, calc, save, del, csv, editar, servChange, addItem: () => { coletarItens(); itens.push({tipo: 'voo'}); desenhaItens(); }, rmItem: i => { coletarItens(); itens.splice(i, 1); desenhaItens(); }};
  window.EXTRA = Object.assign(window.EXTRA || {}, {vendas: {l: 'Vendas', run}});
})();
