-- WIHD CRM - TODOS OS SCRIPTS NA ORDEM (alternativa manual). Cole no SQL Editor e execute UMA vez.
-- Se você usa o workflow do GitHub (veja o README), NÃO precisa deste arquivo.

-- ================= 01_schema =================
-- sentinel: to_regclass('public.clientes') is not null
-- WIHD Milhas e Viagens CRM - Fase 1
-- Cole no Supabase: SQL Editor > New query > Run

create extension if not exists pgcrypto;

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  nome text, role text not null default 'vendedor' check (role in ('admin','vendedor','financeiro')),
  ativo boolean default true, criado_em timestamptz default now()
);

create table clientes (
  id uuid primary key default gen_random_uuid(),
  codigo serial, nome text not null, email text, telefone text, cpf text,
  aniversario date, endereco text, cidade_atual text, lat numeric, lng numeric,
  observacoes text, criado_por uuid default auth.uid(), criado_em timestamptz default now()
);

create table negocios (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes on delete cascade, titulo text not null,
  servico text, valor numeric default 0, etapa text default 'Novo Lead',
  probabilidade int default 10, origem text, campanha text, descricao text,
  responsavel uuid default auth.uid(), criado_em timestamptz default now()
);

create table vendas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes on delete cascade, negocio_id uuid references negocios on delete set null,
  data_venda date default current_date, servico text, destino text,
  valor numeric not null default 0, comissao_pct numeric default 10,
  forma_pagamento text, observacoes text,
  vendedor uuid default auth.uid(), criado_em timestamptz default now()
);

-- voo, hospedagem, transporte, cruzeiro, seguro
create table viagens (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes on delete cascade, venda_id uuid references vendas on delete set null,
  tipo text not null default 'voo' check (tipo in ('voo','hospedagem','transporte','cruzeiro','seguro')),
  destino text, fornecedor text, localizador text, data_ida date, data_volta date,
  status text default 'Pendente', checkin_feito boolean default false, notas text,
  portal_token uuid default gen_random_uuid(), criado_em timestamptz default now()
);

create table tarefas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null, descricao text, prioridade text default 'media', status text default 'pendente',
  prazo date, cliente_id uuid references clientes on delete set null, negocio_id uuid references negocios on delete set null,
  responsavel uuid default auth.uid(), criado_em timestamptz default now()
);

create table transacoes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('receita','despesa')), categoria text, descricao text,
  valor numeric not null, data date default current_date, pago boolean default false,
  venda_id uuid references vendas on delete set null, criado_em timestamptz default now()
);

-- Milhas (estrutura base; telas na Fase 2)
create table milhas_contas (
  id uuid primary key default gen_random_uuid(), cliente_id uuid references clientes on delete cascade,
  programa text not null, login text, saldo bigint default 0, observacoes text, criado_em timestamptz default now()
);
create table milhas_cartoes (
  id uuid primary key default gen_random_uuid(), cliente_id uuid references clientes on delete cascade,
  banco text, bandeira text, final text, pontos_por_real numeric, programa text, criado_em timestamptz default now()
);
create table milhas_movimentos (
  id uuid primary key default gen_random_uuid(), conta_id uuid references milhas_contas on delete cascade,
  tipo text check (tipo in ('compra','transferencia','bonus','emissao','venda','expiracao')),
  quantidade bigint not null, custo numeric default 0, data date default current_date,
  agendado boolean default false, descricao text, criado_em timestamptz default now()
);
create table milhas_clubes (
  id uuid primary key default gen_random_uuid(), conta_id uuid references milhas_contas on delete cascade,
  clube text, milhas_mensais bigint, valor_mensal numeric, renovacao date, criado_em timestamptz default now()
);

-- Primeiro usuario vira admin
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, nome, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1)),
          case when (select count(*) from profiles) = 0 then 'admin' else 'vendedor' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from profiles where id = auth.uid() and role = 'admin' and ativo) $$;
create function is_staff() returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from profiles where id = auth.uid() and ativo) $$;

-- RLS: equipe ativa le/escreve; so admin apaga
do $$ declare t text; begin
  foreach t in array array['clientes','negocios','vendas','viagens','tarefas','transacoes','milhas_contas','milhas_cartoes','milhas_movimentos','milhas_clubes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "staff_select" on %I for select using (is_staff())', t);
    execute format('create policy "staff_insert" on %I for insert with check (is_staff())', t);
    execute format('create policy "staff_update" on %I for update using (is_staff())', t);
    execute format('create policy "admin_delete" on %I for delete using (is_admin())', t);
  end loop;
