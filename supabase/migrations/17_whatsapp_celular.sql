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
