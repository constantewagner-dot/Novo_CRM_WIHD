// WIHD CRM - Gestão de milhas por cliente: saldos, evolução e histórico completo
(function () {
  let todas = [], sel = null, q = '', filtro = 'todos', padrao = 0.025, H = null;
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
.gm-i small{color:var(--mut)}.gm-i .q{float:right;font-weight:700}`;
    document.head.appendChild(s);
  }

  async function run() {
    css();
    const [a, c] = await Promise.all([sb.from('milhas_contas').select('cliente_id,saldo,programa'), sb.from('config_app').select('valor_milha').maybeSingle()]);
    padrao = Number(c.data?.valor_milha) || 0.025; const g = {};
    (a.data || []).forEach(x => { g[x.cliente_id] = (g[x.cliente_id] || 0) + n(x.saldo); }); todas = Object.entries(g).map(([id, s]) => ({id, saldo: s})).sort((x, y) => y.saldo - x.saldo);
    if (!sel && todas.length) sel = todas[0].id;
    $('view').innerHTML = `<div class="gm"><div class="gm-l"><input id="gm_q" placeholder="Buscar cliente…" oninput="GM.busca(this.value)"><div id="gm_lista"></div></div><div id="gm_main"></div></div>`; lista(); if (sel) abrir(sel);
    else $('gm_main').innerHTML = '<p style="color:var(--mut)">Nenhum cliente com conta de milhas ainda. Cadastre em Milhas › Central de contas.</p>';
  }
  function lista() {
    $('gm_lista').innerHTML = todas.filter(c => !q || cn(c.id).toLowerCase().includes(q)).map(c => `<div class="gm-c ${c.id === sel ? 'on' : ''}" onclick="GM.abrir('${c.id}')"><b>${esc(cn(c.id))}</b><small>${fm(c.saldo)}</small></div>`).join('') || '<small>Nenhum resultado.</small>';
  }

  async function abrir(id) {
    sel = id; lista(); const main = $('gm_main'); main.innerHTML = '<p style="color:var(--mut)">Carregando…</p>';
    const [ct, em, cr, cl, vd] = await Promise.all([sb.from('milhas_contas').select('*').eq('cliente_id', id), sb.from('milhas_emissoes').select('*').eq('cliente_id', id), sb.from('milhas_cartoes').select('*').eq('cliente_id', id),
      sb.from('milhas_clubes').select('*').eq('cliente_id', id), sb.from('vendas').select('id,data_venda,servico,destino,valor,milhas,cpm,taxas,custo_outros').eq('cliente_id', id).gt('milhas', 0)]);
    const contas = ct.data || [], ids = contas.map(c => c.id), mv = ids.length ? (await sb.from('milhas_movimentos').select('*').in('conta_id', ids)).data || [] : [];
    const prog = Object.fromEntries(contas.map(c => [c.id, c.programa])), total = contas.reduce((s, c) => s + n(c.saldo), 0);
    const eco = (em.data || []).reduce((s, e) => s + n(e.valor_mercado) - (n(e.taxas) + n(e.milhas) * (e.custo_milha != null ? n(e.custo_milha) : padrao)), 0);
    const tl = [];
    mv.forEach(m => tl.push({d: m.data, k: 'mov', ic: ICON[m.tipo] || '•', t: `${m.tipo[0].toUpperCase() + m.tipo.slice(1)} · ${prog[m.conta_id] || ''}${m.agendado ? ' (agendado)' : ''}`, s: [m.descricao, n(m.custo) ? 'custo ' + brl(m.custo) : ''].filter(Boolean).join(' · '), q: n(m.quantidade)}));
    (em.data || []).forEach(e => tl.push({d: e.data, k: 'emi', ic: '✈️', t: `Emissão ${e.origem || ''} → ${e.destino || ''} · ${e.programa || ''}`, s: `${e.localizador ? 'Localizador ' + e.localizador + ' · ' : ''}economia ${brl(n(e.valor_mercado) - (n(e.taxas) + n(e.milhas) * (e.custo_milha != null ? n(e.custo_milha) : padrao)))}`, q: -n(e.milhas)}));
    (cl.data || []).forEach(c => tl.push({d: c.renovacao, k: 'clu', ic: '👑', t: `Clube ${c.clube || ''} · ${c.programa || ''}`, s: `${fm(c.milhas_mensais)} milhas/mês · ${brl(c.valor_mensal)}/mês · renovação`, q: null}));
    (vd.data || []).forEach(v => tl.push({d: v.data_venda, k: 'ven', ic: '💰', t: `Venda ${v.servico || ''} ${v.destino ? '· ' + v.destino : ''}`, s: `${brl(v.valor)} · ${fm(v.milhas)} milhas usadas`, q: null}));
    tl.sort((a, b) => (b.d || '').localeCompare(a.d || '')); H = tl;
    const efet = mv.filter(m => !m.agendado).sort((a, b) => (a.data || '').localeCompare(b.data || '')), base = total - efet.reduce((s, m) => s + n(m.quantidade), 0); let acc = base;
    const pts = efet.map(m => ({x: new Date(m.data + 'T00:00:00').getTime(), y: (acc += n(m.quantidade)), d: m.data}));
    const mx = Math.max(1, ...contas.map(c => n(c.saldo))), tok = window.Portais?.link(id);
    main.innerHTML = `<div class="gm-h"><div><small>Gestão de milhas</small><h2>${esc(cn(id))}</h2></div><div><button class="btn gold" onclick="GM.portal('${id}')">Link do portal do cliente</button></div></div>
      <div class="gm-k"><div><small>Saldo total</small><b>${fm(total)}</b></div><div><small>Valor estimado</small><b>${brl(total * padrao)}</b></div><div><small>Contas</small><b>${contas.length}</b></div><div><small>Emissões</small><b>${(em.data || []).length}</b></div>
        <div><small>Economia em emissões</small><b style="color:var(--ok)">${brl(eco)}</b></div><div><small>Clubes · Cartões</small><b>${(cl.data || []).length} · ${(cr.data || []).length}</b></div></div>
      <div class="gm-s"><h3>Saldo por programa</h3>${contas.sort((a, b) => n(b.saldo) - n(a.saldo)).map(c => `<div class="gm-b"><span>${esc(c.programa)}</span><i><em style="width:${n(c.saldo) / mx * 100}%"></em></i><b>${fm(c.saldo)}</b></div>`).join('') || '<small>Sem contas.</small>'}</div>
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
  async function portal(id) { if (!window.Portais) return toast('Módulo do portal não carregado.', 1); await Portais.carregar(); const t = await Portais.garantir(id); if (t) { navigator.clipboard.writeText(Portais.link(id)).then(() => toast('Link do portal do cliente copiado.'), () => toast(Portais.link(id))); run(); } }

  window.GM = {run, abrir, busca: v => { q = v.toLowerCase(); lista(); }, filtro: k => { filtro = k; abrir(sel); }, portal};
  window.EXTRA = Object.assign(window.EXTRA || {}, {gmilhas: {l: 'Gestão de milhas', run}});
})();
