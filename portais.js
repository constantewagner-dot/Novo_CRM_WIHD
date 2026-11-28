// WIHD CRM - Portal do cliente: criar e compartilhar o link de cada cliente
(function () {
  let rows = {}, q = '';
  const link = t => location.origin + location.pathname.replace(/[^/]*$/, '') + 'cliente.html?t=' + t;
  async function carregar() { const {data} = await sb.from('portais').select('*'); rows = Object.fromEntries((data || []).map(p => [p.cliente_id, p])); }
  async function garantir(cid) {
    if (!rows[cid]) { const {data, error} = await sb.from('portais').insert({cliente_id: cid}).select().single(); if (error) { toast(error.message, 1); return null; } rows[cid] = data; }
    else if (!rows[cid].ativo) { await sb.from('portais').update({ativo: true}).eq('cliente_id', cid); rows[cid].ativo = true; }
    return rows[cid].token;
  }
  async function run() { await carregar(); show(); }
  function show() {
    const L = clientes.filter(c => !q || c.nome.toLowerCase().includes(q));
    const fl = (c, k, l) => `<label style="margin-right:8px;white-space:nowrap"><input type="checkbox" ${rows[c.id][k] ? 'checked' : ''} onchange="Portais.flag('${c.id}','${k}',this.checked)"> ${l}</label>`;
    $('view').innerHTML = `<div class="bar"><input id="pt_q" placeholder="Buscar cliente…" value="${esc(q)}" oninput="Portais.busca(this.value)"></div>
      <p style="color:var(--mut)">Cada cliente tem um link próprio e privado. Nele ele vê viagens, orçamentos, milhas e conversa com a agência. Marque o que cada um pode ver.</p>
      <div class="panel"><table><tr><th>Cliente</th><th>Portal</th><th>Mostrar</th><th></th></tr>
      ${L.map(c => { const p = rows[c.id]; return `<tr><td>${esc(c.nome)}</td><td>${p ? `<span class="tag">${p.ativo ? 'Ativo' : 'Desativado'}</span>` : '—'}</td>
        <td>${p ? fl(c, 'mostrar_viagens', 'Viagens') + fl(c, 'mostrar_orcamentos', 'Orçamentos') + fl(c, 'mostrar_milhas', 'Milhas') + fl(c, 'mostrar_chat', 'Chat') : ''}</td>
        <td>${p ? `<button class="btn sm gold" onclick="Portais.copiar('${c.id}')">Copiar link</button> <button class="btn sm sec" onclick="Portais.abrir('${c.id}')">Abrir</button> <button class="btn sm sec" onclick="Portais.zap('${c.id}')">WhatsApp</button> <button class="btn sm ${p.ativo ? 'bad' : 'sec'}" onclick="Portais.ativo('${c.id}',${!p.ativo})">${p.ativo ? 'Desativar' : 'Ativar'}</button>` : `<button class="btn sm gold" onclick="Portais.criar('${c.id}')">Criar portal</button>`}</td></tr>`; }).join('') || '<tr><td colspan="4">Nenhum cliente.</td></tr>'}</table></div>`;
    if (q) { const i = $('pt_q'); i.focus(); i.setSelectionRange(q.length, q.length); }
  }
  async function criar(id) { if (await garantir(id)) { toast('Portal criado.'); show(); } }
  async function copiar(id) { const t = await garantir(id); if (t) navigator.clipboard.writeText(link(t)).then(() => toast('Link do portal copiado.'), () => toast(link(t))); }
  async function abrir(id) { const t = await garantir(id); if (t) window.open(link(t), '_blank'); }
  async function zap(id) {
    const t = await garantir(id); if (!t) return;
    const {data} = await sb.from('clientes').select('nome,telefone').eq('id', id).single(); let tel = (data?.telefone || '').replace(/\D/g, ''); if (tel && tel.length <= 11) tel = '55' + tel;
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(`Olá, ${(data?.nome || '').split(' ')[0]}! Este é o seu portal na WIHD Milhas e Viagens, com suas viagens, orçamentos e milhas: ${link(t)}`)}`, '_blank');
  }
  async function flag(id, k, v) { const {error} = await sb.from('portais').update({[k]: v}).eq('cliente_id', id); if (error) return toast(error.message, 1); rows[id][k] = v; toast('Atualizado.'); }
  async function ativo(id, v) { const {error} = await sb.from('portais').update({ativo: v}).eq('cliente_id', id); if (error) return toast(error.message, 1); rows[id].ativo = v; show(); }
  window.Portais = {run, carregar, busca: v => { q = v.toLowerCase(); show(); }, criar, copiar, abrir, zap, flag, ativo, garantir, link: id => rows[id] ? link(rows[id].token) : null};
  window.EXTRA = Object.assign(window.EXTRA || {}, {portais: {l: 'Portal do cliente', run}});
})();
