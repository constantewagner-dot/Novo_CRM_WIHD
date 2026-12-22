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
