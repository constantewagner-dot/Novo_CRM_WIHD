// WIHD CRM - Gestão de milhas por cliente: saldos, evolução e histórico completo
(function () {
  let todas = [], sel = 'geral', q = '', filtro = 'todos', padrao = 0.025, H = null;
  const fm = x => Number(x || 0).toLocaleString('pt-BR'), n = x => Number(x || 0);
  const ICON = {compra: '🛒', transferencia: '🔁', bonus: '🎁', emissao: '✈️', venda: '💸', expiracao: '⌛'};

  function css() {
    if ($('gm_css')) return; const s = document.createElement('style'); s.id = 'gm_css';
    s.textContent = `.gm{display:grid;grid-template-columns:290px 1fr;gap:16px;align-items:start}@media(max-width:900px){.gm{grid-template-columns:1fr}}
.gm-l{background:var(--card);border-radius:12px;padding:10px;max-height:78vh;overflow:auto}.gm-l input{width:100%;padding:8px 10px;border:1px solid var(--ln);border-radius:8px;margin-bottom:8px}
.gm-c{padding:10px 12px;border-radius:10px;cursor:pointer;display:flex;justify-content:space-between;gap:8px;border:1px solid transparent}.gm-c:hover{background:var(--soft)}.gm-c.on{background:var(--warm);border-color:var(--gold)}.gm-c small{color:var(--mut)}
.gm-h{background:linear-gradient(135deg,var(--navy2),var(--navy));color:#fff;border-radius:16px;padding:20px;margin-bottom:14px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center}.gm-h h2{color:#fff;font-size:2rem;margin:0}.gm-h small{color:#cdd6e6}
.gm-k{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:14px}.gm-k div{background:var(--card);border-radius:14px;padding:14px 16px;border-top:4px solid var(--gold)}.gm-k small{color:var(--mut)}.gm-k b{display:block;font-size:1.5rem;color:var(--head)}
.gm-s{background:var(--card);border-radius:14px;padding:16px;margin-bottom:14px}.gm-s h3{margin:0 0 10px;font-size:1.4rem}
.gm-b{display:flex;align-items:center;gap:10px;margin:7px 0}.gm-b span{flex:0 0 130px;font-size:.92rem}.gm-b i{flex:1;height:14px;background:var(--ln);border-radius:8px;overflow:hidden}.gm-b i em{display:block;height:100%;background:linear-gradient(90deg,var(--gold),var(--brown));border-radius:8px}.gm-b b{flex:0 0 100px;text-align:right}
.gm-t{position:relative;padding-left:26px}.gm-t:before{content:"";position:absolute;left:9px;top:4px;bottom:4px;width:2px;background:var(--ln)}.gm-i{position:relative;padding:8px 0}.gm-i:before{content:"";position:absolute;left:-22px;top:15px;width:10px;height:10px;border-radius:50%;background:var(--gold)}
.gm-a{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--ln);cursor:pointer}.gm-a:last-child{border:0}.gm-a .tag{flex:0 0 auto}.gm-tb{width:100%;border-collapse:collapse}.gm-tb th,.gm-tb td{padding:8px 6px;border-bottom:1px solid var(--ln);text-align:left;font-size:.92rem}.gm-tb th{color:var(--mut);font-weight:600}.gm-i small{color:var(--mut)}.gm-i .q{float:right;font-weight:700}`;
    document.head.appendChild(s);
  }

  const dias = d => d ? Math.round((new Date(d + 'T00:00:00') - new Date(hojeISO() + 'T00:00:00')) / 864e5) : null;
  const NV = {3: ['Urgente', 'var(--badbg)', 'var(--bad)'], 2: ['Atenção', 'var(--warm)', 'var(--tx)'], 1: ['Acompanhar', 'var(--soft2)', 'var(--tx)'], 0: ['Dica', 'var(--soft2)', 'var(--mut)']};
  const cpmDe = ms => { const p = ms.filter(m => !m.agendado && n(m.custo) > 0 && n(m.quantidade) > 0), q = p.reduce((s, m) => s + n(m.quantidade), 0); return q ? p.reduce((s, m) => s + n(m.custo), 0) / q * 1000 : null; };
  const econ = e => n(e.valor_mercado) - (n(e.taxas) + n(e.milhas) * (e.custo_milha != null ? n(e.custo_milha) : padrao));

  // Alertas de gestão: vencimento, inatividade, custo ausente, limite de passageiros e clubes
  function alertas(contas, movs, clubes, emis) {
    const A = [], ano = hojeISO().slice(0, 4);
    contas.forEach(c => {
      const nome = `${cn(c.cliente_id)} · ${c.programa}`, saldo = n(c.saldo), dv = dias(c.validade), ms = movs.filter(m => m.conta_id === c.id && !m.agendado), ult = ms.map(m => m.data).sort().pop(), par = ult ? -dias(ult) : null;
      if (saldo > 0 && c.validade && dv <= 90) A.push({nv: dv <= 30 ? 3 : 2, cid: c.cliente_id, t: `${nome}: ${fm(saldo)} milhas ${dv < 0 ? 'venceram há ' + (-dv) + ' dias' : dv === 0 ? 'vencem hoje' : 'vencem em ' + dv + ' dias'} (${dt(c.validade)}).`});
      if (saldo > 0 && (par == null || par > 150)) A.push({nv: 1, cid: c.cliente_id, t: `${nome}: ${par == null ? 'nenhuma movimentação registrada' : 'sem movimentação há ' + par + ' dias'}. Movimente para evitar expiração por inatividade.`});
      if (saldo > 0 && cpmDe(ms) == null) A.push({nv: 0, cid: c.cliente_id, t: `${nome}: sem custo de aquisição registrado. Lance as compras para calcular o custo médio.`});
      if (c.limite_passageiros_ano) { const u = new Set(emis.filter(e => e.conta_id === c.id && (e.data || '').startsWith(ano) && e.passageiro).map(e => e.passageiro.trim().toLowerCase())).size;
        if (u >= 0.8 * c.limite_passageiros_ano) A.push({nv: u >= c.limite_passageiros_ano ? 3 : 2, cid: c.cliente_id, t: `${nome}: ${u} de ${c.limite_passageiros_ano} passageiros usados no ano.`}); }
    });
    clubes.forEach(c => { const d = dias(c.renovacao); if (c.renovacao && d <= 15) A.push({nv: d < 0 ? 2 : 1, cid: c.cliente_id, t: `Clube ${c.clube || c.programa} de ${cn(c.cliente_id)} ${d < 0 ? 'venceu há ' + (-d) + ' dias' : d === 0 ? 'renova hoje' : 'renova em ' + d + ' dias'}.`}); });
    return A.sort((a, b) => b.nv - a.nv);
  }
  const alertasHtml = A => A.map(a => { const [l, bg, cor] = NV[a.nv]; return `<div class="gm-a" onclick="GM.abrir('${a.cid}')"><span class="tag" style="background:${bg};color:${cor}">${l}</span><span>${esc(a.t)}</span></div>`; }).join('') || '<small>Nenhum alerta. Tudo em dia.</small>';

  async function run() {
    css();
    const [a, c] = await Promise.all([sb.from('milhas_contas').select('cliente_id,saldo'), sb.from('config_app').select('valor_milha').maybeSingle()]);
    padrao = Number(c.data?.valor_milha) || 0.025; const g = {};
    (a.data || []).forEach(x => { g[x.cliente_id] = (g[x.cliente_id] || 0) + n(x.saldo); }); todas = Object.entries(g).map(([id, s]) => ({id, saldo: s})).sort((x, y) => y.saldo - x.saldo);
    $('view').innerHTML = `<div class="gm"><div class="gm-l"><input id="gm_q" placeholder="Buscar cliente…" oninput="GM.busca(this.value)"><div id="gm_lista"></div></div><div id="gm_main"></div></div>`; lista(); abrir(sel);
  }
  function lista() {
    $('gm_lista').innerHTML = `<div class="gm-c ${sel === 'geral' ? 'on' : ''}" onclick="GM.abrir('geral')"><b>📊 Visão geral</b></div>` + todas.filter(c => !q || cn(c.id).toLowerCase().includes(q)).map(c => `<div class="gm-c ${c.id === sel ? 'on' : ''}" onclick="GM.abrir('${c.id}')"><b>${esc(cn(c.id))}</b><small>${fm(c.saldo)}</small></div>`).join('');
  }

  async function geral() {
    const [a, m, cl, em] = await Promise.all([sb.from('milhas_contas').select('*'), sb.from('milhas_movimentos').select('conta_id,quantidade,custo,data,agendado'), sb.from('milhas_clubes').select('*'), sb.from('milhas_emissoes').select('cliente_id,conta_id,passageiro,data,milhas,valor_mercado,taxas,custo_milha')]);
    const C = a.data || [], M = m.data || [], total = C.reduce((s, c) => s + n(c.saldo), 0), cpm = cpmDe(M), A = alertas(C, M, cl.data || [], em.data || []), prog = {};
    C.forEach(c => { prog[c.programa] = (prog[c.programa] || 0) + n(c.saldo); }); const mx = Math.max(1, ...Object.values(prog));
    const v90 = C.filter(c => n(c.saldo) > 0 && c.validade && dias(c.validade) <= 90 && dias(c.validade) >= 0).reduce((s, c) => s + n(c.saldo), 0);
    $('gm_main').innerHTML = `<div class="gm-h"><div><small>Gestão de milhas</small><h2>Visão geral da carteira</h2></div></div>
      <div class="gm-k"><div><small>Milhas sob gestão</small><b>${fm(total)}</b></div><div><small>Valor estimado</small><b>${brl(total * padrao)}</b></div><div><small>Clientes · Contas</small><b>${todas.length} · ${C.length}</b></div>
        <div><small>Custo médio (CPM)</small><b>${cpm == null ? '—' : brl(cpm)}</b></div><div><small>Vencem em até 90 dias</small><b style="color:${v90 ? 'var(--bad)' : 'var(--ok)'}">${fm(v90)}</b></div><div><small>Economia total em emissões</small><b style="color:var(--ok)">${brl((em.data || []).reduce((s, e) => s + econ(e), 0))}</b></div></div>
      <div class="gm-s"><h3>Alertas (${A.length})</h3>${alertasHtml(A)}</div>
      <div class="gm-s"><h3>Saldo por programa</h3>${Object.entries(prog).sort((x, y) => y[1] - x[1]).map(([p, v]) => `<div class="gm-b"><span>${esc(p)}</span><i><em style="width:${v / mx * 100}%"></em></i><b>${fm(v)}</b></div>`).join('') || '<small>Sem contas.</small>'}</div>`;
  }

  async function abrir(id) {
    sel = id; lista(); const main = $('gm_main'); main.innerHTML = '<p style="color:var(--mut)">Carregando…</p>';
    if (id === 'geral') return geral();
    const [ct, em, cr, cl, vd] = await Promise.all([sb.from('milhas_contas').select('*').eq('cliente_id', id), sb.from('milhas_emissoes').select('*').eq('cliente_id', id), sb.from('milhas_cartoes').select('*').eq('cliente_id', id),
      sb.from('milhas_clubes').select('*').eq('cliente_id', id), sb.from('vendas').select('id,data_venda,servico,destino,valor,milhas,cpm,taxas,custo_outros').eq('cliente_id', id).gt('milhas', 0)]);
    const contas = ct.data || [], ids = contas.map(c => c.id), mv = ids.length ? (await sb.from('milhas_movimentos').select('*').in('conta_id', ids)).data || [] : [];
    const prog = Object.fromEntries(contas.map(c => [c.id, c.programa])), total = contas.reduce((s, c) => s + n(c.saldo), 0), cpm = cpmDe(mv), eco = (em.data || []).reduce((s, e) => s + econ(e), 0), ano = hojeISO().slice(0, 4);
    const tl = [];
    mv.forEach(m => tl.push({d: m.data, k: 'mov', ic: ICON[m.tipo] || '•', t: `${m.tipo[0].toUpperCase() + m.tipo.slice(1)} · ${prog[m.conta_id] || ''}${m.agendado ? ' (agendado)' : ''}`, s: [m.descricao, n(m.custo) ? 'custo ' + brl(m.custo) : '', m.validade ? 'validade ' + dt(m.validade) : ''].filter(Boolean).join(' · '), q: n(m.quantidade)}));
    (em.data || []).forEach(e => tl.push({d: e.data, k: 'emi', ic: '✈️', t: `Emissão ${e.origem || ''} → ${e.destino || ''} · ${e.programa || ''}`, s: `${e.passageiro ? e.passageiro + ' · ' : ''}${e.localizador ? 'Localizador ' + e.localizador + ' · ' : ''}economia ${brl(econ(e))}`, q: -n(e.milhas)}));
    (cl.data || []).forEach(c => tl.push({d: c.renovacao, k: 'clu', ic: '👑', t: `Clube ${c.clube || ''} · ${c.programa || ''}`, s: `${fm(c.milhas_mensais)} milhas/mês · ${brl(c.valor_mensal)}/mês · renovação`, q: null}));
    (vd.data || []).forEach(v => tl.push({d: v.data_venda, k: 'ven', ic: '💰', t: `Venda ${v.servico || ''} ${v.destino ? '· ' + v.destino : ''}`, s: `${brl(v.valor)} · ${fm(v.milhas)} milhas usadas`, q: null}));
    tl.sort((a, b) => (b.d || '').localeCompare(a.d || '')); H = tl;
    const efet = mv.filter(m => !m.agendado).sort((a, b) => (a.data || '').localeCompare(b.data || '')), base = total - efet.reduce((s, m) => s + n(m.quantidade), 0); let acc = base;
    const pts = efet.map(m => ({x: new Date(m.data + 'T00:00:00').getTime(), y: (acc += n(m.quantidade)), d: m.data}));
    const linhas = contas.sort((a, b) => n(b.saldo) - n(a.saldo)).map(c => { const ms = mv.filter(m => m.conta_id === c.id), ult = ms.filter(m => !m.agendado).map(m => m.data).sort().pop(), dv = dias(c.validade),
      pax = new Set((em.data || []).filter(e => e.conta_id === c.id && (e.data || '').startsWith(ano) && e.passageiro).map(e => e.passageiro.trim().toLowerCase())).size, cp = cpmDe(ms);
      return `<tr><td>${esc(c.programa)}</td><td>${esc(c.categoria || '—')}</td><td><b>${fm(c.saldo)}</b></td><td>${brl(n(c.saldo) * padrao)}</td><td>${c.validade ? dt(c.validade) + (dv <= 90 ? ` <span class="tag" style="background:var(--badbg);color:var(--bad)">${dv < 0 ? 'vencido' : dv + 'd'}</span>` : '') : '—'}</td><td>${cp == null ? '—' : brl(cp)}</td><td>${c.limite_passageiros_ano ? pax + ' / ' + c.limite_passageiros_ano : pax}</td><td>${ult ? dt(ult) : '—'}</td></tr>`; }).join('');
    main.innerHTML = `<div class="gm-h"><div><small>Gestão de milhas</small><h2>${esc(cn(id))}</h2></div><div><button class="btn gold" onclick="GM.portal('${id}')">Link do portal do cliente</button> <button class="btn sec" onclick="GM.csv()">Exportar extrato (CSV)</button></div></div>
      <div class="gm-k"><div><small>Saldo total</small><b>${fm(total)}</b></div><div><small>Valor estimado</small><b>${brl(total * padrao)}</b></div><div><small>Custo médio (CPM)</small><b>${cpm == null ? '—' : brl(cpm)}</b></div><div><small>Emissões</small><b>${(em.data || []).length}</b></div>
        <div><small>Economia em emissões</small><b style="color:var(--ok)">${brl(eco)}</b></div><div><small>Clubes · Cartões</small><b>${(cl.data || []).length} · ${(cr.data || []).length}</b></div></div>
      <div class="gm-s"><h3>Alertas</h3>${alertasHtml(alertas(contas, mv, cl.data || [], em.data || []))}</div>
      <div class="gm-s"><h3>Contas e programas</h3><div style="overflow:auto"><table class="gm-tb"><tr><th>Programa</th><th>Categoria</th><th>Saldo</th><th>Valor estimado</th><th>Vencimento</th><th>CPM médio</th><th>Passageiros no ano</th><th>Última mov.</th></tr>${linhas || '<tr><td colspan="8">Sem contas.</td></tr>'}</table></div></div>
      <div class="gm-s"><h3>Evolução do saldo</h3>${grafico(pts)}</div>
      <div class="gm-s"><h3>Histórico completo</h3><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${[['todos', 'Tudo'], ['mov', 'Movimentações'], ['emi', 'Emissões'], ['clu', 'Clubes'], ['ven', 'Vendas']].map(([k, l]) => `<button class="btn sm ${k === filtro ? 'gold' : 'sec'}" onclick="GM.filtro('${k}')">${l}</button>`).join('')}</div><div class="gm-t" id="gm_tl"></div></div>`;
    linha();
  }
  function linha() {
    const L = (H || []).filter(i => filtro === 'todos' || i.k === filtro).slice(0, 200);
    $('gm_tl').innerHTML = L.map(i => `<div class="gm-i">${i.q != null ? `<span class="q" style="color:${i.q < 0 ? 'var(--bad)' : 'var(--ok)'}">${i.q > 0 ? '+' : ''}${fm(i.q)}</span>` : ''}<b>${i.ic} ${esc(i.t)}</b><br><small>${dt(i.d)}${i.s ? ' · ' + esc(i.s) : ''}</small></div>`).join('') || '<small>Nada registrado.</small>';
  }
  function grafico(p) {
    if (p.length < 2) return '<small>Registre movimentações para ver a evolução.</small>';
    const W = 640, Hh = 170, pd = 26, x0 = p[0].x, x1 = p[p.length - 1].x, ys = p.map(a => a.y), y0 = Math.min(0, ...ys), y1 = Math.max(1, ...ys);
    const px = x => pd + (x - x0) / ((x1 - x0) || 1) * (W - 2 * pd), py = y => Hh - pd - (y - y0) / ((y1 - y0) || 1) * (Hh - 2 * pd), d = p.map((a, i) => `${i ? 'L' : 'M'}${px(a.x).toFixed(1)} ${py(a.y).toFixed(1)}`).join(' ');
    return `<svg viewBox="0 0 ${W} ${Hh}" style="width:100%;height:auto"><path d="${d} L${px(x1)} ${Hh - pd} L${px(x0)} ${Hh - pd}Z" fill="var(--gold)" opacity=".15"/><path d="${d}" fill="none" stroke="var(--gold)" stroke-width="2.5"/>${p.map(a => `<circle cx="${px(a.x).toFixed(1)}" cy="${py(a.y).toFixed(1)}" r="3.5" fill="var(--gold)"/>`).join('')}
      <text x="${pd}" y="14" font-size="11" fill="var(--mut)">${fm(y1)}</text><text x="${pd}" y="${Hh - 6}" font-size="11" fill="var(--mut)">${dt(p[0].d)} → ${dt(p[p.length - 1].d)}</text></svg>`;
  }
  function csv() {
    const lin = [['Data', 'Tipo', 'Descrição', 'Detalhe', 'Milhas']].concat((H || []).map(i => [dt(i.d), i.t, i.s || '', '', i.q ?? '']));
    const blob = new Blob(['\ufeff' + lin.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')], {type: 'text/csv;charset=utf-8'});
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `extrato-milhas-${cn(sel).replace(/\s+/g, '-')}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }
  async function portal(id) { if (!window.Portais) return toast('Módulo do portal não carregado.', 1); await Portais.carregar(); const t = await Portais.garantir(id); if (t) { navigator.clipboard.writeText(Portais.link(id)).then(() => toast('Link do portal do cliente copiado.'), () => toast(Portais.link(id))); run(); } }

  window.GM = {run, abrir, busca: v => { q = v.toLowerCase(); lista(); }, filtro: k => { filtro = k; abrir(sel); }, portal, csv};
  window.EXTRA = Object.assign(window.EXTRA || {}, {gmilhas: {l: 'Gestão de milhas', run}});
})();
