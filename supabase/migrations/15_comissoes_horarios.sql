-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 15: comissão automática (a confirmar) e horário do voo de volta. Rode depois da Fase 14.
alter table viagens add column if not exists hora_volta time;

-- Comissões: novo estado "rascunho" (a confirmar) criado automaticamente na venda
alter table comissoes add column if not exists obs text;
alter table comissoes drop constraint if exists comissoes_status_check;
alter table comissoes add constraint comissoes_status_check check (status in ('rascunho','pendente','paga'));
alter table comissoes alter column status set default 'rascunho';

drop policy if exists "ver_comissoes" on comissoes;
create policy "ver_comissoes" on comissoes for select using (
  exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro'))
  or (vendedor_id = auth.uid() and status <> 'rascunho'));

-- Ao lançar (ou alterar) uma venda, cria/atualiza o rascunho da comissão
create or replace function comissao_auto() returns trigger language plpgsql security definer set search_path = public as $$
declare v_pct numeric; v_base numeric;
begin
  v_base := coalesce(new.valor, 0) * coalesce(new.comissao_pct, 10) / 100;
  select coalesce(comissao_pct, 0) into v_pct from profiles where id = new.vendedor;
  v_pct := coalesce(v_pct, 0);
  if tg_op = 'INSERT' then
    insert into comissoes(venda_id, vendedor_id, base, pct, valor, status)
    values (new.id, new.vendedor, v_base, v_pct, v_base * v_pct / 100, 'rascunho') on conflict (venda_id) do nothing;
  else
    update comissoes set base = v_base, vendedor_id = new.vendedor, pct = v_pct, valor = v_base * v_pct / 100
     where venda_id = new.id and status = 'rascunho';
  end if;
  return new;
end $$;
drop trigger if exists trg_comissao_auto on vendas;
create trigger trg_comissao_auto after insert or update of valor, comissao_pct, vendedor on vendas
  for each row execute function comissao_auto();

-- "Gerar comissões" passa a criar rascunhos para vendas sem comissão
create or replace function gerar_comissoes() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')) then raise exception 'sem permissao'; end if;
  insert into comissoes(venda_id, vendedor_id, base, pct, valor, status)
  select v.id, v.vendedor, v.valor * coalesce(v.comissao_pct, 10) / 100, coalesce(p.comissao_pct, 0),
         v.valor * coalesce(v.comissao_pct, 10) / 100 * coalesce(p.comissao_pct, 0) / 100, 'rascunho'
    from vendas v left join profiles p on p.id = v.vendedor
   where v.valor > 0 and not exists(select 1 from comissoes c where c.venda_id = v.id);
  get diagnostics n = row_count;
  return n;
end $$;

-- Ajustar valor/percentual e (opcionalmente) confirmar a comissão
create or replace function atualizar_comissao(cid uuid, novo_valor numeric, novo_pct numeric, confirmar boolean, nova_obs text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')) then raise exception 'sem permissao'; end if;
  update comissoes set valor = coalesce(novo_valor, valor), pct = coalesce(novo_pct, pct), obs = coalesce(nova_obs, obs),
         status = case when confirmar and status = 'rascunho' then 'pendente' else status end
   where id = cid and status <> 'paga';
end $$;
grant execute on function atualizar_comissao(uuid, numeric, numeric, boolean, text) to authenticated;
