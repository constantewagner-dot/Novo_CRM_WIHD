-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 13: origem do voo, cards "NOVO" criados na aprovação. Rode depois da Fase 12.
alter table viagens add column if not exists origem text,
                    add column if not exists negocio_id uuid references negocios on delete set null,
                    add column if not exists novo boolean default false;
alter table transacoes add column if not exists negocio_id uuid references negocios on delete set null,
                       add column if not exists novo boolean default false;
