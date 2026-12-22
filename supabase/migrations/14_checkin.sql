-- (script idempotente: pode rodar mais de uma vez)
-- WIHD CRM - Fase 14: horário de saída do voo (para a área de check-in). Rode depois da Fase 13.
alter table viagens add column if not exists hora_ida time;
