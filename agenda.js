// WIHD CRM - Agenda com Google Agenda (login Google no navegador; nada é guardado no servidor)
(function () {
  let mes = hojeISO().slice(0, 7), tok = null, expira = 0, gcid = '', gev = [], crm = [], dia = null;
  const hex = id => String(id).replace(/-/g, ''), pd = x => String(x).padStart(2, '0');
  const maisDia = (s, k = 1) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + pd(d.getMonth() + 1) + '-' + pd(d.getDate()); };
  const fimMes = m => { const [y, mo] = m.split('-').map(Number); return m + '-' + pd(new Date(y, mo, 0).getDate()); };
  const conectado = () => tok && Date.now() < expira;
  const COR = {tarefa: 'var(--gold)', viagem: '#3b82f6', clube: '#8b5cf6', google: 'var(--mut)'};

  async function eventosCRM(ini, fim) {
    const [t, v, c] = await Promise.all([sb.from('tarefas').select('id,titulo,prazo,status,cliente_id').gte('prazo', ini).lte('prazo', fim),
      sb.from('viagens').select('id,tipo,destino,cliente_id,data_ida,data_volta,status'), sb.from('milhas_clubes').select('id,clube,programa,cliente_id,renovacao').gte('renovacao', ini).lte('renovacao', fim)]);
    const E = [];
    (t.data || []).filter(x => x.status !== 'concluida').forEach(x => E.push({id: 't' + hex(x.id), dia: x.prazo, titulo: '✅ ' + x.titulo, desc: x.cliente_id ? cn(x.cliente_id) : '', cor: 'tarefa'}));
    (v.data || []).filter(x => x.status !== 'Cancelado').forEach(x => { const r = `${x.tipo}: ${x.destino || ''} — ${cn(x.cliente_id)}`;
      if (x.data_ida >= ini && x.data_ida <= fim) E.push({id: 'i' + hex(x.id), dia: x.data_ida, titulo: '🛫 ' + r, cor: 'viagem'});
      if (x.data_volta && x.data_volta >= ini && x.data_volta <= fim) E.push({id: 'v' + hex(x.id), dia: x.data_volta, titulo: '🛬 ' + r, cor: 'viagem'}); });
    (c.data || []).forEach(x => E.push({id: 'c' + hex(x.id), dia: x.renovacao, titulo: `👑 Renovação ${x.clube || x.programa} — ${cn(x.cliente_id)}`, cor: 'clube'}));
    return E;
  }
  async function G(path, opt = {}) {
    const r = await fetch('https://www.googleapis.com/calendar/v3/' + path, {...opt, headers: {Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json'}});
    return {status: r.status, j: r.status === 204 ? {} : await r.json().catch(() => ({}))};
  }

  async function run() {
    const c = await sb.from('config_app').select('google_client_id').maybeSingle(); gcid = c.data?.google_client_id || '';
    await carregar();
  }
  async function carregar() {
    crm = await eventosCRM(mes + '-01', fimMes(mes)); gev = [];
    if (conectado()) { const {status, j} = await G(`calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(mes + '-01T00:00:00Z')}&timeMax=${encodeURIComponent(maisDia(fimMes(mes)) + 'T00:00:00Z')}`);
      if (status === 200) gev = (j.items || []).filter(e => !/^[tivc][0-9a-f]{32}$/.test(e.id)).map(e => ({dia: (e.start.date || e.start.dateTime || '').slice(0, 10), titulo: e.summary || '(sem título)', cor: 'google'})); else if (status === 401) tok = null; }
    desenha();
  }
  function desenha() {
    const [y, mo] = mes.split('-').map(Number), ini = new Date(y, mo - 1, 1).getDay(), dias = new Date(y, mo, 0).getDate(), ev = crm.concat(gev), hoje = hojeISO();
    let cel = ''; for (let i = 0; i < ini; i++) cel += '<div></div>';
    for (let d = 1; d <= dias; d++) { const k = `${mes}-${pd(d)}`, L = ev.filter(e => e.dia === k);
      cel += `<div onclick="Agenda.dia('${k}')" style="min-height:84px;padding:4px 6px;border-radius:8px;background:var(--card);border:1px solid ${k === hoje ? 'var(--gold)' : 'var(--ln)'};cursor:pointer;${k === dia ? 'outline:2px solid var(--gold)' : ''}"><b style="font-size:.85rem">${d}</b>
        ${L.slice(0, 3).map(e => `<div style="font-size:.72rem;border-left:3px solid ${COR[e.cor]};padding-left:4px;margin-top:2px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${esc(e.titulo)}</div>`).join('')}${L.length > 3 ? `<small>+${L.length - 3}</small>` : ''}</div>`; }
    const sel = dia ? ev.filter(e => e.dia === dia) : [];
    $('view').innerHTML = `<div class="bar" style="flex-wrap:wrap"><button class="btn sm sec" onclick="Agenda.mes(-1)">‹</button><b style="align-self:center;min-width:130px;text-align:center">${mes.slice(5)}/${mes.slice(0, 4)}</b><button class="btn sm sec" onclick="Agenda.mes(1)">›</button>
      ${conectado() ? `<button class="btn gold" onclick="Agenda.enviar()">Enviar CRM → Google Agenda</button><span class="tag" style="align-self:center">Google conectado</span>` : `<button class="btn gold" onclick="Agenda.conectar()">Conectar Google Agenda</button>`}
      ${me.role === 'admin' ? '<button class="btn sec" onclick="Agenda.config()">Configurar Google</button>' : ''}</div>
      <p style="color:var(--mut);margin:0 0 8px"><span style="color:var(--gold)">●</span> Tarefas &nbsp; <span style="color:#3b82f6">●</span> Viagens &nbsp; <span style="color:#8b5cf6">●</span> Clubes de milhas &nbsp; <span>●</span> Eventos do Google</p>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px"><b>Dom</b><b>Seg</b><b>Ter</b><b>Qua</b><b>Qui</b><b>Sex</b><b>Sáb</b>${cel}</div>
      ${dia ? `<div class="panel" style="padding:14px;margin-top:12px"><b>${dt(dia)}</b>${sel.map(e => `<div style="margin-top:6px"><span style="color:${COR[e.cor]}">●</span> ${esc(e.titulo)}${e.desc ? ` <small style="color:var(--mut)">${esc(e.desc)}</small>` : ''}</div>`).join('') || '<div style="color:var(--mut)">Nada neste dia.</div>'}</div>` : ''}`;
  }
  async function carregarGSI() { if (window.google?.accounts?.oauth2) return; await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
  async function conectar() {
    if (!gcid) return toast('O administrador precisa informar o Client ID do Google em “Configurar Google”.', 1);
    try { await carregarGSI(); } catch (e) { return toast('Não foi possível carregar o login do Google.', 1); }
    google.accounts.oauth2.initTokenClient({client_id: gcid, scope: 'https://www.googleapis.com/auth/calendar.events', callback: r => { if (r.error) return toast('Google: ' + r.error, 1); tok = r.access_token; expira = Date.now() + (r.expires_in - 60) * 1000; toast('Google Agenda conectado.'); carregar(); }}).requestAccessToken({prompt: ''});
  }
  async function enviar() {
    if (!conectado()) return toast('Conecte o Google Agenda primeiro.', 1);
    const h = hojeISO(), E = await eventosCRM(maisDia(h, -7), maisDia(h, 180)); let ok = 0, falha = 0;
    for (const e of E) {
      const body = {summary: e.titulo, description: (e.desc || '') + '\nGerado pelo CRM WIHD', start: {date: e.dia}, end: {date: maisDia(e.dia)}};
      let r = await G('calendars/primary/events', {method: 'POST', body: JSON.stringify({id: e.id, ...body})});
      if (r.status === 409) r = await G('calendars/primary/events/' + e.id, {method: 'PUT', body: JSON.stringify({...body, status: 'confirmed'})});
      r.status < 300 ? ok++ : falha++;
    }
    toast(`${ok} evento(s) enviados ao Google Agenda${falha ? `, ${falha} com erro` : ''}.`, !!falha); carregar();
  }
  function config() {
    $('dt').textContent = 'Google Agenda';
    $('db').innerHTML = `<div class="w"><label>Client ID do Google (OAuth, tipo “Aplicativo da Web”)</label><input id="g_id" value="${esc(gcid)}" placeholder="123456-abc.apps.googleusercontent.com"></div>
      <div class="w" style="color:var(--mut);font-size:.9rem">Como obter: console.cloud.google.com › novo projeto › ativar “Google Calendar API” › Tela de consentimento (externo, modo teste, adicione os e-mails da equipe) › Credenciais › ID do cliente OAuth › Aplicativo da Web › Origens JavaScript autorizadas: <b>${esc(location.origin)}</b>.</div>`;
    $('df').innerHTML = '<button class="btn sec" onclick="dlg.close()">Cancelar</button><button class="btn gold" onclick="Agenda.salvar()">Salvar</button>'; $('dlg').showModal();
  }
  async function salvar() { const v = $('g_id').value.trim(), {error} = await sb.from('config_app').update({google_client_id: v || null}).eq('id', 1); if (error) return toast(error.message, 1); gcid = v; $('dlg').close(); toast('Salvo.'); }

  window.Agenda = {mes: k => { const [y, m] = mes.split('-').map(Number), d = new Date(y, m - 1 + k, 1); mes = d.getFullYear() + '-' + pd(d.getMonth() + 1); dia = null; carregar(); }, dia: k => { dia = k; desenha(); }, conectar, enviar, config, salvar};
  window.EXTRA = Object.assign(window.EXTRA || {}, {agenda: {l: 'Agenda', run}});
})();