end $$;

alter table profiles enable row level security;
create policy "ver_perfis" on profiles for select using (is_staff());
create policy "admin_edita_perfis" on profiles for update using (is_admin());

-- Financeiro: so admin e financeiro
drop policy "staff_select" on transacoes; drop policy "staff_insert" on transacoes; drop policy "staff_update" on transacoes;
create policy "fin_all" on transacoes for all
  using (exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')))
  with check (exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')));

-- Portal do cliente: acesso por link com token (sem login)
create function portal_viagem(token uuid) returns json language sql security definer set search_path = public as $$
  select json_build_object('cliente', c.nome, 'tipo', v.tipo, 'destino', v.destino, 'fornecedor', v.fornecedor,
    'localizador', v.localizador, 'data_ida', v.data_ida, 'data_volta', v.data_volta, 'status', v.status, 'notas', v.notas)
  from viagens v join clientes c on c.id = v.cliente_id where v.portal_token = token
$$;
grant execute on function portal_viagem(uuid) to anon, authenticated;

-- ================= 02_milhas =================
-- sentinel: to_regclass('public.milhas_emissoes') is not null
-- WIHD CRM - Fase 2 (Milhas). Rode DEPOIS do schema.sql.

alter table milhas_contas add column if not exists custo_milheiro numeric default 25;
alter table milhas_cartoes add column if not exists nome text, add column if not exists limite numeric;
alter table milhas_clubes add column if not exists cliente_id uuid references clientes on delete cascade,
                          add column if not exists programa text;
alter table milhas_movimentos add column if not exists conta_destino uuid references milhas_contas on delete set null,
                              add column if not exists bonus_pct numeric default 0;

create table milhas_emissoes (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes on delete cascade, programa text, data date default current_date,
  localizador text, origem text, destino text, milhas bigint default 0, taxas numeric default 0,
  valor_mercado numeric default 0, custo_milha numeric, observacoes text, criado_em timestamptz default now()
);

-- Valor padrao da milha (R$ por milha). 0.025 = R$ 25 o milheiro
create table config_app (id int primary key default 1 check (id = 1), valor_milha numeric default 0.025);
insert into config_app default values;

do $$ declare t text; begin
  foreach t in array array['milhas_emissoes','config_app'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "staff_select" on %I for select using (is_staff())', t);
  end loop;
end $$;
create policy "staff_insert" on milhas_emissoes for insert with check (is_staff());
create policy "staff_update" on milhas_emissoes for update using (is_staff());
create policy "admin_delete" on milhas_emissoes for delete using (is_admin());
create policy "admin_config" on config_app for update using (is_admin());

-- Saldo da conta e atualizado automaticamente pelas movimentacoes
-- (quantidade negativa = saida; agendado = ainda nao afeta o saldo)
create function mov_saldo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and not new.agendado then
    update milhas_contas set saldo = saldo + new.quantidade where id = new.conta_id;
  elsif tg_op = 'UPDATE' and old.agendado and not new.agendado then
    update milhas_contas set saldo = saldo + new.quantidade where id = new.conta_id;
  elsif tg_op = 'DELETE' and not old.agendado then
    update milhas_contas set saldo = saldo - old.quantidade where id = old.conta_id;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_mov_saldo after insert or update or delete on milhas_movimentos
  for each row execute function mov_saldo();

-- ================= 03_whatsapp =================
-- sentinel: to_regclass('public.wa_conversas') is not null
-- WIHD CRM - Fase 3 (WhatsApp). Rode depois do schema.sql e do fase2_milhas.sql.

create table wa_conversas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes on delete set null,
  telefone text not null unique,          -- so digitos, com DDI (ex: 5547999998888)
  nome text, ultima_msg text, ultima_em timestamptz, nao_lidas int default 0,
  criado_em timestamptz default now()
);
create table wa_mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid references wa_conversas on delete cascade,
  direcao text not null check (direcao in ('in','out')),
  texto text, status text default 'enviada',   -- enviada | recebida | manual
  wa_id text, autor uuid default auth.uid(), criado_em timestamptz default now()
);
create table wa_modelos (id uuid primary key default gen_random_uuid(), titulo text not null, texto text not null, criado_em timestamptz default now());

insert into wa_modelos(titulo, texto) values
 ('Boas-vindas', 'Olá, {nome}! Aqui é da WIHD Milhas e Viagens. Como podemos ajudar na sua próxima viagem?'),
 ('Check-in aberto', 'Olá, {nome}! O check-in da sua viagem já está disponível. Posso fazer para você?'),
 ('Cobrança', 'Olá, {nome}! Passando para lembrar do pagamento da sua viagem. Qualquer dúvida, estou à disposição.'),
 ('Pós-viagem', 'Olá, {nome}! Como foi a viagem? Adoraríamos saber sua opinião e já planejar a próxima.');

create function wa_msg_resumo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update wa_conversas set ultima_msg = left(new.texto, 80), ultima_em = new.criado_em,
         nao_lidas = nao_lidas + case when new.direcao = 'in' then 1 else 0 end
   where id = new.conversa_id;
  return new;
end $$;
create trigger trg_wa_resumo after insert on wa_mensagens for each row execute function wa_msg_resumo();

-- Acha o cliente pelos 8 ultimos digitos do telefone
create function wa_achar_cliente(p text) returns uuid language sql security definer set search_path = public as $$
  select id from clientes
   where length(regexp_replace(coalesce(telefone,''), '\D', '', 'g')) >= 8
     and regexp_replace(telefone, '\D', '', 'g') like '%' || right(p, 8) limit 1
$$;

do $$ declare t text; begin
  foreach t in array array['wa_conversas','wa_mensagens','wa_modelos'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "staff_select" on %I for select using (is_staff())', t);
    execute format('create policy "staff_insert" on %I for insert with check (is_staff())', t);
    execute format('create policy "staff_update" on %I for update using (is_staff())', t);
    execute format('create policy "admin_delete" on %I for delete using (is_admin())', t);
  end loop;
end $$;

alter publication supabase_realtime add table wa_mensagens, wa_conversas;

-- ================= 04_financeiro =================
-- sentinel: to_regclass('public.comissoes') is not null
-- WIHD CRM - Fase 4 (Comissões e contas a pagar/receber). Rode depois da Fase 3.

-- Contas a pagar/receber: usam a tabela transacoes (despesa = a pagar, receita = a receber)
alter table transacoes add column if not exists vencimento date,
                       add column if not exists pago_em date,
                       add column if not exists cliente_id uuid references clientes on delete set null,
                       add column if not exists fornecedor text;
update transacoes set vencimento = data where vencimento is null;

-- % que o colaborador recebe sobre a comissao que a agencia ganha na venda
alter table profiles add column if not exists comissao_pct numeric default 0;

create table comissoes (
  id uuid primary key default gen_random_uuid(),
  venda_id uuid unique references vendas on delete cascade,
  vendedor_id uuid references profiles on delete set null,
  base numeric not null default 0,      -- comissao da agencia na venda (valor x comissao_pct da venda)
  pct numeric not null default 0,       -- % do vendedor
  valor numeric not null default 0,     -- comissao do vendedor
  status text not null default 'pendente' check (status in ('pendente','paga')),
  pago_em date, criado_em timestamptz default now()
);
alter table comissoes enable row level security;
create policy "ver_comissoes" on comissoes for select using (
  vendedor_id = auth.uid() or exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')));
create policy "admin_apaga_comissoes" on comissoes for delete using (is_admin());

create function gerar_comissoes() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')) then
    raise exception 'sem permissao';
  end if;
  insert into comissoes(venda_id, vendedor_id, base, pct, valor)
  select v.id, v.vendedor, v.valor * coalesce(v.comissao_pct, 10) / 100, coalesce(p.comissao_pct, 0),
         v.valor * coalesce(v.comissao_pct, 10) / 100 * coalesce(p.comissao_pct, 0) / 100
    from vendas v left join profiles p on p.id = v.vendedor
   where v.valor > 0 and not exists(select 1 from comissoes c where c.venda_id = v.id);
  get diagnostics n = row_count;
  return n;
end $$;

-- Paga a comissao e lanca a saida no caixa (tudo numa so operacao)
create function pagar_comissao(cid uuid) returns void language plpgsql security definer set search_path = public as $$
declare c comissoes;
begin
  if not exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')) then
    raise exception 'sem permissao';
  end if;
  update comissoes set status = 'paga', pago_em = current_date where id = cid and status = 'pendente' returning * into c;
  if c.id is null then return; end if;
  insert into transacoes(tipo, categoria, descricao, valor, data, vencimento, pago, pago_em, venda_id)
  values ('despesa', 'Comissão vendedor', 'Comissão de vendedor', c.valor, current_date, current_date, true, current_date, c.venda_id);
end $$;

-- ================= 05_funis =================
-- sentinel: exists(select 1 from information_schema.columns where table_schema='public' and table_name='negocios' and column_name='funil')
-- WIHD CRM - Fase 5 (Funis estilo Volly). Rode depois da Fase 4.
alter table negocios add column if not exists funil text default 'Funil Comercial';
update negocios set funil = 'Funil Comercial' where funil is null;
-- Converte as etapas antigas para as novas
update negocios set etapa = case etapa
  when 'Novo Lead' then 'Novo Contato' when 'Qualificado' then 'Em Cotação'
  when 'Negociação' then 'Proposta Enviada' when 'Fechado (Ganho)' then 'Aprovado' else etapa end;
alter table negocios alter column etapa set default 'Novo Contato';

-- ================= 06_acompanhamentos =================
-- sentinel: exists(select 1 from information_schema.columns where table_schema='public' and table_name='viagens' and column_name='detalhe')
-- WIHD CRM - Fase 6 (Acompanhamentos por tipo). Rode depois da Fase 5.
alter table viagens drop constraint if exists viagens_tipo_check;
alter table viagens add constraint viagens_tipo_check
  check (tipo in ('voo','hospedagem','transporte','cruzeiro','seguro','adicional'));
alter table viagens add column if not exists valor numeric default 0,
                    add column if not exists passageiros int default 1,
                    add column if not exists detalhe text;   -- nº do voo, quarto, cabine, apólice...

-- ================= 07_vendas =================
-- sentinel: exists(select 1 from information_schema.columns where table_schema='public' and table_name='vendas' and column_name='localizador')
-- WIHD CRM - Fase 7 (Vendas com custo, lucro e margem). Rode depois da Fase 6.
alter table vendas add column if not exists localizador text,
                   add column if not exists tipo_venda text,        -- milhas_proprias | milhas_terceiros | dinheiro | pacote
                   add column if not exists milhas bigint default 0, -- milhas usadas na emissao
                   add column if not exists cpm numeric,             -- custo por milheiro (R$); vazio = usa o padrao de config_app
                   add column if not exists taxas numeric default 0,
                   add column if not exists custo_outros numeric default 0,
                   add column if not exists pgto_status text default 'Pendente';

-- ================= 08_financeiro2 =================
-- sentinel: to_regclass('public.folha_itens') is not null
-- WIHD CRM - Fase 8 (recebimento ligado à venda + folha). Rode depois da Fase 7.

-- Folha de pagamento (admin e financeiro)
create table folha_itens (
  id uuid primary key default gen_random_uuid(),
  nome text not null, cargo text, valor numeric not null default 0,
  dia_pagto int default 5, ativo boolean default true, criado_em timestamptz default now()
);
alter table folha_itens enable row level security;
create policy "fin_folha" on folha_itens for all
  using (exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')))
  with check (exists(select 1 from profiles where id = auth.uid() and ativo and role in ('admin','financeiro')));

-- Situacao do pagamento da venda acompanha as parcelas recebidas em "A receber"
create function sync_pgto_venda() returns trigger language plpgsql security definer set search_path = public as $$
declare vid uuid; t text; v_pago numeric; v_tot int;
begin
  if tg_op = 'DELETE' then vid := old.venda_id; t := old.tipo; else vid := new.venda_id; t := new.tipo; end if;
  if vid is not null and t = 'receita' then
    select coalesce(sum(valor) filter (where pago), 0), count(*) into v_pago, v_tot
      from transacoes where venda_id = vid and tipo = 'receita';
    update vendas set pgto_status = case
        when v_tot = 0 then pgto_status
        when v_pago >= valor - 0.005 then 'Pago'
        when v_pago > 0 then 'Parcial' else 'Pendente' end
      where id = vid;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_sync_pgto after insert or update or delete on transacoes
  for each row execute function sync_pgto_venda();

-- ================= 09_contas_faturas =================
-- sentinel: to_regclass('public.contas_fin') is not null
-- WIHD CRM - Fase 9 (Contas e Faturas do financeiro). Rode depois da Fase 8.
create table contas_fin (
  id uuid primary key default gen_random_uuid(),
  nome text not null, tipo text default 'corrente',      -- corrente | poupanca | caixa | investimento
  banco text, saldo_inicial numeric default 0, ativo boolean default true, criado_em timestamptz default now()
);
create table cartoes_fin (
  id uuid primary key default gen_random_uuid(),
  nome text not null, banco text, final text, limite numeric default 0,
  dia_fechamento int default 25, dia_vencimento int default 5, ativo boolean default true, criado_em timestamptz default now()
);
alter table transacoes add column if not exists conta_id uuid references contas_fin on delete set null,
                       add column if not exists cartao_id uuid references cartoes_fin on delete set null;
do $$ declare t text; begin
  foreach t in array array['contas_fin','cartoes_fin'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "fin_all" on %I for all using (exists(select 1 from profiles where id = auth.uid() and ativo and role in (''admin'',''financeiro''))) with check (exists(select 1 from profiles where id = auth.uid() and ativo and role in (''admin'',''financeiro'')))', t);
  end loop;
end $$;

-- ================= 10_permissoes =================
-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 10: permissões de acesso (corrige erro 403 / "permission denied").
-- Rode no SQL Editor do Supabase. Pode rodar mais de uma vez sem problema.
-- A segurança dos dados continua garantida pelas regras RLS de cada tabela.

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Tabelas e funções criadas no futuro herdam as mesmas permissões
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;

-- Portal do cliente (sem login) só pode chamar esta função
grant execute on function portal_viagem(uuid) to anon;

-- Função usada apenas pelo servidor do WhatsApp
revoke execute on function wa_achar_cliente(text) from public, anon, authenticated;

-- Cria o perfil de quem já existia antes do script (o primeiro vira administrador)
insert into profiles (id, nome, role)
select u.id, split_part(u.email, '@', 1),
       case when row_number() over (order by u.created_at) = 1
                 and not exists (select 1 from profiles where role = 'admin') then 'admin' else 'vendedor' end
  from auth.users u
 where not exists (select 1 from profiles p where p.id = u.id);

-- ================= 11_orcamentos =================
-- sentinel: to_regclass('public.orcamentos') is not null
-- WIHD CRM - Fase 11 (Orçamentos com página pública). Rode depois da Fase 10.
create table orcamentos (
  id uuid primary key default gen_random_uuid(),
  codigo text default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  token uuid not null unique default gen_random_uuid(),
  cliente_id uuid references clientes on delete set null,
  titulo text not null,
  status text default 'rascunho' check (status in ('rascunho','enviado','aprovado','recusado')),
  valor_final numeric default 0,
  dados jsonb not null default '{}',
  criado_por uuid default auth.uid(),
  criado_em timestamptz default now(), atualizado_em timestamptz default now()
);
alter table orcamentos enable row level security;
create policy "staff_select" on orcamentos for select using (is_staff());
create policy "staff_insert" on orcamentos for insert with check (is_staff());
create policy "staff_update" on orcamentos for update using (is_staff());
create policy "admin_delete" on orcamentos for delete using (is_admin());
grant select, insert, update, delete on orcamentos to authenticated;

-- Dados da agência que aparecem no orçamento
alter table config_app add column if not exists ag_nome text, add column if not exists ag_agente text,
  add column if not exists ag_telefone text, add column if not exists ag_email text,
  add column if not exists ag_site text, add column if not exists ag_cnpj text;

-- Página pública: o cliente abre o orçamento pelo link (token), sem login
create function orcamento_publico(t uuid) returns json language sql security definer set search_path = public as $$
  select json_build_object('codigo', codigo, 'titulo', titulo, 'status', status, 'dados', dados, 'atualizado_em', atualizado_em)
    from orcamentos where token = t
$$;
grant execute on function orcamento_publico(uuid) to anon, authenticated;

-- ================= 12_portal_agenda_chat =================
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

-- ================= 13_ajustes =================
-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 13: origem do voo, cards "NOVO" criados na aprovação. Rode depois da Fase 12.
alter table viagens add column if not exists origem text,
                    add column if not exists negocio_id uuid references negocios on delete set null,
                    add column if not exists novo boolean default false;
alter table transacoes add column if not exists negocio_id uuid references negocios on delete set null,
                       add column if not exists novo boolean default false;

-- ================= 14_checkin =================
-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 14: horário de saída do voo (para a área de check-in). Rode depois da Fase 13.
alter table viagens add column if not exists hora_ida time;

-- ================= 15_comissoes_horarios =================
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

-- ================= 16_whatsapp_integrado =================
-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 16: WhatsApp integrado ao app (credenciais guardadas no banco). Rode depois da Fase 15.
create table if not exists wa_config (
  id int primary key default 1 check (id = 1),
  token text, phone_id text, verify_token text,
  template_nome text default 'hello_world', template_idioma text default 'en_US', template_vars int default 0,
  atualizado_em timestamptz default now()
);
insert into wa_config(id) values (1) on conflict do nothing;
alter table wa_config enable row level security;
revoke all on wa_config from anon, authenticated;   -- ninguém lê direto; só as funções do servidor

create or replace function wa_config_salvar(p_token text, p_phone text, p_verify text, p_tpl text, p_lang text, p_vars int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'somente administrador'; end if;
  update wa_config set token = coalesce(nullif(p_token, ''), token), phone_id = nullif(p_phone, ''), verify_token = nullif(p_verify, ''),
         template_nome = coalesce(nullif(p_tpl, ''), 'hello_world'), template_idioma = coalesce(nullif(p_lang, ''), 'en_US'),
         template_vars = coalesce(p_vars, 0), atualizado_em = now() where id = 1;
end $$;

create or replace function wa_config_status() returns json language sql stable security definer set search_path = public as $$
  select json_build_object('configurado', (token is not null and phone_id is not null), 'token_salvo', token is not null, 'phone_id', phone_id,
         'verify_token', case when is_admin() then verify_token end, 'template_nome', template_nome, 'template_idioma', template_idioma, 'template_vars', template_vars)
    from wa_config where id = 1 and is_staff()
$$;
grant execute on function wa_config_salvar(text, text, text, text, text, int), wa_config_status() to authenticated;

-- ================= 17_whatsapp_celular =================
-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 17: WhatsApp usando o celular e o aplicativo juntos (QR code / Z-API) ou API oficial com coexistência.
-- Rode depois da Fase 16.
alter table wa_config add column if not exists provider text default 'zapi',
                      add column if not exists zapi_instance text,
                      add column if not exists zapi_token text,
                      add column if not exists zapi_client_token text;

drop function if exists wa_config_salvar(text, text, text, text, text, int);
create or replace function wa_config_salvar(p_token text, p_phone text, p_verify text, p_tpl text, p_lang text, p_vars int,
                                            p_provider text, p_zi text, p_zt text, p_zc text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'somente administrador'; end if;
  update wa_config set token = coalesce(nullif(p_token, ''), token), phone_id = nullif(p_phone, ''), verify_token = nullif(p_verify, ''),
         template_nome = coalesce(nullif(p_tpl, ''), 'hello_world'), template_idioma = coalesce(nullif(p_lang, ''), 'en_US'), template_vars = coalesce(p_vars, 0),
         provider = case when p_provider in ('zapi', 'meta') then p_provider else 'zapi' end,
         zapi_instance = nullif(p_zi, ''), zapi_token = coalesce(nullif(p_zt, ''), zapi_token), zapi_client_token = coalesce(nullif(p_zc, ''), zapi_client_token),
         atualizado_em = now() where id = 1;
end $$;

create or replace function wa_config_status() returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'configurado', case when provider = 'zapi' then (zapi_instance is not null and zapi_token is not null) else (token is not null and phone_id is not null) end,
    'provider', provider, 'token_salvo', token is not null, 'phone_id', phone_id, 'zapi_instance', zapi_instance, 'zapi_salvo', zapi_token is not null,
    'verify_token', case when is_admin() then verify_token end, 'template_nome', template_nome, 'template_idioma', template_idioma, 'template_vars', template_vars)
    from wa_config where id = 1 and is_staff()
$$;
grant execute on function wa_config_salvar(text, text, text, text, text, int, text, text, text, text), wa_config_status() to authenticated;

-- ================= 18_vendas_fluxo_milhas =================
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

-- ================= 19_roteiro =================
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
