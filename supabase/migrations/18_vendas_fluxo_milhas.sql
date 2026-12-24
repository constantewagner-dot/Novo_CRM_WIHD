-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 18: venda completa (portal de emissão, comissões por valor ou %, pagamentos, itens do pacote),
-- aprovação que gera todo o fluxo, e gestão de milhas (validade, categoria, emissão que debita saldo, portal do cliente).

-- ===== Vendas =====
alter table vendas add column if not exists portal_emissao text, add column if not exists data_pagamento date,
  add column if not exists ag_modo text default 'pct',      -- comissão da agência: 'pct' (% do valor da venda, em comissao_pct) ou 'valor' (R$ em ag_valor)
  add column if not exists ag_valor numeric,
  add column if not exists vend_modo text default 'pct',    -- comissão do vendedor: 'pct' (% da comissão da agência) ou 'valor' (R$); vend_valor nulo = % padrão do vendedor
  add column if not exists vend_valor numeric,
  add column if not exists parcelas int default 1, add column if not exists taxa_cartao_pct numeric default 0,
  add column if not exists imposto_pct numeric default 0, add column if not exists custo_itens numeric default 0;
alter table transacoes add column if not exists forma_pagamento text;

-- ===== Itens do pacote (cada compra que compõe o pacote) =====
create table if not exists venda_itens (
  id uuid primary key default gen_random_uuid(), venda_id uuid not null references vendas on delete cascade,
  tipo text default 'outro', descricao text, comprado_em text,           -- onde foi comprado (portal, site, loja, fornecedor)
  custo numeric not null default 0, forma_pagamento text, data_compra date, data_pagamento date, pago boolean default false,
  observacoes text, criado_em timestamptz default now());
alter table transacoes add column if not exists item_id uuid references venda_itens on delete cascade;
alter table venda_itens enable row level security;
drop policy if exists "staff_all" on venda_itens;
create policy "staff_all" on venda_itens for all using (is_staff()) with check (is_staff());
grant select, insert, update, delete on venda_itens to authenticated;

create or replace function itens_custo() returns trigger language plpgsql security definer set search_path = public as $$
declare vid uuid := case when tg_op = 'DELETE' then old.venda_id else new.venda_id end;
begin
  update vendas set custo_itens = (select coalesce(sum(custo), 0) from venda_itens where venda_id = vid) where id = vid;
  if tg_op = 'DELETE' then return old; end if; return new;
end $$;
drop trigger if exists trg_itens_custo on venda_itens;
create trigger trg_itens_custo after insert or update or delete on venda_itens for each row execute function itens_custo();

-- ===== Comissão automática (agência e vendedor, por valor ou %) =====
create or replace function comissao_auto() returns trigger language plpgsql security definer set search_path = public as $$
declare v_base numeric; v_val numeric; v_pct numeric; v_pp numeric;
begin
  v_base := case when coalesce(new.ag_modo, 'pct') = 'valor' then coalesce(new.ag_valor, 0) else coalesce(new.valor, 0) * coalesce(new.comissao_pct, 10) / 100 end;
  select coalesce(comissao_pct, 0) into v_pp from profiles where id = new.vendedor; v_pp := coalesce(v_pp, 0);
  if new.vend_valor is null then v_pct := v_pp; v_val := v_base * v_pp / 100;
  elsif coalesce(new.vend_modo, 'pct') = 'valor' then v_val := new.vend_valor; v_pct := case when v_base > 0 then round(new.vend_valor / v_base * 100, 2) else 0 end;
  else v_pct := new.vend_valor; v_val := v_base * new.vend_valor / 100; end if;
  insert into comissoes(venda_id, vendedor_id, base, pct, valor, status) values (new.id, new.vendedor, v_base, v_pct, v_val, 'rascunho')
  on conflict (venda_id) do update set base = excluded.base, vendedor_id = excluded.vendedor_id, pct = excluded.pct, valor = excluded.valor where comissoes.status = 'rascunho';
  return new;
end $$;
drop trigger if exists trg_comissao_auto on vendas;
create trigger trg_comissao_auto after insert or update of valor, comissao_pct, vendedor, ag_modo, ag_valor, vend_modo, vend_valor on vendas
  for each row execute function comissao_auto();

