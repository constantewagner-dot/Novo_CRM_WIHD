// WIHD CRM - Mapa de viagens por data: hotéis (ponto), voos (rota origem → destino) e resumo com link do roteiro completo
(function () {
  let map, layer, exec = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms)), pd = x => String(x).padStart(2, '0');
  const qc = s => { s = String(s || '').trim(); return /^[A-Z]{3}$/.test(s) ? s + ' airport' : / - [A-Z]{2}$/.test(s) ? s.replace(/ - ([A-Z]{2})$/, ', $1') + ', Brasil' : s; };
  const add = (s, k) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + pd(d.getMonth() + 1) + '-' + pd(d.getDate()); };
  const IC = {voo: '✈️', hospedagem: '🏨', transporte: '🚗', cruzeiro: '🚢'}, hh = h => h ? String(h).slice(0, 5) : '';

  function loadLeaflet() {
    return new Promise(res => {
      if (window.L) return res();
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l);
      const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js'; s.onload = res; document.head.appendChild(s);
    });
  }
  async function geocode(q) {
    const key = 'geo:' + q.toLowerCase();
    try { const c = localStorage.getItem(key); if (c) return JSON.parse(c); } catch (e) {}
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q)), j = await r.json();
      await sleep(1100); // limite do serviço gratuito: 1 consulta por segundo
      if (!j[0]) return null;
      const p = {lat: +j[0].lat, lng: +j[0].lon}; try { localStorage.setItem(key, JSON.stringify(p)); } catch (e) {}
      return p;
    } catch (e) { return null; }
  }
  const icone = (emoji, tam = 28) => L.divIcon({html: `<div style="font-size:${tam - 4}px;line-height:${tam}px;text-align:center;filter:drop-shadow(0 0 2px #fff)">${emoji}</div>`, className: '', iconSize: [tam, tam], iconAnchor: [tam / 2, tam / 2]});

  async function run() {
    $('view').innerHTML = `<div class="bar" style="flex-wrap:wrap;gap:6px"><button class="btn sm sec" onclick="Mapa.dia(-1)">◀</button><input type="date" id="mp_data" value="${hojeISO()}" onchange="Mapa.desenhar()" style="flex:0 0 auto;padding:6px 8px;border:1px solid var(--ln);border-radius:8px"><button class="btn sm sec" onclick="Mapa.dia(1)">▶</button><button class="btn sm sec" onclick="Mapa.hoje()">Hoje</button>
      <label style="align-self:center"><input type="checkbox" id="mp_home" onchange="Mapa.desenhar()"> cidade dos clientes</label><button class="btn sec" id="mp_btn" onclick="Mapa.localizar()">Localizar cidades dos clientes</button><span id="mp_n" class="tag" style="align-self:center;margin-left:auto"></span></div>
      <p style="margin:0 0 10px;color:var(--mut)">Onde estão os clientes na data escolhida: 🏨 hospedados · ✈️ voos do dia (<span style="color:#3b82f6">━ ida</span> · <span style="color:#e5484d">╍ volta</span>) · 📍 em viagem · 🚢 cruzeiro · 🚗 transporte. Clique em um ícone para ver o resumo e o roteiro completo.</p>
      <div id="map" style="height:62vh;border-radius:8px;border:2px solid var(--gold)"></div><p id="mp_info" style="color:var(--mut)"></p><div id="mp_voos"></div>`;
    await loadLeaflet();
    map = L.map('map').setView([-15, -50], 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 18, attribution: '© OpenStreetMap'}).addTo(map);
    layer = L.layerGroup().addTo(map); await desenhar();
  }

  async function desenhar() {
    if (!layer) return; layer.clearLayers(); const D = $('mp_data')?.value || hojeISO(), eu = ++exec;
    const [c, v] = await Promise.all([sb.from('clientes').select('id,nome,cidade_atual,lat,lng'), sb.from('viagens').select('*').neq('status', 'Cancelado').not('data_ida', 'is', null).lte('data_ida', D).or(`data_volta.gte.${D},data_volta.is.null`).limit(600)]);
    const cs = c.data || [], casa = Object.fromEntries(cs.map(x => [x.id, x.cidade_atual])), evs = [];
    for (const x of (v.data || [])) {
      const fim = x.data_volta || x.data_ida; if (fim < D) continue;
      if (x.tipo === 'voo') {
        if (x.data_ida === D) evs.push({x, k: 'rota', sent: 'ida', o: x.origem || casa[x.cliente_id], d: x.destino, h: x.hora_ida});
        else if (x.data_volta === D) evs.push({x, k: 'rota', sent: 'volta', o: x.destino, d: x.origem || casa[x.cliente_id], h: x.hora_volta});
        else if (x.data_ida < D && x.data_volta > D) evs.push({x, k: 'estadia', onde: x.destino});
      } else if (x.tipo === 'hospedagem') { if (x.data_ida <= D && fim >= D) evs.push({x, k: 'ponto', nome: x.fornecedor, onde: x.destino});
      } else if (x.tipo === 'cruzeiro') { if (x.data_ida === D && x.origem) evs.push({x, k: 'rota', sent: 'ida', o: x.origem, d: x.destino, h: x.hora_ida}); else if (x.data_ida <= D && fim >= D) evs.push({x, k: 'ponto', nome: x.fornecedor || 'Cruzeiro', onde: x.destino});
      } else if (x.tipo === 'transporte') { if (x.data_ida <= D && fim >= D) evs.push({x, k: 'ponto', nome: x.fornecedor || 'Transporte', onde: x.destino}); }
    }
    const comHotel = new Set(evs.filter(e => e.x.tipo === 'hospedagem').map(e => e.x.cliente_id));
    const L2 = evs.filter(e => !(e.k === 'estadia' && comHotel.has(e.x.cliente_id))), pts = [], dados = [];
    const pop = (x, linha) => `<div style="min-width:210px"><b>${esc(cn(x.cliente_id))}</b><br>${linha}<br>${x.localizador ? 'Localizador <b>' + esc(x.localizador) + '</b><br>' : ''}<small>${esc(x.status || '')}${x.tipo === 'voo' ? (x.checkin_feito ? ' · check-in feito' : ' · check-in pendente') : ''}</small>
      <div style="margin-top:6px"><a href="portal.html?t=${x.portal_token}" target="_blank" rel="noopener">Ver roteiro completo</a> · <a href="#" onclick="Acomp.roteiro('${x.cliente_id}','${x.id}');return false">Abrir no CRM</a></div></div>`;
    if ($('mp_home')?.checked) cs.filter(x => x.lat != null).forEach(x => { L.circleMarker([x.lat, x.lng], {radius: 5, color: '#8a97ad', fillColor: '#8a97ad', fillOpacity: .7}).bindPopup(`<b>${esc(x.nome)}</b><br>${esc(x.cidade_atual || '')}`).addTo(layer); });
    let i = 0;
    for (const e of L2) {
      $('mp_info').textContent = `Localizando ${++i} de ${L2.length}…`;
      const x = e.x;
      if (e.k === 'rota') {
        const a = e.o ? await geocode(qc(e.o)) : null, b = e.d ? await geocode(qc(e.d)) : null; if (eu !== exec) return;
        const volta = e.sent === 'volta', txt = `${IC[x.tipo]} ${volta ? 'Volta' : 'Ida'}: ${esc(e.o || '?')} → ${esc(e.d || '?')}${hh(e.h) ? ' às ' + hh(e.h) : ''}${x.fornecedor ? '<br>' + esc(x.fornecedor) + (x.detalhe ? ' · ' + esc(x.detalhe) : '') : ''}`;
        dados.push({x, txt: `${IC[x.tipo]} ${volta ? 'Volta' : 'Ida'}: ${e.o || '?'} → ${e.d || '?'}${hh(e.h) ? ' às ' + hh(e.h) : ''}`, ok: !!(a && b)});
        if (a && b) {
          L.polyline([[a.lat, a.lng], [b.lat, b.lng]], {color: volta ? '#e5484d' : '#3b82f6', weight: 3, dashArray: volta ? '8 6' : undefined, opacity: .85}).bindPopup(pop(x, txt)).addTo(layer);
          [[a, e.o], [b, e.d]].forEach(([p, nm]) => L.circleMarker([p.lat, p.lng], {radius: 5, color: '#fff', weight: 1, fillColor: '#17304f', fillOpacity: 1}).bindTooltip(nm).addTo(layer));
          L.marker([(a.lat + b.lat) / 2, (a.lng + b.lng) / 2], {icon: icone(IC[x.tipo])}).bindPopup(pop(x, txt)).addTo(layer); pts.push([a.lat, a.lng], [b.lat, b.lng]);
        }
      } else {
        const p = (e.nome && e.onde ? await geocode(qc(e.nome + ', ' + e.onde)) : null) || (e.onde ? await geocode(qc(e.onde)) : null); if (eu !== exec) return;
        const emoji = e.k === 'estadia' ? '📍' : IC[x.tipo], lin = e.k === 'estadia' ? `📍 Em viagem em ${esc(e.onde || '?')}` : `${IC[x.tipo]} ${esc(e.nome || x.tipo)}${e.onde ? ' · ' + esc(e.onde) : ''}<br>${x.data_volta ? 'até ' + dt(x.data_volta) : ''}`;
        dados.push({x, txt: e.k === 'estadia' ? `📍 Em viagem em ${e.onde || '?'}` : `${IC[x.tipo]} ${e.nome || x.tipo}${e.onde ? ' (' + e.onde + ')' : ''}${x.data_volta ? ' · até ' + dt(x.data_volta) : ''}`, ok: !!p});
        if (p) { L.marker([p.lat, p.lng], {icon: icone(emoji)}).bindPopup(pop(x, lin)).addTo(layer); pts.push([p.lat, p.lng]); }
      }
    }
    if (eu !== exec) return;
    if (pts.length) map.fitBounds(pts, {padding: [40, 40], maxZoom: 9});
    const por = {}; dados.forEach(d => (por[d.x.cliente_id] = por[d.x.cliente_id] || []).push(d));
    $('mp_n').textContent = `${Object.keys(por).length} cliente(s) em viagem`;
    const sem = dados.filter(d => !d.ok).length;
    $('mp_info').textContent = sem ? `${sem} item(ns) sem localização: confira origem, destino ou nome do hotel no acompanhamento.` : '';
    $('mp_voos').innerHTML = `<h3 style="font-size:1.4rem;margin:14px 0 8px">Clientes em viagem em ${dt(D)}</h3><div class="panel"><table><tr><th>Cliente</th><th>Situação</th><th>Roteiro</th></tr>
      ${Object.entries(por).map(([cid, L3]) => `<tr><td><b>${esc(cn(cid))}</b></td><td>${L3.map(d => esc(d.txt) + (d.ok ? '' : ' <small style="color:var(--bad)">(sem localização)</small>')).join('<br>')}</td><td><a href="portal.html?t=${L3[0].x.portal_token}" target="_blank" rel="noopener">Ver roteiro</a> · <a href="#" onclick="Acomp.roteiro('${cid}','${L3[0].x.id}');return false">CRM</a></td></tr>`).join('') || '<tr><td colspan="3">Nenhum cliente em viagem nesta data.</td></tr>'}</table></div>`;
  }

  async function localizar() {
    const btn = $('mp_btn'); btn.disabled = true;
    const {data} = await sb.from('clientes').select('id,cidade_atual').is('lat', null).not('cidade_atual', 'is', null); let n = 0;
    for (const x of (data || [])) { btn.textContent = `Localizando ${++n} de ${data.length}…`; const p = await geocode(qc(x.cidade_atual)); if (p) await sb.from('clientes').update({lat: p.lat, lng: p.lng}).eq('id', x.id); }
    btn.disabled = false; btn.textContent = 'Localizar cidades dos clientes'; toast('Localização concluída.'); desenhar();
  }
  window.Mapa = {localizar, desenhar, hoje: () => { $('mp_data').value = hojeISO(); desenhar(); }, dia: k => { $('mp_data').value = add($('mp_data').value || hojeISO(), k); desenhar(); }};
  window.EXTRA = Object.assign(window.EXTRA || {}, {mapa: {l: 'Mapa de viagens', run}});
})();
