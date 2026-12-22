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