create or replace function gerar_comissoes() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')) then raise exception 'sem permissao'; end if;
  with x as (update vendas set vendedor = vendedor where valor > 0 and not exists(select 1 from comissoes c where c.venda_id = vendas.id) returning 1)
  select count(*) into n from x;
  return n;
end $$;

create or replace function atualizar_comissao2(cid uuid, novo_base numeric, novo_pct numeric, novo_valor numeric, confirmar boolean, nova_obs text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')) then raise exception 'sem permissao'; end if;
  update comissoes set base = coalesce(novo_base, base), pct = coalesce(novo_pct, pct), valor = coalesce(novo_valor, valor), obs = coalesce(nova_obs, obs),
         status = case when confirmar and status = 'rascunho' then 'pendente' else status end
   where id = cid and status <> 'paga';
end $$;
grant execute on function atualizar_comissao2(uuid, numeric, numeric, numeric, boolean, text) to authenticated;

-- ===== Aprovação do negócio: gera venda, contas a receber, comissão, acompanhamento e pós-venda (tudo ou nada) =====
create or replace function aprovar_negocio(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare n negocios; v_id uuid; nparc int; val numeric; base numeric; i int; d0 date; dv date; dp date; pg boolean; tipo text; vend uuid; modo text;
begin
  if not is_staff() then raise exception 'sem permissao'; end if;
  select * into n from negocios where id = (p->>'negocio_id')::uuid;
  if n.id is null then raise exception 'Negócio não encontrado.'; end if;
  if exists(select 1 from vendas where negocio_id = n.id) then raise exception 'Este negócio já possui venda registrada.'; end if;
  nparc := greatest(coalesce(nullif(p->>'parcelas', '')::int, 1), 1); val := coalesce(nullif(p->>'valor', '')::numeric, 0);
  d0 := coalesce(nullif(p->>'primeiro_venc', '')::date, current_date); dv := coalesce(nullif(p->>'data_venda', '')::date, current_date);
  dp := nullif(p->>'data_pagamento', '')::date; pg := coalesce((p->>'pago')::boolean, false);
  tipo := coalesce(nullif(p->>'tipo_viagem', ''), 'voo'); vend := coalesce(nullif(p->>'vendedor', '')::uuid, auth.uid()); modo := coalesce(nullif(p->>'ag_modo', ''), 'pct');
  insert into vendas(cliente_id, negocio_id, data_venda, servico, destino, localizador, portal_emissao, valor, milhas, cpm, taxas, custo_outros,
                     comissao_pct, ag_modo, ag_valor, vend_modo, vend_valor, forma_pagamento, parcelas, data_pagamento, pgto_status, observacoes, vendedor)
  values (n.cliente_id, n.id, dv, n.servico, coalesce(nullif(p->>'destino', ''), n.titulo), nullif(p->>'localizador', ''), nullif(p->>'portal_emissao', ''), val,
          coalesce(nullif(p->>'milhas', '')::bigint, 0), nullif(p->>'cpm', '')::numeric, coalesce(nullif(p->>'taxas', '')::numeric, 0), coalesce(nullif(p->>'custo', '')::numeric, 0),
          case when modo = 'pct' then coalesce(nullif(p->>'ag_valor', '')::numeric, 10) else 10 end, modo, case when modo = 'valor' then nullif(p->>'ag_valor', '')::numeric end,
          coalesce(nullif(p->>'vend_modo', ''), 'pct'), nullif(p->>'vend_valor', '')::numeric, nullif(p->>'forma_pagamento', ''), nparc, dp,
          case when pg then 'Pago' else 'Pendente' end, n.descricao, vend)
  returning id into v_id;
  base := floor(val / nparc * 100) / 100;
  for i in 1..nparc loop
    insert into transacoes(tipo, categoria, descricao, valor, data, vencimento, pago, pago_em, cliente_id, venda_id, negocio_id, forma_pagamento, novo)
    values ('receita', 'Venda', n.titulo || case when nparc > 1 then format(' — parcela %s/%s', i, nparc) else '' end,
            case when i = nparc then round(val - base * (nparc - 1), 2) else base end, dv, (d0 + make_interval(months => i - 1))::date,
            pg, case when pg then coalesce(dp, current_date) end, n.cliente_id, v_id, n.id, nullif(p->>'forma_pagamento', ''), true);
  end loop;
  insert into viagens(cliente_id, venda_id, negocio_id, tipo, destino, localizador, valor, status, notas, novo)
  values (n.cliente_id, v_id, n.id, tipo, coalesce(nullif(p->>'destino', ''), n.titulo), nullif(p->>'localizador', ''), val, 'Pendente', n.descricao, true);
  insert into negocios(cliente_id, titulo, servico, valor, funil, etapa, descricao)
  select n.cliente_id, n.titulo, n.servico, val, 'Pós-Venda', 'Aguardando Viagem', n.descricao
   where not exists(select 1 from negocios x where x.cliente_id = n.cliente_id and x.titulo = n.titulo and x.funil = 'Pós-Venda');
  update negocios set valor = val, etapa = 'Aprovado' where id = n.id;
  return v_id;
end $$;
grant execute on function aprovar_negocio(jsonb) to authenticated;

-- ===== Milhas: validade, categoria, limite de passageiros, emissão que debita o saldo =====
alter table milhas_contas add column if not exists validade date, add column if not exists categoria text, add column if not exists limite_passageiros_ano int;
alter table milhas_emissoes add column if not exists conta_id uuid references milhas_contas on delete set null, add column if not exists passageiro text;
alter table milhas_movimentos add column if not exists validade date, add column if not exists emissao_id uuid references milhas_emissoes on delete cascade;

create or replace function emissao_mov() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then delete from milhas_movimentos where emissao_id = old.id; end if;
  if new.conta_id is not null and coalesce(new.milhas, 0) > 0 then
    insert into milhas_movimentos(conta_id, tipo, quantidade, custo, data, descricao, emissao_id)
    values (new.conta_id, 'emissao', -new.milhas, 0, new.data, 'Emissão ' || coalesce(new.origem, '') || ' → ' || coalesce(new.destino, '') || coalesce(' · ' || new.localizador, ''), new.id);
  end if;
  return new;
end $$;
drop trigger if exists trg_emissao_mov on milhas_emissoes;
create trigger trg_emissao_mov after insert or update on milhas_emissoes for each row execute function emissao_mov();

-- ===== Portal do cliente: milhas completas (validade, categoria, clubes, emissões) =====
create or replace function portal_cliente(t uuid) returns json language plpgsql security definer set search_path = public as $$
declare p portais; c clientes; atend text;
begin
  select * into p from portais where token = t and ativo;
  if p.id is null then return null; end if;
  select * into c from clientes where id = p.cliente_id;
  select pr.nome into atend from wa_conversas w join profiles pr on pr.id = w.atendente_id where w.cliente_id = c.id order by w.ultima_em desc nulls last limit 1;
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
        'valor_milheiro', (select coalesce(valor_milha, 0.025) * 1000 from config_app limit 1),
        'contas', coalesce((select json_agg(json_build_object('programa', k.programa, 'saldo', k.saldo, 'validade', k.validade, 'categoria', k.categoria) order by k.programa) from milhas_contas k where k.cliente_id = c.id), '[]'::json),
        'movimentos', coalesce((select json_agg(x) from (select m.data, m.tipo, m.quantidade, m.validade, k.programa, m.descricao from milhas_movimentos m join milhas_contas k on k.id = m.conta_id
            where k.cliente_id = c.id and not m.agendado order by m.data desc, m.criado_em desc limit 60) x), '[]'::json),
        'clubes', coalesce((select json_agg(json_build_object('clube', cl.clube, 'programa', cl.programa, 'milhas_mensais', cl.milhas_mensais, 'renovacao', cl.renovacao) order by cl.renovacao) from milhas_clubes cl where cl.cliente_id = c.id), '[]'::json),
        'emissoes', coalesce((select json_agg(x) from (select e.data, e.origem, e.destino, e.programa, e.milhas, e.taxas, e.valor_mercado, e.localizador from milhas_emissoes e where e.cliente_id = c.id order by e.data desc limit 15) x), '[]'::json)) else null end
  );
end $$;
