// WIHD CRM - Roteiro completo da viagem. Mesmo visual no CRM (Acompanhamentos), no portal do cliente e no link da viagem.
(function () {
  const IC = {voo: '✈️', hospedagem: '🏨', transporte: '🚗', cruzeiro: '🚢', seguro: '🛡️', adicional: '➕'};
  const NOME = {voo: 'Voo', hospedagem: 'Hospedagem', transporte: 'Transporte', cruzeiro: 'Cruzeiro', seguro: 'Seguro viagem', adicional: 'Serviço adicional'};
  const PAR = {voo: ['Ida', 'Volta'], hospedagem: ['Check-in', 'Check-out'], transporte: ['Retirada', 'Devolução'], cruzeiro: ['Embarque', 'Desembarque'], seguro: ['Início da cobertura', 'Fim da cobertura'], adicional: ['Início', 'Fim']};
  const SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'], pd = x => String(x).padStart(2, '0');
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const dc = s => s ? new Date(s + 'T00:00:00').toLocaleDateString('pt-BR') : '', dl = s => s ? `${SEM[new Date(s + 'T00:00:00').getDay()]}, ${dc(s)}` : '', hh = h => h ? String(h).slice(0, 5) : '';
  const add = (s, k) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + pd(d.getMonth() + 1) + '-' + pd(d.getDate()); };
  const noites = (a, b) => a && b ? Math.max(0, Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5)) : 0;
  const mapa = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);

  function css() {
    if (document.getElementById('rt_css')) return; const s = document.createElement('style'); s.id = 'rt_css';
    s.textContent = `.rt{color:var(--tx,#1f2a3b)}.rt h2{margin:0;font-size:1.9rem;color:var(--head,var(--navy,#17304f))}.rt h3{margin:18px 0 8px;font-size:1.25rem;color:var(--head,var(--navy,#17304f))}.rt-sub{color:var(--mut,#66728a);margin:2px 0 6px}
.rt-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.rt-chip,.rt-tag{background:var(--soft2,#eef1f7);border-radius:20px;padding:2px 12px;font-size:.85rem}
.rt-tl{border-left:3px solid var(--gold,#c9a13b);padding-left:14px;margin-left:6px}.rt-dia{margin-bottom:12px}.rt-dia>b{display:block;margin-bottom:4px;text-transform:capitalize}
.rt-ev{display:flex;gap:10px;align-items:flex-start;padding:6px 0}.rt-ev>span:first-child{font-size:1.3rem}.rt-hr{font-weight:700;color:var(--head,var(--navy,#17304f));margin-left:6px}.rt-s{color:var(--mut,#66728a);font-size:.9rem}
.rt-card{background:var(--card,#fff);border:1px solid var(--ln,#dfe4ee);border-radius:12px;padding:14px 16px;margin-bottom:10px}.rt-top{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.rt-row{display:flex;gap:12px;flex-wrap:wrap;align-items:center;padding:6px 0;border-top:1px dashed var(--ln,#dfe4ee)}.rt-rot{font-weight:700;letter-spacing:.06em;font-size:.8rem;color:var(--mut,#66728a);min-width:52px}
.rt-info{margin-top:8px;padding:8px 10px;background:var(--warm,#fff8e6);border-radius:8px;font-size:.92rem}.rt a.rt-l{color:var(--head,var(--navy,#17304f));font-weight:600}.rt-cal{font-size:.8rem;margin-left:auto;white-space:nowrap}
@media print{.rt-cal{display:none}}`;
    document.head.appendChild(s);
  }

  // Agrupa os componentes de um cliente em viagens (mesma venda, ou datas encadeadas)
  function grupos(comps) {
    const L = (comps || []).filter(c => c.status !== 'Cancelado' && c.data_ida).sort((a, b) => a.data_ida.localeCompare(b.data_ida)), G = [];
    for (const c of L) {
      const fim = c.data_volta || c.data_ida, g = G[G.length - 1], mesma = g && ((c.venda_id && g.venda) ? c.venda_id === g.venda : c.data_ida <= add(g.fim, 2));
      if (mesma) { g.comps.push(c); if (fim > g.fim) g.fim = fim; if (!g.venda && c.venda_id) g.venda = c.venda_id; } else G.push({comps: [c], ini: c.data_ida, fim, venda: c.venda_id || null});
    }
    G.forEach(g => { const p = g.comps.find(c => c.tipo === 'hospedagem') || g.comps.find(c => c.tipo === 'voo') || g.comps[0]; g.titulo = p.destino || NOME[p.tipo]; g.id = g.comps[0].id; });
    return G;
  }

  function eventos(comps) {
    const E = [];
    comps.forEach(c => {
      const [a, b] = PAR[c.tipo] || PAR.adicional, rota = c.tipo === 'voo' || c.tipo === 'cruzeiro', nome = c.tipo === 'hospedagem' ? (c.fornecedor || c.destino) : null;
      const det = [c.fornecedor, c.detalhe, c.localizador ? 'Localizador ' + c.localizador : ''].filter(Boolean).join(' · ');
      E.push({d: c.data_ida, h: hh(c.hora_ida), ic: IC[c.tipo], t: rota ? `${a}: ${c.origem || '?'} → ${c.destino || '?'}` : `${a}${nome ? ': ' + nome : c.destino ? ': ' + c.destino : ''}`, s: det, loc: c.destino || c.fornecedor, c});
      if (c.data_volta && c.data_volta !== c.data_ida) E.push({d: c.data_volta, h: hh(c.hora_volta), ic: IC[c.tipo], t: rota ? `${b}: ${c.destino || '?'} → ${c.origem || '?'}` : `${b}${nome ? ': ' + nome : ''}`, s: det, loc: c.destino || c.fornecedor, c});
    });
    return E;
  }
  const gcal = x => `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(x.ic + ' ' + x.t)}&dates=${x.d.replace(/-/g, '')}/${add(x.d, 1).replace(/-/g, '')}&details=${encodeURIComponent(x.s)}&location=${encodeURIComponent(x.loc || '')}`;

  const trecho = (rot, d, h, o, de) => `<div class="rt-row"><span class="rt-rot">${rot}</span><span>${dl(d)}</span><span class="rt-hr">${hh(h) || '—'}</span><span>${e(o || '?')} → ${e(de || '?')}</span></div>`;
  const status = c => `<span class="rt-tag">${e(c.status || 'Pendente')}</span>`;
  const infoC = c => c.info ? `<div class="rt-info">${e(c.info)}</div>` : '';
  const voo = c => `<div class="rt-card"><div class="rt-top"><b>✈️ ${e(c.fornecedor || 'Voo')}${c.detalhe ? ' · ' + e(c.detalhe) : ''}</b>${status(c)}</div>${trecho('Ida', c.data_ida, c.hora_ida, c.origem, c.destino)}${c.data_volta ? trecho('Volta', c.data_volta, c.hora_volta, c.destino, c.origem) : ''}
    <div class="rt-s" style="margin-top:6px">${c.localizador ? 'Localizador <b>' + e(c.localizador) + '</b> · ' : ''}${c.checkin_feito ? 'Check-in realizado ✅' : 'Check-in pendente'}</div>${infoC(c)}</div>`;
  const hotel = c => { const n = noites(c.data_ida, c.data_volta), q = [c.fornecedor, c.destino].filter(Boolean).join(' ');
    return `<div class="rt-card"><div class="rt-top"><b>🏨 ${e(c.fornecedor || c.destino || 'Hospedagem')}</b>${status(c)}</div>${c.destino ? `<div class="rt-s">📍 ${e(c.destino)}</div>` : ''}
      <div class="rt-row"><span class="rt-rot">Check-in</span><span>${dl(c.data_ida)}</span></div>${c.data_volta ? `<div class="rt-row"><span class="rt-rot">Check-out</span><span>${dl(c.data_volta)}${n ? ' · ' + n + ' noite' + (n > 1 ? 's' : '') : ''}</span></div>` : ''}
      <div class="rt-s" style="margin-top:6px">${c.detalhe ? e(c.detalhe) + ' · ' : ''}${c.localizador ? 'Reserva <b>' + e(c.localizador) + '</b>' : ''}</div>${q ? `<a class="rt-l" href="${mapa(q)}" target="_blank" rel="noopener">Ver no Google Maps</a>` : ''}${infoC(c)}</div>`; };
  const outro = c => { const [a, b] = PAR[c.tipo] || PAR.adicional;
    return `<div class="rt-card"><div class="rt-top"><b>${IC[c.tipo] || ''} ${NOME[c.tipo] || 'Serviço'}${c.fornecedor ? ' · ' + e(c.fornecedor) : ''}</b>${status(c)}</div>${c.destino || c.origem ? `<div class="rt-s">${e([c.origem, c.destino].filter(Boolean).join(' → '))}</div>` : ''}
      <div class="rt-row"><span class="rt-rot">${a}</span><span>${dl(c.data_ida)}${c.hora_ida ? ' ' + hh(c.hora_ida) : ''}</span></div>${c.data_volta ? `<div class="rt-row"><span class="rt-rot">${b}</span><span>${dl(c.data_volta)}${c.hora_volta ? ' ' + hh(c.hora_volta) : ''}</span></div>` : ''}
      <div class="rt-s" style="margin-top:6px">${c.detalhe ? e(c.detalhe) + ' · ' : ''}${c.localizador ? 'Localizador <b>' + e(c.localizador) + '</b>' : ''}</div>${infoC(c)}</div>`; };

  function render(g, o = {}) {
    css(); const comps = g.comps, ev = eventos(comps), dias = {}, n = noites(g.ini, g.fim), por = t => comps.filter(c => c.tipo === t);
    ev.forEach(x => (dias[x.d] = dias[x.d] || []).push(x));
    const chips = Object.keys(IC).filter(t => por(t).length).map(t => `<span class="rt-chip">${IC[t]} ${por(t).length} ${NOME[t].toLowerCase()}${por(t).length > 1 ? 's' : ''}</span>`).join('');
    const outros = comps.filter(c => !['voo', 'hospedagem'].includes(c.tipo));
    return `<div class="rt"><h2>${e(g.titulo)}</h2><div class="rt-sub">${dc(g.ini)}${g.fim !== g.ini ? ' → ' + dc(g.fim) : ''}${n ? ` · ${n} noite${n > 1 ? 's' : ''}` : ''}</div><div class="rt-chips">${chips}</div>
      <h3>Linha do tempo</h3><div class="rt-tl">${Object.keys(dias).sort().map(d => `<div class="rt-dia"><b>${dl(d)}</b>${dias[d].sort((a, b) => (a.h || '').localeCompare(b.h || '')).map(x => `<div class="rt-ev"><span>${x.ic}</span><div><b>${e(x.t)}</b>${x.h ? `<span class="rt-hr">${x.h}</span>` : ''}<div class="rt-s">${e(x.s)}</div></div>${o.agenda ? `<a class="rt-cal rt-l" href="${gcal(x)}" target="_blank" rel="noopener">+ Agenda</a>` : ''}</div>`).join('')}</div>`).join('')}</div>
      ${por('voo').length ? `<h3>Voos</h3>${por('voo').map(voo).join('')}` : ''}${por('hospedagem').length ? `<h3>Hospedagem</h3>${por('hospedagem').map(hotel).join('')}` : ''}${outros.length ? `<h3>Outros serviços</h3>${outros.map(outro).join('')}` : ''}</div>`;
  }
  window.Roteiro = {grupos, render, css};
})();
