-- acessorios_v4.sql — Capacetes Royal Enfield no catálogo
-- Categoria nova 'Capacetes' (k=8, adicionada no front em dados.js).
-- Aditiva e idempotente. Estoque inicia 0 nas duas lojas (ajustar depois).
begin;

insert into public.ace_itens (cod, ordem, dados, preco) values
  ('RRGHEA241323', 1001, '{"n": "CAPACETE DOWNTOWN PRETO FOSCO - XS", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR PRETO FOSCO"}'::jsonb, 599.00),
  ('RRGHEA241324', 1002, '{"n": "CAPACETE DOWNTOWN PRETO FOSCO - S", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR PRETO FOSCO"}'::jsonb, 599.00),
  ('RRGHEA241325', 1003, '{"n": "CAPACETE DOWNTOWN PRETO FOSCO - M", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR PRETO FOSCO"}'::jsonb, 599.00),
  ('RRGHEA241326', 1004, '{"n": "CAPACETE DOWNTOWN PRETO FOSCO - L", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR PRETO FOSCO"}'::jsonb, 599.00),
  ('RRGHEA241327', 1005, '{"n": "CAPACETE DOWNTOWN PRETO FOSCO - XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR PRETO FOSCO"}'::jsonb, 599.00),
  ('RRGHEA241328', 1006, '{"n": "CAPACETE DOWNTOWN PRETO FOSCO - 2XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR PRETO FOSCO"}'::jsonb, 599.00),
  ('RRGHEA241336', 1007, '{"n": "CAPACETE DOWNTOWN CINZA BRILHANTE - XS", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR CINZA BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241337', 1008, '{"n": "CAPACETE DOWNTOWN CINZA BRILHANTE - S", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR CINZA BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241338', 1009, '{"n": "CAPACETE DOWNTOWN CINZA BRILHANTE - M", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR CINZA BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241339', 1010, '{"n": "CAPACETE DOWNTOWN CINZA BRILHANTE - L", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR CINZA BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241340', 1011, '{"n": "CAPACETE DOWNTOWN CINZA BRILHANTE - XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR CINZA BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241341', 1012, '{"n": "CAPACETE DOWNTOWN CINZA BRILHANTE - 2XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR CINZA BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241335', 1013, '{"n": "CAPACETE DOWNTOWN BRANCO BRILHANTE - XS", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR BRANCO BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241342', 1014, '{"n": "CAPACETE DOWNTOWN BRANCO BRILHANTE - S", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR BRANCO BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241343', 1015, '{"n": "CAPACETE DOWNTOWN BRANCO BRILHANTE - M", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR BRANCO BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241344', 1016, '{"n": "CAPACETE DOWNTOWN BRANCO BRILHANTE - L", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR BRANCO BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241345', 1017, '{"n": "CAPACETE DOWNTOWN BRANCO BRILHANTE - XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR BRANCO BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241346', 1018, '{"n": "CAPACETE DOWNTOWN BRANCO BRILHANTE - 2XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE DOWNTOWN ABERTO, COR BRANCO BRILHANTE"}'::jsonb, 599.00),
  ('RRGHEA241347', 1019, '{"n": "CAPACETE SWIFT PRETO FOSCO - XS", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE SWIFT FECHADO, COR PRETO FOSCO"}'::jsonb, 799.00),
  ('RRGHEA241348', 1020, '{"n": "CAPACETE SWIFT PRETO FOSCO - S", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE SWIFT FECHADO, COR PRETO FOSCO"}'::jsonb, 799.00),
  ('RRGHEA241349', 1021, '{"n": "CAPACETE SWIFT PRETO FOSCO - M", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE SWIFT FECHADO, COR PRETO FOSCO"}'::jsonb, 799.00),
  ('RRGHEA241350', 1022, '{"n": "CAPACETE SWIFT PRETO FOSCO - L", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE SWIFT FECHADO, COR PRETO FOSCO"}'::jsonb, 799.00),
  ('RRGHEA241351', 1023, '{"n": "CAPACETE SWIFT PRETO FOSCO - XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE SWIFT FECHADO, COR PRETO FOSCO"}'::jsonb, 799.00),
  ('RRGHEA241352', 1024, '{"n": "CAPACETE SWIFT PRETO FOSCO - 2XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE SWIFT FECHADO, COR PRETO FOSCO"}'::jsonb, 799.00),
  ('RRGHEA241329', 1025, '{"n": "CAPACETE MOD X PRETO FOSCO - XS", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE MOD X MODULAR (ESCAMOTEÁVEL), COR PRETO FOSCO"}'::jsonb, 999.00),
  ('RRGHEA241330', 1026, '{"n": "CAPACETE MOD X PRETO FOSCO - S", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE MOD X MODULAR (ESCAMOTEÁVEL), COR PRETO FOSCO"}'::jsonb, 999.00),
  ('RRGHEA241331', 1027, '{"n": "CAPACETE MOD X PRETO FOSCO - M", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE MOD X MODULAR (ESCAMOTEÁVEL), COR PRETO FOSCO"}'::jsonb, 999.00),
  ('RRGHEA241332', 1028, '{"n": "CAPACETE MOD X PRETO FOSCO - L", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE MOD X MODULAR (ESCAMOTEÁVEL), COR PRETO FOSCO"}'::jsonb, 999.00),
  ('RRGHEA241333', 1029, '{"n": "CAPACETE MOD X PRETO FOSCO - XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE MOD X MODULAR (ESCAMOTEÁVEL), COR PRETO FOSCO"}'::jsonb, 999.00),
  ('RRGHEA241334', 1030, '{"n": "CAPACETE MOD X PRETO FOSCO - 2XL", "m": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "k": 8, "p": 0, "o": "", "g": "CAPACETE MOD X MODULAR (ESCAMOTEÁVEL), COR PRETO FOSCO"}'::jsonb, 999.00)
on conflict (cod) do update set ordem = excluded.ordem, dados = excluded.dados, preco = excluded.preco;

-- estoque: cria com 0/0 só se ainda não existir (não zera saldo já lançado)
insert into public.ace_estoque (cod, rp, pp) values
  ('RRGHEA241323', 0, 0),
  ('RRGHEA241324', 0, 0),
  ('RRGHEA241325', 0, 0),
  ('RRGHEA241326', 0, 0),
  ('RRGHEA241327', 0, 0),
  ('RRGHEA241328', 0, 0),
  ('RRGHEA241336', 0, 0),
  ('RRGHEA241337', 0, 0),
  ('RRGHEA241338', 0, 0),
  ('RRGHEA241339', 0, 0),
  ('RRGHEA241340', 0, 0),
  ('RRGHEA241341', 0, 0),
  ('RRGHEA241335', 0, 0),
  ('RRGHEA241342', 0, 0),
  ('RRGHEA241343', 0, 0),
  ('RRGHEA241344', 0, 0),
  ('RRGHEA241345', 0, 0),
  ('RRGHEA241346', 0, 0),
  ('RRGHEA241347', 0, 0),
  ('RRGHEA241348', 0, 0),
  ('RRGHEA241349', 0, 0),
  ('RRGHEA241350', 0, 0),
  ('RRGHEA241351', 0, 0),
  ('RRGHEA241352', 0, 0),
  ('RRGHEA241329', 0, 0),
  ('RRGHEA241330', 0, 0),
  ('RRGHEA241331', 0, 0),
  ('RRGHEA241332', 0, 0),
  ('RRGHEA241333', 0, 0),
  ('RRGHEA241334', 0, 0)
on conflict (cod) do nothing;

commit;

-- conferência:
-- select count(*) from public.ace_itens where dados->>'k' = '8';