-- sentinel: to_regclass('public.portais') is not null
-- WIHD CRM - Fase 12: portal do cliente, atendimento no WhatsApp e Google Agenda. Rode depois da Fase 11.

alter table wa_conversas add column if not exists atendente_id uuid references profiles on delete set null;
alter table config_app add column if not exists google_client_id text;

-- Um portal por cliente, com link único (token) e opções do que mostrar
create table portais (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null unique references clientes on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  ativo boolean default true, mostrar_viagens boolean default true, mostrar_orcamentos boolean default true,
  mostrar_milhas boolean default true, mostrar_chat boolean default true, criado_em timestamptz default now()
);
alter table portais enable row level security;
create policy "staff_select" on portais for select using (is_staff());
create policy "staff_insert" on portais for insert with check (is_staff());
create policy "staff_update" on portais for update using (is_staff());
create policy "admin_delete" on portais for delete using (is_admin());
grant select, insert, update, delete on portais to authenticated;

-- Dados do portal (acesso pelo token, sem login)
create function portal_cliente(t uuid) returns json language plpgsql security definer set search_path = public as $$
declare p portais; c clientes; atend text;
begin
  select * into p from portais where token = t and ativo;
  if p.id is null then return null; end if;
  select * into c from clientes where id = p.cliente_id;
  select pr.nome into atend from wa_conversas w join profiles pr on pr.id = w.atendente_id
   where w.cliente_id = c.id order by w.ultima_em desc nulls last limit 1;
  return json_build_object(
    'cliente', json_build_object('nome', c.nome),
    'flags', json_build_object('viagens', p.mostrar_viagens, 'orcamentos', p.mostrar_orcamentos, 'milhas', p.mostrar_milhas, 'chat', p.mostrar_chat),
    'agencia', (select json_build_object('nome', ag_nome, 'telefone', ag_telefone, 'email', ag_email, 'site', ag_site) from config_app limit 1),
    'atendente', atend,
    'viagens', case when p.mostrar_viagens then coalesce((select json_agg(json_build_object('tipo', v.tipo, 'destino', v.destino, 'fornecedor', v.fornecedor,
        'localizador', v.localizador, 'detalhe', v.detalhe, 'data_ida', v.data_ida, 'data_volta', v.data_volta, 'status', v.status, 'token', v.portal_token) order by v.data_ida)
        from viagens v where v.cliente_id = c.id and v.status <> 'Cancelado'), '[]'::json) else '[]'::json end,
    'orcamentos', case when p.mostrar_orcamentos then coalesce((select json_agg(json_build_object('codigo', o.codigo, 'titulo', o.titulo, 'valor_final', o.valor_final, 'status', o.status, 'token', o.token) order by o.atualizado_em desc)
        from orcamentos o where o.cliente_id = c.id and o.status <> 'rascunho'), '[]'::json) else '[]'::json end,
    'milhas', case when p.mostrar_milhas then json_build_object(
        'contas', coalesce((select json_agg(json_build_object('programa', k.programa, 'saldo', k.saldo) order by k.programa) from milhas_contas k where k.cliente_id = c.id), '[]'::json),
        'movimentos', coalesce((select json_agg(x) from (select m.data, m.tipo, m.quantidade, k.programa, m.descricao from milhas_movimentos m join milhas_contas k on k.id = m.conta_id
            where k.cliente_id = c.id and not m.agendado order by m.data desc, m.criado_em desc limit 40) x), '[]'::json)) else null end
  );
end $$;

-- Chat do portal: mesma conversa do WhatsApp
create function portal_chat_listar(t uuid) returns json language plpgsql security definer set search_path = public as $$
declare p portais; conv uuid;
begin
  select * into p from portais where token = t and ativo and mostrar_chat;
  if p.id is null then return null; end if;
  select id into conv from wa_conversas where cliente_id = p.cliente_id order by ultima_em desc nulls last limit 1;
  if conv is null then return '[]'::json; end if;
  return coalesce((select json_agg(x order by x.criado_em) from (select m.direcao, m.texto, m.criado_em, pr.nome as autor
     from wa_mensagens m left join profiles pr on pr.id = m.autor where m.conversa_id = conv order by m.criado_em desc limit 100) x), '[]'::json);
end $$;

create function portal_chat_enviar(t uuid, texto text) returns boolean language plpgsql security definer set search_path = public as $$
declare p portais; c clientes; conv uuid; tel text; msg text := left(trim(coalesce(texto, '')), 1000);
begin
  if msg = '' then return false; end if;
  select * into p from portais where token = t and ativo and mostrar_chat;
  if p.id is null then return false; end if;
  select id into conv from wa_conversas where cliente_id = p.cliente_id order by ultima_em desc nulls last limit 1;
  if conv is null then
    select * into c from clientes where id = p.cliente_id;
    tel := regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g');
    if length(tel) between 10 and 11 then tel := '55' || tel; end if;
    if length(tel) >= 12 then
      select id into conv from wa_conversas where telefone = tel;
      if conv is not null then update wa_conversas set cliente_id = p.cliente_id where id = conv and cliente_id is null; end if;
    else tel := 'portal-' || left(replace(p.token::text, '-', ''), 12); end if;
    if conv is null then
      insert into wa_conversas(cliente_id, telefone, nome) values (p.cliente_id, tel, c.nome) returning id into conv;
    end if;
  end if;
  if (select count(*) from wa_mensagens where conversa_id = conv and status = 'portal' and criado_em > now() - interval '1 minute') > 10 then return false; end if;
  insert into wa_mensagens(conversa_id, direcao, texto, status, autor) values (conv, 'in', msg, 'portal', null);
  return true;
end $$;

grant execute on function portal_cliente(uuid), portal_chat_listar(uuid), portal_chat_enviar(uuid, text) to anon, authenticated;
