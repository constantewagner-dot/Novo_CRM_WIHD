-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 19: roteiro completo da viagem (CRM, portal do cliente e link da viagem).
alter table viagens add column if not exists observacao_cliente text;   -- texto que o cliente vê no roteiro (as "notas" continuam internas)

-- Componentes da viagem de um cliente, só com o que o cliente pode ver (sem valores nem notas internas)
create or replace function portal_comps(cid uuid) returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', x.id, 'tipo', x.tipo, 'origem', x.origem, 'destino', x.destino, 'fornecedor', x.fornecedor, 'localizador', x.localizador,
         'detalhe', x.detalhe, 'data_ida', x.data_ida, 'data_volta', x.data_volta, 'hora_ida', x.hora_ida, 'hora_volta', x.hora_volta, 'status', x.status,
         'checkin_feito', x.checkin_feito, 'venda_id', x.venda_id, 'token', x.portal_token, 'info', x.observacao_cliente) order by x.data_ida), '[]'::json)
    from viagens x where x.cliente_id = cid and x.status <> 'Cancelado'
$$;
revoke execute on function portal_comps(uuid) from public, anon, authenticated;

-- Link da viagem: mostra o roteiro completo da viagem a que o componente pertence
create or replace function portal_roteiro(t uuid) returns json language plpgsql security definer set search_path = public as $$
declare v viagens; atend text;
begin
  select * into v from viagens where portal_token = t;
  if v.id is null then return null; end if;
  select pr.nome into atend from wa_conversas w join profiles pr on pr.id = w.atendente_id where w.cliente_id = v.cliente_id order by w.ultima_em desc nulls last limit 1;
  return json_build_object('atual', v.id, 'cliente', (select json_build_object('nome', c.nome) from clientes c where c.id = v.cliente_id),
    'agencia', (select json_build_object('nome', ag_nome, 'telefone', ag_telefone, 'email', ag_email, 'site', ag_site) from config_app limit 1),
    'atendente', atend, 'componentes', portal_comps(v.cliente_id));
end $$;
grant execute on function portal_roteiro(uuid) to anon, authenticated;

-- Portal do cliente: todas as viagens com o roteiro completo
create or replace function portal_cliente_roteiros(t uuid) returns json language plpgsql security definer set search_path = public as $$
declare p portais;
begin
  select * into p from portais where token = t and ativo and mostrar_viagens;
  if p.id is null then return null; end if;
  return portal_comps(p.cliente_id);
end $$;
grant execute on function portal_cliente_roteiros(uuid) to anon, authenticated;
