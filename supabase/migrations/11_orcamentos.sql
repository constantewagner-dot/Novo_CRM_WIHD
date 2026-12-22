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
