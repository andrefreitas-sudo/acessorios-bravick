-- =====================================================================
-- ACESSÓRIOS BRAVICK v2: orçamentos, avisos por e-mail e sugestões
-- Rode DEPOIS do acessorios.sql (v1). Nada do que já está gravado é apagado
-- ou alterado. Pode ser executado de novo com segurança.
-- ATENÇÃO: esta versão substitui ace_analisar e ace_emitir. Se um dia o
-- acessorios.sql for executado de novo, execute este arquivo logo em seguida.
-- A última linha do resultado diz se a parte dos arquivos (Storage) ficou pronta.
-- Só mexe em objetos "ace_" e no bucket privado "orcamentos". Não altera
-- tabelas, regras nem funções do Vendas Royal (apenas lê public.config,
-- public.perfis, o Vault e as respostas do pg_net).
-- =====================================================================
begin;
-- se o sistema estiver ocupado, desiste em 3 segundos em vez de travar os usuários
set local lock_timeout = '3s';
set local statement_timeout = '60s';

-- =====================================================================
-- Valor da peça instalada: preço da peça + mão de obra, num valor único.
-- Só o ADM cadastra e vê as duas partes; vendedor e cliente veem só o total.
-- =====================================================================
alter table public.ace_itens add column if not exists mao_obra numeric(10,2) check (mao_obra is null or mao_obra > 0);
-- calculadas pelo banco: nunca ficam diferentes das partes. Sem preço de peça não há valor (a consultar)
alter table public.ace_itens add column if not exists valor numeric(12,2) generated always as
  (case when coalesce(preco_manual, preco) > 0 then coalesce(preco_manual, preco) + coalesce(mao_obra, 0) end) stored;
alter table public.ace_itens add column if not exists instalado boolean generated always as
  (coalesce(preco_manual, preco) > 0 and mao_obra is not null) stored;
revoke select on public.ace_itens from authenticated;
grant select (cod, ordem, dados, valor, instalado) on public.ace_itens to authenticated;

-- as duas partes, só para o ADM
create or replace function public.ace_valores() returns json
language plpgsql stable security definer set search_path = '' as $f$
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM vê a composição dos valores.'; end if;
  return (select coalesce(json_agg(json_build_object('cod', cod, 'preco', preco, 'preco_manual', preco_manual, 'mao_obra', mao_obra) order by ordem), '[]'::json)
          from public.ace_itens);
end $f$;
-- mão de obra por unidade; nulo ou zero = sem instalação no valor
create or replace function public.ace_mao_obra(p_cod text, p_valor numeric) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM cadastra a mão de obra.'; end if;
  if p_valor < 0 or p_valor > 99999 then raise exception 'Mão de obra inválida. Use um valor de até R$ 99.999,00.'; end if;
  update public.ace_itens set mao_obra = nullif(round(p_valor, 2), 0) where cod = p_cod;
  if not found then raise exception 'Peça não encontrada.'; end if;
end $f$;

do $g$ begin
  if to_regclass('public.ace_pedidos') is null then
    raise exception 'Rode antes o arquivo acessorios.sql (versão 1).'; end if;
end $g$;
-- espera aqui, antes de segurar qualquer outra coisa (inclusive a tabela de logins)
lock table public.ace_pedidos, public.ace_solicitacoes, public.ace_projecao in access exclusive mode;

-- ---------------------------------------------------------------------
-- 1) Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.ace_orcamentos(
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  vendedor uuid,                                                -- ligação com auth.users no fim da parte principal
  vendedor_nome text not null,
  loja text not null check (loja in ('RP','PP')),
  cliente text not null check (length(cliente) between 1 and 80),
  telefone text check (telefone ~ '^\d{10,11}$'),
  itens jsonb not null check (jsonb_typeof(itens) = 'array'),   -- [{c,n,q,v}], v null = a consultar
  total numeric(16,2) not null default 0,
  validade date not null,
  obs text check (length(obs) <= 500),
  st text not null default 'aberto' check (st in ('aberto','fechado','perdido'))
);
-- moto do cliente (a lista de nomes aceitos está em ace_salvar_orcamento)
alter table public.ace_orcamentos add column if not exists moto text check (length(moto) <= 40);
create index if not exists ace_orc_vend on public.ace_orcamentos(vendedor, criado_em desc);
create index if not exists ace_orc_criado on public.ace_orcamentos(criado_em desc);

create table if not exists public.ace_destinatarios(
  id bigint generated always as identity primary key,
  nome text not null check (length(nome) between 1 and 80),
  email text not null check (length(email) <= 254 and email ~ '^[A-Za-z0-9._%+''-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$'),
  loja text check (loja in ('RP','PP')),                        -- null = as duas
  compra boolean not null default false,
  transferencia boolean not null default false,
  solicitacao boolean not null default false,
  ativo boolean not null default true
);
create unique index if not exists ace_dest_email on public.ace_destinatarios(lower(email));

create table if not exists public.ace_emails(
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  motivo text not null check (motivo in ('compra','transferencia','solicitacao','teste')),
  referencia text,
  para text not null,
  request_id bigint,
  st text not null default 'enviando' check (st in ('enviando','enviado','erro')),
  detalhe text,
  pedido int references public.ace_pedidos(numero) on delete set null,
  por uuid                                                      -- quem provocou o envio (para os limites)
);
create index if not exists ace_emails_em on public.ace_emails(em desc);
create index if not exists ace_emails_por on public.ace_emails(por, em desc);
create index if not exists ace_emails_pedido on public.ace_emails(pedido, em desc);
create index if not exists ace_emails_pend on public.ace_emails(request_id) where st = 'enviando';

alter table public.ace_pedidos add column if not exists email_em timestamptz;
alter table public.ace_pedidos add column if not exists email_qtd int;
-- quando foi marcado como recebido. Pedidos recebidos antes desta versão ficam sem data e são ignorados nas contas.
alter table public.ace_pedidos add column if not exists recebido_em timestamptz;

-- ---------------------------------------------------------------------
-- 2) Travas de acesso. O Supabase libera tudo por padrão: tira e só
--    então concede o necessário.
-- ---------------------------------------------------------------------
alter table public.ace_orcamentos enable row level security;
alter table public.ace_destinatarios enable row level security;
alter table public.ace_emails enable row level security;
revoke all on public.ace_orcamentos, public.ace_destinatarios, public.ace_emails from public, anon, authenticated;
revoke all on sequence public.ace_orcamentos_id_seq, public.ace_destinatarios_id_seq, public.ace_emails_id_seq
  from public, anon, authenticated;
grant select on public.ace_orcamentos, public.ace_emails to authenticated;
grant select, insert, update, delete on public.ace_destinatarios to authenticated;
-- a projeção agora só muda por ace_salvar_projecao, ace_analisar e ace_emitir
revoke insert, update, delete on public.ace_projecao from public, anon, authenticated;

drop policy if exists ace_orc_ler on public.ace_orcamentos;
create policy ace_orc_ler on public.ace_orcamentos for select to authenticated
  using ((select public.ace_e_adm()) or (vendedor = (select auth.uid()) and (select public.ace_papel()) is not null));
drop policy if exists ace_dest_adm on public.ace_destinatarios;
create policy ace_dest_adm on public.ace_destinatarios for all to authenticated
  using ((select public.ace_e_adm())) with check ((select public.ace_e_adm()));
drop policy if exists ace_emails_ler on public.ace_emails;
create policy ace_emails_ler on public.ace_emails for select to authenticated using ((select public.ace_e_adm()));

-- Mensagens claras no cadastro de destinatários (a tela grava direto na tabela)
create or replace function public.ace_dest_conferir() returns trigger
language plpgsql set search_path = '' as $f$
begin
  new.nome := btrim(regexp_replace(coalesce(new.nome,''), '\s+', ' ', 'g'));
  new.email := btrim(coalesce(new.email,''));
  if new.nome = '' then raise exception 'Informe o nome.' using errcode = '23514'; end if;
  if length(new.nome) > 80 then raise exception 'O nome pode ter até 80 letras.' using errcode = '23514'; end if;
  if length(new.email) > 254 or new.email !~ '^[A-Za-z0-9._%+''-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$' then
    raise exception 'E-mail inválido. Confira o endereço.' using errcode = '23514'; end if;
  if new.loja is not null and new.loja not in ('RP','PP') then raise exception 'Loja inválida.' using errcode = '23514'; end if;
  if exists (select 1 from public.ace_destinatarios d where lower(d.email) = lower(new.email) and d.id is distinct from new.id) then
    raise exception 'Este e-mail já está cadastrado.' using errcode = '23505'; end if;
  if tg_op = 'INSERT' and (select count(*) from public.ace_destinatarios) >= 30 then
    raise exception 'O limite é de 30 destinatários. Exclua alguém para cadastrar outro.' using errcode = '23514'; end if;
  return new;
end $f$;
drop trigger if exists ace_dest_conferir on public.ace_destinatarios;
create trigger ace_dest_conferir before insert or update on public.ace_destinatarios
  for each row execute function public.ace_dest_conferir();

-- ---------------------------------------------------------------------
-- 3) Orçamentos
-- ---------------------------------------------------------------------
-- p_itens [{c,q}]: nome e preço vêm SEMPRE do banco; o que o navegador mandar além disso é ignorado.
-- p_moto: opcional, só os nomes da lista abaixo (a mesma da tela).
drop function if exists public.ace_salvar_orcamento(bigint, text, text, jsonb, date, text);   -- formato antigo, sem a moto
create or replace function public.ace_salvar_orcamento(p_id bigint, p_cliente text, p_telefone text, p_itens jsonb, p_validade date, p_obs text, p_moto text default null)
returns json
language plpgsql security definer set search_path = '' as $f$
declare
  p public.perfis; o public.ace_orcamentos; r record;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_cli text := btrim(regexp_replace(coalesce(p_cliente,''), '\s+', ' ', 'g'));
  v_tel text := regexp_replace(coalesce(p_telefone,''), '\D', '', 'g');
  v_obs text := nullif(btrim(coalesce(p_obs,'')), '');
  v_moto text := nullif(btrim(coalesce(p_moto,'')), '');
  v_val date; v_itens jsonb := '[]'::jsonb; v_total numeric := 0;
begin
  if public.ace_papel() is null then raise exception 'Usuário sem acesso.'; end if;
  select * into p from public.perfis where id = auth.uid();

  if p_id is not null then
    select * into o from public.ace_orcamentos where id = p_id and vendedor = p.id for update;
    if o.id is null then raise exception 'Orçamento não encontrado ou feito por outra pessoa.'; end if;
    if o.st <> 'aberto' then raise exception 'Só é possível editar um orçamento em aberto.'; end if;
  else
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ace_orc' || p.id::text, 0));
    if (select count(*) from public.ace_orcamentos where vendedor = p.id and criado_em > now() - interval '24 hours') >= 200 then
      raise exception 'Você já fez 200 orçamentos nas últimas 24 horas. Tente de novo mais tarde.'; end if;
  end if;

  if v_cli = '' then raise exception 'Informe o nome do cliente.'; end if;
  if length(v_cli) > 80 then raise exception 'O nome do cliente pode ter até 80 letras.'; end if;
  if v_tel ~ '^55\d{10,11}$' then v_tel := substr(v_tel, 3); end if;
  if v_tel = '' then
    if btrim(coalesce(p_telefone,'')) <> '' then raise exception 'Telefone inválido. Use DDD e número, como (17) 99999-9999.'; end if;
    v_tel := null;
  elsif v_tel !~ '^[1-9][1-9](9\d{8}|[2-9]\d{7})$' then
    raise exception 'Telefone inválido. Use DDD e número, como (17) 99999-9999.';
  end if;
  if length(v_obs) > 500 then raise exception 'A observação pode ter até 500 letras.'; end if;
  if v_moto is not null and v_moto <> all (array['CLASSIC 650','BEAR 650','SHOTGUN 650','SUPER METEOR 650','INTERCEPTOR 650','CONTINENTAL GT 650',
      'GUERRILLA 450','HIMALAYAN 450','GOAN CLASSIC 350','BULLET 350','HNTR 350','CLASSIC 350','METEOR 350']) then
    raise exception 'Moto não reconhecida. Escolha uma da lista.'; end if;
  v_val := coalesce(p_validade, v_hoje + 7);
  if v_val < v_hoje then raise exception 'A validade precisa ser de hoje em diante.'; end if;
  if v_val > v_hoje + 90 then raise exception 'A validade pode ser de até 90 dias.'; end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Inclua ao menos uma peça no orçamento.'; end if;
  if jsonb_array_length(p_itens) = 0 then raise exception 'Inclua ao menos uma peça no orçamento.'; end if;
  if jsonb_array_length(p_itens) > 100 then raise exception 'Um orçamento pode ter até 100 peças diferentes.'; end if;
  -- confere tudo como texto antes de converter; peça repetida é somada
  for r in select x->>'c' as c, x->>'q' as q from jsonb_array_elements(p_itens) x loop
    if r.c is null or not exists (select 1 from public.ace_itens where cod = r.c) then
      raise exception 'Peça não encontrada: %.', coalesce(left(r.c,40),'sem código'); end if;
    if r.q is null or r.q !~ '^\d{1,3}$' or r.q::int < 1 then
      raise exception 'Quantidade inválida na peça %. Use de 1 a 999.', r.c; end if;
  end loop;
  for r in
    select i.cod, coalesce(i.dados->>'n', i.cod) as nome, t.q, i.valor as preco, i.instalado
    from (select x->>'c' as c, sum((x->>'q')::int)::int as q, min(ord) as ord
          from jsonb_array_elements(p_itens) with ordinality as e(x, ord) group by 1) t
    join public.ace_itens i on i.cod = t.c order by t.ord
  loop
    if r.q > 999 then raise exception 'Quantidade inválida na peça %. Use de 1 a 999.', r.cod; end if;
    v_itens := v_itens || jsonb_build_array(jsonb_build_object('c', r.cod, 'n', r.nome, 'q', r.q, 'v', r.preco, 'i', r.instalado));
    v_total := v_total + coalesce(r.preco * r.q, 0);
  end loop;

  if p_id is null then
    -- a resposta se perdeu e a pessoa salvou de novo: devolve o que já foi criado
    select * into o from public.ace_orcamentos q where q.vendedor = p.id and q.st = 'aberto' and q.criado_em > now() - interval '2 minutes'
      and q.itens = v_itens and q.validade = v_val and (q.cliente, coalesce(q.telefone,''), coalesce(q.obs,''), coalesce(q.moto,''))
        = (v_cli, coalesce(v_tel,''), coalesce(v_obs,''), coalesce(v_moto,'')) order by q.id desc limit 1;
    if o.id is not null then return row_to_json(o); end if;
    insert into public.ace_orcamentos(vendedor, vendedor_nome, loja, cliente, telefone, itens, total, validade, obs, moto)
    values (p.id, p.nome, case when p.loja = 'PP' then 'PP' else 'RP' end, v_cli, v_tel, v_itens, v_total, v_val, v_obs, v_moto)
    returning * into o;
  else
    update public.ace_orcamentos set cliente = v_cli, telefone = v_tel, itens = v_itens, total = v_total,
      validade = v_val, obs = v_obs, moto = v_moto, atualizado_em = now() where id = p_id returning * into o;
  end if;
  return row_to_json(o);
end $f$;

create or replace function public.ace_orcamento_situacao(p_id bigint, p_st text) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  if public.ace_papel() is null then raise exception 'Usuário sem acesso.'; end if;
  if p_st is null or p_st not in ('aberto','fechado','perdido') then raise exception 'Situação inválida.'; end if;
  update public.ace_orcamentos set st = p_st, atualizado_em = now()
    where id = p_id and (vendedor = auth.uid() or public.ace_e_adm());
  if not found then raise exception 'Orçamento não encontrado.'; end if;
end $f$;

-- ---------------------------------------------------------------------
-- 4) Projeção, análise e emissão: sem pedido em dobro e sem transferir o que não há
-- ---------------------------------------------------------------------
-- Uma fila só para tudo que mexe em projeção e pedidos: cada operação é curta e
-- enxerga o resultado completo da anterior.
create or replace function public.ace_travar() returns void
language sql set search_path = '' as $f$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ace_reposicao', 0));
$f$;

-- Unidades em movimento por peça: pedidos em aberto e pedidos recebidos depois da última
-- atualização de estoque (chegaram, mas a planilha ainda não sabe).
create or replace function public.ace_mov_linhas() returns table(cod text, recebido boolean, c0 bigint, c1 bigint, t01 bigint, t10 bigint)
language sql stable set search_path = '' as $f$
  select x->>'c', p.st = 'recebido',
    coalesce(sum((x->>'q')::int) filter (where p.tipo = 'c0'), 0), coalesce(sum((x->>'q')::int) filter (where p.tipo = 'c1'), 0),
    coalesce(sum((x->>'q')::int) filter (where p.tipo = 't01'), 0), coalesce(sum((x->>'q')::int) filter (where p.tipo = 't10'), 0)
  from public.ace_pedidos p cross join lateral jsonb_array_elements(p.itens) x
  where p.st = 'aberto' or (p.st = 'recebido' and p.recebido_em is not null
    and p.recebido_em >= coalesce((select max(em) from public.ace_cargas), '-infinity'))
  group by 1, 2;
$f$;

create or replace function public.ace_movimento() returns json
language plpgsql stable security definer set search_path = '' as $f$
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM vê os pedidos em andamento.'; end if;
  return (select coalesce(json_agg(json_build_object('cod', cod, 'c0', c0, 'c1', c1, 't01', t01, 't10', t10) order by cod), '[]'::json)
    from (select cod, sum(c0) c0, sum(c1) c1, sum(t01) t01, sum(t10) t10 from public.ace_mov_linhas() group by 1) m);
end $f$;

-- Grava só os campos digitados, e só se ninguém mudou esses campos desde que a tela os leu.
-- p_campos {"c0":5}, p_antes {"c0":2}. Se o valor atual não for o de p_antes: ok=false e nada muda.
create or replace function public.ace_salvar_projecao(p_cod text, p_campos jsonb, p_antes jsonb) returns json
language plpgsql security definer set search_path = '' as $f$
declare r public.ace_projecao; j jsonb; k text; v_ok boolean := true;
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM altera a projeção.'; end if;
  if p_campos is null or jsonb_typeof(p_campos) <> 'object' or p_campos = '{}'::jsonb or p_antes is null or jsonb_typeof(p_antes) <> 'object' then
    raise exception 'Dados da projeção inválidos.'; end if;
  for k in select jsonb_object_keys(p_campos) loop
    if k not in ('c0','c1','t01','t10') then raise exception 'Campo inválido na projeção: %.', left(k,20); end if;
    if coalesce(p_campos->>k,'') !~ '^\d{1,4}$' then raise exception 'Quantidade inválida. Use de 0 a 9999.'; end if;
    if coalesce(p_antes->>k,'') !~ '^\d{1,4}$' then raise exception 'Falta o valor anterior da projeção. Atualize a tela.'; end if;
  end loop;
  if p_cod is null or not exists (select 1 from public.ace_itens where cod = p_cod) then raise exception 'Peça não encontrada.'; end if;
  perform public.ace_travar();
  insert into public.ace_projecao(cod) values (p_cod) on conflict do nothing;
  select * into r from public.ace_projecao where cod = p_cod for update;
  j := to_jsonb(r);
  for k in select jsonb_object_keys(p_campos) loop
    if (j->>k)::int <> (p_antes->>k)::int then v_ok := false; end if;
  end loop;
  if v_ok then
    update public.ace_projecao set c0 = coalesce((p_campos->>'c0')::int, c0), c1 = coalesce((p_campos->>'c1')::int, c1),
      t01 = coalesce((p_campos->>'t01')::int, t01), t10 = coalesce((p_campos->>'t10')::int, t10)
      where cod = p_cod returning * into r;
  end if;
  return json_build_object('cod', r.cod, 'c0', r.c0, 'c1', r.c1, 't01', r.t01, 't10', r.t10, 'ok', v_ok);
end $f$;

-- Igual à v1, mas transferir desconta também o que já está saindo em pedidos emitidos
create or replace function public.ace_analisar(p_id bigint, p_acao text, p_resposta text default null) returns void
language plpgsql security definer set search_path = '' as $f$
declare s public.ace_solicitacoes; outra int; ja int; saindo bigint;
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM analisa pedidos.'; end if;
  perform public.ace_travar();
  select * into s from public.ace_solicitacoes where id = p_id for update;
  if s.id is null then raise exception 'Pedido não encontrado.'; end if;
  if p_acao in ('compra','transferencia') then
    if s.st <> 'nova' then raise exception 'Este pedido já foi analisado.'; end if;
    insert into public.ace_projecao(cod) values (s.cod) on conflict do nothing;
    if p_acao = 'compra' then
      if s.loja = 'RP' then update public.ace_projecao set c0 = c0 + s.qtd where cod = s.cod;
      else update public.ace_projecao set c1 = c1 + s.qtd where cod = s.cod; end if;
    else
      select case when s.loja = 'RP' then pp else rp end into outra from public.ace_estoque where cod = s.cod;
      select case when s.loja = 'RP' then t10 else t01 end into ja from public.ace_projecao where cod = s.cod for update;
      select coalesce(sum(case when s.loja = 'RP' then m.t10 else m.t01 end), 0) into saindo from public.ace_mov_linhas() m where m.cod = s.cod;
      if ja + saindo + s.qtd > coalesce(outra,0) then
        raise exception 'A outra loja tem % em estoque, com % na projeção e % saindo em pedidos já emitidos. Não há % para transferir.',
          coalesce(outra,0), ja, saindo, s.qtd; end if;
      if s.loja = 'RP' then update public.ace_projecao set t10 = t10 + s.qtd where cod = s.cod;
      else update public.ace_projecao set t01 = t01 + s.qtd where cod = s.cod; end if;
    end if;
    update public.ace_solicitacoes set st = p_acao, em_projecao = true where id = p_id;
  elsif p_acao = 'recusada' then
    if s.st <> 'nova' then raise exception 'Este pedido já foi analisado.'; end if;
    update public.ace_solicitacoes set st = 'recusada' where id = p_id;
  elsif p_acao = 'chegou' then
    if s.st not in ('compra','transferencia') then raise exception 'Este pedido não está em andamento.'; end if;
    update public.ace_solicitacoes set st = 'chegou', em_projecao = false where id = p_id;
  elsif p_acao = 'nova' then
    if s.pedido is not null or s.st not in ('compra','transferencia','recusada') then
      raise exception 'Este pedido já foi emitido e não pode voltar para análise.'; end if;
    if s.em_projecao then
      update public.ace_projecao set
        c0  = case when s.st='compra' and s.loja='RP' then greatest(c0-s.qtd,0) else c0 end,
        c1  = case when s.st='compra' and s.loja='PP' then greatest(c1-s.qtd,0) else c1 end,
        t10 = case when s.st='transferencia' and s.loja='RP' then greatest(t10-s.qtd,0) else t10 end,
        t01 = case when s.st='transferencia' and s.loja='PP' then greatest(t01-s.qtd,0) else t01 end
      where cod = s.cod;
    end if;
    update public.ace_solicitacoes set st='nova', em_projecao=false, resposta=null, analisado_em=null, analisado_por=null where id = p_id;
    return;
  else raise exception 'Ação inválida.'; end if;
  update public.ace_solicitacoes set analisado_em = now(),
    analisado_por = (select nome from public.perfis where id = auth.uid()),
    resposta = coalesce(nullif(left(btrim(p_resposta),300),''), resposta) where id = p_id;
end $f$;

-- Emite a partir da projeção (tudo ou nada). Repetir o mesmo pedido em até 2 minutos (toque duplo,
-- internet que caiu na resposta) devolve o número já emitido em vez de criar outro.
create or replace function public.ace_emitir(p_tipo text, p_itens jsonb, p_resp text, p_obs text, p_limpar boolean) returns int
language plpgsql security definer set search_path = '' as $f$
declare n int; i record; s record; v_itens jsonb; resta int;
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM emite pedidos.'; end if;
  if p_tipo is null or p_tipo not in ('c0','c1','t01','t10') then raise exception 'Tipo inválido.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Pedido sem itens.'; end if;
  if jsonb_array_length(p_itens) = 0 then raise exception 'Pedido sem itens.'; end if;
  if jsonb_array_length(p_itens) > 2000 then raise exception 'Pedido com itens demais.'; end if;
  for i in select x->>'c' as c, x->>'q' as q from jsonb_array_elements(p_itens) x loop
    if coalesce(i.q,'') !~ '^\d{1,4}$' or i.q::int < 1 or not exists (select 1 from public.ace_itens where cod = i.c) then
      raise exception 'Item inválido no pedido: %', coalesce(left(i.c,40),'sem código'); end if;
  end loop;
  -- nome vem do banco; peça repetida é somada
  select jsonb_agg(jsonb_build_object('c', t.c, 'n', coalesce(it.dados->>'n', t.c), 'q', t.q) order by t.ord) into v_itens
  from (select x->>'c' as c, sum((x->>'q')::int) as q, min(ord) as ord
        from jsonb_array_elements(p_itens) with ordinality as e(x, ord) group by 1) t join public.ace_itens it on it.cod = t.c;

  perform public.ace_travar();

  -- 1) já emitido agora há pouco pela mesma pessoa?
  select p.numero into n from public.ace_pedidos p
  where p.por = auth.uid() and p.tipo = p_tipo and p.st <> 'cancelado' and p.em > now() - interval '2 minutes'
    and (select jsonb_object_agg(x->>'c', (x->>'q')::int) from jsonb_array_elements(p.itens) x)
      = (select jsonb_object_agg(x->>'c', (x->>'q')::int) from jsonb_array_elements(v_itens) x)
  order by p.numero desc limit 1;
  if n is not null then return n; end if;

  -- 2) tudo precisa estar na projeção
  perform 1 from public.ace_projecao where cod in (select x->>'c' from jsonb_array_elements(v_itens) x) order by cod for update;
  for i in select x->>'c' as c, (x->>'q')::int as q,
             coalesce(case p_tipo when 'c0' then p.c0 when 'c1' then p.c1 when 't01' then p.t01 else p.t10 end, 0) as tem
           from jsonb_array_elements(v_itens) x left join public.ace_projecao p on p.cod = x->>'c' order by 1 loop
    if i.q > i.tem then
      raise exception 'A peça % tem % na projeção e o pedido pede %. Outra pessoa pode ter emitido ou alterado a lista. Atualize a tela e confira.', i.c, i.tem, i.q; end if;
  end loop;

  -- 3) transferência: precisa caber no estoque da origem, descontado o que já está saindo
  if p_tipo in ('t01','t10') then
    for i in select x->>'c' as c, (x->>'q')::int as q, coalesce(case p_tipo when 't01' then e.rp else e.pp end, 0) as est,
               coalesce((select sum(case p_tipo when 't01' then m.t01 else m.t10 end) from public.ace_mov_linhas() m where m.cod = x->>'c'), 0) as saindo
             from jsonb_array_elements(v_itens) x left join public.ace_estoque e on e.cod = x->>'c' order by 1 loop
      if i.q > i.est - i.saindo then
        raise exception 'A peça % não pode ser transferida: % tem % em estoque, % já saindo em outros pedidos, e o pedido pede %.',
          i.c, case p_tipo when 't01' then 'Rio Preto' else 'Prudente' end, i.est, i.saindo, i.q; end if;
    end loop;
  end if;

  insert into public.ace_pedidos(tipo, resp, obs, itens)
    values (p_tipo, nullif(left(btrim(p_resp),80),''), nullif(left(btrim(p_obs),500),''), v_itens) returning numero into n;
  -- sai sempre da projeção (p_limpar ficou só por compatibilidade): deixar lá permitiria pedir duas vezes
  update public.ace_projecao p set
    c0  = case when p_tipo='c0'  then p.c0-t.q  else p.c0 end, c1  = case when p_tipo='c1'  then p.c1-t.q  else p.c1 end,
    t01 = case when p_tipo='t01' then p.t01-t.q else p.t01 end, t10 = case when p_tipo='t10' then p.t10-t.q else p.t10 end
  from (select x->>'c' as c, (x->>'q')::int as q from jsonb_array_elements(v_itens) x) t where p.cod = t.c;
  delete from public.ace_projecao where c0=0 and c1=0 and t01=0 and t10=0;

  -- 4) liga as solicitações, da mais antiga para a mais nova, enquanto a quantidade emitida cobrir
  for i in select x->>'c' as c, (x->>'q')::int as q from jsonb_array_elements(v_itens) x loop
    resta := i.q;
    for s in select id, qtd from public.ace_solicitacoes where em_projecao and cod = i.c
        and st = case when p_tipo in ('c0','c1') then 'compra' else 'transferencia' end
        and loja = case when p_tipo in ('c0','t10') then 'RP' else 'PP' end
        order by criado_em, id for update loop
      exit when s.qtd > resta;
      update public.ace_solicitacoes set pedido = n, em_projecao = false where id = s.id;
      resta := resta - s.qtd;
    end loop;
  end loop;
  return n;
end $f$;

-- Mudança de situação: cancelado é definitivo, e a data de recebimento é do banco
create or replace function public.ace_pedido_antes() returns trigger
language plpgsql security definer set search_path = '' as $f$
begin
  if new.st is not distinct from old.st then return new; end if;
  perform public.ace_travar();
  if old.st = 'cancelado' then raise exception 'Pedido cancelado não pode ser reaberto. Emita um novo pedido.'; end if;
  if old.st = 'recebido' and new.st = 'cancelado' then raise exception 'Este pedido já foi recebido. Volte para "em aberto" antes de cancelar.'; end if;
  new.recebido_em := case when new.st = 'recebido' then now() end;
  return new;
end $f$;
drop trigger if exists ace_pedido_antes on public.ace_pedidos;
create trigger ace_pedido_antes before update of st on public.ace_pedidos for each row execute function public.ace_pedido_antes();

create or replace function public.ace_pedido_mudou() returns trigger
language plpgsql security definer set search_path = '' as $f$
begin
  if new.st = 'recebido' and old.st is distinct from 'recebido' then
    update public.ace_solicitacoes set st = 'chegou', analisado_em = now() where pedido = new.numero and st in ('compra','transferencia');
  elsif new.st = 'cancelado' and old.st is distinct from 'cancelado' then
    update public.ace_solicitacoes set st = 'nova', pedido = null where pedido = new.numero and st in ('compra','transferencia');
  elsif new.st = 'aberto' and old.st = 'recebido' then
    -- desfaz só o que o recebimento marcou (mesma data), não o que o ADM marcou à mão antes
    update public.ace_solicitacoes set st = case when new.tipo in ('c0','c1') then 'compra' else 'transferencia' end
      where pedido = new.numero and st = 'chegou' and (old.recebido_em is null or analisado_em = old.recebido_em);
  end if;
  return new;
end $f$;

-- ---------------------------------------------------------------------
-- 5) E-mail (Brevo pelo pg_net, a mesma chave e o mesmo remetente do Vendas Royal)
--    As funções internas são SECURITY INVOKER de propósito: só funcionam
--    quando chamadas de dentro das funções protegidas. Mesmo que alguém
--    libere a execução por engano, um usuário comum não lê a chave no Vault.
-- ---------------------------------------------------------------------
create or replace function public.ace_esc(t text) returns text
language sql immutable set search_path = '' as $f$
  select replace(replace(replace(replace(replace(
    regexp_replace(coalesce(t,''), '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g'),
    '&','&amp;'),'<','&lt;'),'>','&gt;'),'"','&quot;'),'''','&#39;');
$f$;

create or replace function public.ace_loja_nome(p text) returns text
language sql immutable set search_path = '' as $f$
  select case p when 'RP' then 'São José do Rio Preto' when 'PP' then 'Presidente Prudente' else 'As duas lojas' end;
$f$;

-- o que falta para conseguir enviar (null = tudo certo)
create or replace function public.ace_email_falta() returns text
language sql stable set search_path = '' as $f$
  select case
    when not exists (select 1 from vault.decrypted_secrets where name = 'brevo_api_key' and coalesce(btrim(decrypted_secret),'') <> '')
      then 'Falta a chave do Brevo no Supabase (Vault, nome brevo_api_key).'
    when not exists (select 1 from public.config where id = 1 and coalesce(btrim(dados->>'iscRemetente'),'') <> '')
      then 'Falta o e-mail remetente (Vendas Royal, Admin, Qualidade/ISC).' end;
$f$;

-- monta o e-mail. Todos os textos chegam crus e são escapados aqui.
-- p_info [[rótulo, valor],...]; p_itens [{c,n,q}]
create or replace function public.ace_email_html(p_titulo text, p_sub text, p_intro text, p_info jsonb, p_itens jsonb, p_nota text, p_botao text)
returns text
language plpgsql immutable set search_path = '' as $f$
declare v_info text; v_linhas text; v_total bigint; v_cod int;
  f constant text := 'font-family:Arial,Helvetica,sans-serif;';
begin
  select string_agg('<tr><td style="' || f || 'padding:5px 14px 5px 0;font-size:13px;color:#6b7280;vertical-align:top;white-space:nowrap">'
      || public.ace_esc(x->>0) || '</td><td style="' || f || 'padding:5px 0;font-size:14px;color:#1f2328;font-weight:bold;vertical-align:top">'
      || public.ace_esc(x->>1) || '</td></tr>', '' order by ord)
    into v_info from jsonb_array_elements(p_info) with ordinality as e(x, ord) where coalesce(x->>1,'') <> '';
  select string_agg('<tr><td style="' || f || 'padding:10px 8px 10px 0;border-bottom:1px solid #eceef1;font-size:13px;color:#4b5563;vertical-align:top;white-space:nowrap">'
      || public.ace_esc(x->>'c') || '</td><td style="' || f || 'padding:10px 8px;border-bottom:1px solid #eceef1;font-size:14px;line-height:19px;color:#1f2328;vertical-align:top">'
      || public.ace_esc(x->>'n') || '</td><td align="right" style="' || f || 'padding:10px 0 10px 8px;border-bottom:1px solid #eceef1;font-size:15px;color:#1f2328;font-weight:bold;vertical-align:top">'
      || public.ace_esc(x->>'q') || '</td></tr>', '' order by ord), sum((x->>'q')::bigint), count(*)
    into v_linhas, v_total, v_cod from jsonb_array_elements(p_itens) with ordinality as e(x, ord);
  return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'
    || public.ace_esc(p_titulo) || '</title></head><body style="margin:0;padding:0;background:#f3f4f6">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6"><tr><td align="center" style="padding:20px 10px">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:10px;border-top:4px solid #c4161c">'
    || '<tr><td style="padding:22px 20px 0"><div style="' || f || 'font-size:12px;color:#6b7280">Royal Enfield Bravick, Acessórios</div>'
    || '<div style="' || f || 'font-size:21px;line-height:27px;font-weight:bold;color:#1f2328;padding-top:6px">' || public.ace_esc(p_titulo) || '</div>'
    || case when coalesce(p_sub,'') <> '' then '<div style="' || f || 'font-size:15px;line-height:21px;color:#1f2328;padding-top:3px">' || public.ace_esc(p_sub) || '</div>' else '' end
    || '<div style="' || f || 'font-size:14px;line-height:21px;color:#4b5563;padding-top:12px">' || public.ace_esc(p_intro) || '</div></td></tr>'
    || case when v_info is not null then '<tr><td style="padding:14px 20px 0"><table role="presentation" cellpadding="0" cellspacing="0">' || v_info || '</table></td></tr>' else '' end
    || case when v_linhas is not null then '<tr><td style="padding:14px 20px 0"><table width="100%" cellpadding="0" cellspacing="0"><tr>'
         || '<th align="left" style="' || f || 'padding:8px 8px 8px 0;border-bottom:2px solid #1f2328;font-size:12px;color:#6b7280">Código</th>'
         || '<th align="left" style="' || f || 'padding:8px;border-bottom:2px solid #1f2328;font-size:12px;color:#6b7280">Peça</th>'
         || '<th align="right" style="' || f || 'padding:8px 0 8px 8px;border-bottom:2px solid #1f2328;font-size:12px;color:#6b7280">Qtd.</th></tr>'
         || v_linhas || '<tr><td colspan="2" style="' || f || 'padding:10px 8px 10px 0;font-size:13px;color:#6b7280">Total: '
         || v_cod || case when v_cod = 1 then ' código' else ' códigos' end || '</td><td align="right" style="' || f || 'padding:10px 0 10px 8px;font-size:15px;font-weight:bold;color:#1f2328">'
         || v_total || '</td></tr></table></td></tr>' else '' end
    || case when coalesce(p_nota,'') <> '' then '<tr><td style="padding:12px 20px 0"><div style="' || f || 'font-size:14px;line-height:21px;color:#1f2328;background:#f7f7f8;border-radius:8px;padding:12px 14px"><b>Observação</b><br>'
         || replace(replace(public.ace_esc(p_nota), chr(13), ''), chr(10), '<br>') || '</div></td></tr>' else '' end
    || '<tr><td align="center" style="padding:22px 20px 8px"><a href="https://andrefreitas-sudo.github.io/acessorios-bravick/" style="' || f
    || 'display:inline-block;background:#c4161c;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:13px 26px;border-radius:8px">'
    || public.ace_esc(p_botao) || '</a></td></tr>'
    || '<tr><td align="center" style="' || f || 'padding:8px 20px 22px;font-size:12px;line-height:18px;color:#6b7280">Mensagem automática do sistema Acessórios Bravick.</td></tr>'
    || '</table></td></tr></table></body></html>';
end $f$;

-- Limite diário deste sistema. A conta do Brevo (cerca de 300 por dia no plano gratuito) é a mesma do
-- Vendas Royal: aqui são no máximo 150 mensagens por dia, das quais 80 de pedidos de vendedores.
-- Devolve o aviso quando p_n mensagens a mais passariam do limite; null = pode enviar.
create or replace function public.ace_email_cota(p_motivo text, p_n int) returns text
language plpgsql set search_path = '' as $f$
declare v_ini timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'; t int; v_sol int;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ace_email_cota', 0));
  select count(*), count(*) filter (where motivo = 'solicitacao') into t, v_sol
    from public.ace_emails where em >= v_ini and request_id is not null;
  if t + p_n > 150 then return 'Limite de 150 mensagens por dia deste sistema: hoje já saíram ' || t || ' e este aviso precisa de ' || p_n || '.'; end if;
  if p_motivo = 'solicitacao' and v_sol + p_n > 80 then
    return 'Limite de 80 mensagens por dia para pedidos de vendedores: hoje já saíram ' || v_sol || ' e este aviso precisa de ' || p_n || '.'; end if;
  return null;
end $f$;

-- quantas pessoas ativas e marcadas recebem este aviso
create or replace function public.ace_email_quantos(p_motivo text, p_lojas text[]) returns int
language sql stable set search_path = '' as $f$
  select count(*)::int from public.ace_destinatarios x where x.ativo and (x.loja is null or x.loja = any(p_lojas))
    and case p_motivo when 'compra' then x.compra when 'transferencia' then x.transferencia when 'solicitacao' then x.solicitacao else false end;
$f$;

-- uma mensagem por pessoa (ninguém vê o endereço dos outros) e uma linha no histórico por pessoa.
-- Devolve quantos envios começaram. Nunca levanta erro por causa de um envio.
create or replace function public.ace_email_disparar(p_motivo text, p_ref text, p_pedido int, p_por uuid, p_lojas text[], p_dest bigint,
  p_assunto text, p_html text, p_pdf text, p_arquivo text) returns int
language plpgsql set search_path = '' as $f$
declare d record; v_falta text; v_cota text; v_key text; v_rem text; v_body jsonb; v_req bigint; n int := 0;
begin
  v_falta := public.ace_email_falta();
  if v_falta is null then
    v_cota := public.ace_email_cota(p_motivo, case when p_dest is not null then 1 else public.ace_email_quantos(p_motivo, p_lojas) end);
    if v_cota is not null then      -- uma linha por dia e por motivo basta
      if not exists (select 1 from public.ace_emails where motivo = p_motivo and para = '(ninguém)' and detalhe like 'Limite de %'
          and (em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date) then
        insert into public.ace_emails(motivo, referencia, para, st, detalhe, pedido, por)
          values (p_motivo, p_ref, '(ninguém)', 'erro', v_cota || ' Os avisos voltam amanhã.', p_pedido, p_por); end if;
      return 0;
    end if;
  end if;
  if v_falta is null then
    select btrim(decrypted_secret) into v_key from vault.decrypted_secrets where name = 'brevo_api_key' limit 1;
    select btrim(dados->>'iscRemetente') into v_rem from public.config where id = 1;
    v_body := jsonb_build_object('sender', jsonb_build_object('name','Acessórios Bravick','email',v_rem),
      'subject', left(regexp_replace(p_assunto, '\s+', ' ', 'g'), 180), 'htmlContent', p_html);
    if p_pdf is not null then
      v_body := v_body || jsonb_build_object('attachment', jsonb_build_array(jsonb_build_object('content', p_pdf, 'name', p_arquivo))); end if;
  end if;
  for d in
    select x.nome, x.email from public.ace_destinatarios x
    where case when p_dest is not null then x.id = p_dest
      else x.ativo and (x.loja is null or x.loja = any(p_lojas))
        and case p_motivo when 'compra' then x.compra when 'transferencia' then x.transferencia when 'solicitacao' then x.solicitacao else false end end
    order by x.id
  loop
    if v_falta is not null then
      insert into public.ace_emails(motivo, referencia, para, st, detalhe, pedido, por)
        values (p_motivo, p_ref, d.email, 'erro', v_falta, p_pedido, p_por);
      continue;
    end if;
    begin
      select net.http_post(
        url := 'https://api.brevo.com/v3/smtp/email',
        body := v_body || jsonb_build_object('to', jsonb_build_array(jsonb_build_object('email', d.email, 'name', left(d.nome,70)))),
        headers := jsonb_build_object('api-key', v_key, 'Content-Type','application/json', 'accept','application/json'),
        timeout_milliseconds := 30000) into v_req;
      insert into public.ace_emails(motivo, referencia, para, request_id, pedido, por)
        values (p_motivo, p_ref, d.email, v_req, p_pedido, p_por);
      n := n + 1;
    exception when others then
      -- só o código do erro: a mensagem original poderia trazer dados do envio
      insert into public.ace_emails(motivo, referencia, para, st, detalhe, pedido, por)
        values (p_motivo, p_ref, d.email, 'erro', 'Não foi possível iniciar o envio (código ' || sqlstate || ').', p_pedido, p_por);
    end;
  end loop;
  return n;
end $f$;

-- lê as respostas do Brevo guardadas pelo pg_net e acerta o histórico e os pedidos
create or replace function public.ace_emails_atualizar() returns void
language plpgsql set search_path = '' as $f$
begin
  with r as (
    update public.ace_emails e set
      st = case when h.status_code between 200 and 299 then 'enviado' else 'erro' end,
      detalhe = case
        when h.status_code between 200 and 299 then null
        when h.status_code = 401 then 'O Brevo recusou a chave de acesso (erro 401).'
        when h.status_code = 402 then 'O Brevo recusou por falta de créditos (erro 402).'
        when h.status_code = 429 then 'O Brevo recusou por excesso de envios (erro 429).'
        when h.status_code is not null then 'O Brevo recusou o envio (erro ' || h.status_code || ')'
          || coalesce(': ' || substring(h.content from '"message"\s*:\s*"([^"]{1,200})'), '') || '.'
        when h.timed_out then 'O Brevo demorou para responder. A mensagem pode ou não ter chegado.'
        else 'Sem conexão com o Brevo.' end
    from net._http_response h
    -- a data evita confundir com uma resposta antiga de mesmo número
    where e.st = 'enviando' and h.id = e.request_id and h.created >= e.em - interval '1 minute'
    returning e.pedido
  )
  -- se o último envio de um pedido falhou, o pedido não pode continuar como "enviado"
  update public.ace_pedidos p set email_qtd = nullif(q.bons, 0), email_em = case when q.bons > 0 then p.email_em end
  from (select e.pedido, e.em, count(*) filter (where coalesce(
            case when h.id is null then e.st when h.status_code between 200 and 299 then 'enviado' else 'erro' end, e.st) <> 'erro')::int as bons
        from public.ace_emails e
        left join net._http_response h on e.st = 'enviando' and h.id = e.request_id and h.created >= e.em - interval '1 minute'
        where e.pedido in (select r.pedido from r where r.pedido is not null)
        group by 1, 2) q
  where q.pedido = p.numero and q.em = p.email_em and p.email_qtd is distinct from nullif(q.bons, 0);
  -- o pg_net guarda as respostas por poucas horas
  update public.ace_emails set detalhe = 'Sem confirmação: a resposta do Brevo não está mais disponível.'
    where st = 'enviando' and detalhe is null and em < now() - interval '1 day';
end $f$;

create or replace function public.ace_conferir_emails() returns void
language plpgsql security definer set search_path = '' as $f$
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM vê os avisos por e-mail.'; end if;
  perform public.ace_emails_atualizar();
end $f$;

-- ADM envia (ou reenvia) um pedido emitido. Devolve quantos destinatários; 0 = ninguém marcado.
create or replace function public.ace_enviar_pedido(p_numero int, p_pdf text) returns int
language plpgsql security definer set search_path = '' as $f$
declare
  o public.ace_pedidos; v_uid uuid := auth.uid(); v_pdf text; v_bin bytea; v_lojas text[]; v_motivo text;
  v_num text; v_tit text; v_sub text; v_falta text; v_itens jsonb; n int; v_quem int;
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM envia pedidos por e-mail.'; end if;

  -- PDF opcional: base64 puro ou "data:application/pdf;base64,..."
  if length(p_pdf) > 4400000 then raise exception 'O PDF passou do limite de 3 MB e não foi enviado. O pedido continua emitido.'; end if;
  v_pdf := nullif(regexp_replace(regexp_replace(coalesce(p_pdf,''), '^data:[^,]{0,100},', ''), '\s', '', 'g'), '');
  if v_pdf is not null then
    begin v_bin := decode(v_pdf, 'base64');
    exception when others then raise exception 'O arquivo enviado não é um PDF válido.'; end;
    if substring(v_bin from 1 for 5) <> '\x255044462d'::bytea then raise exception 'O arquivo enviado não é um PDF válido.'; end if;
    if octet_length(v_bin) > 3145728 then raise exception 'O PDF passou do limite de 3 MB e não foi enviado. O pedido continua emitido.'; end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ace_email' || v_uid::text, 0));
  select * into o from public.ace_pedidos where numero = p_numero for update;
  if o.numero is null then raise exception 'Pedido não encontrado.'; end if;
  if o.st = 'cancelado' then raise exception 'Este pedido foi cancelado e não pode ser enviado.'; end if;

  begin perform public.ace_emails_atualizar(); exception when others then null; end;

  v_motivo := case when o.tipo in ('c0','c1') then 'compra' else 'transferencia' end;
  v_lojas := case o.tipo when 'c0' then array['RP'] when 'c1' then array['PP'] else array['RP','PP'] end;
  v_quem := public.ace_email_quantos(v_motivo, v_lojas);
  if v_quem = 0 then return 0; end if;

  v_falta := public.ace_email_falta();
  if v_falta is not null then raise exception 'O e-mail não foi enviado. %', v_falta; end if;

  -- limites contra envio repetido
  if exists (select 1 from public.ace_emails where pedido = o.numero and st <> 'erro' and em > now() - interval '1 minute') then
    raise exception 'Este pedido acabou de ser enviado. Aguarde um minuto para reenviar.'; end if;
  if (select count(distinct em) from public.ace_emails where pedido = o.numero and em > now() - interval '24 hours') >= 6 then
    raise exception 'Este pedido já foi enviado 6 vezes nas últimas 24 horas. Tente de novo amanhã.'; end if;
  if (select count(distinct (pedido, em)) from public.ace_emails where por = v_uid and motivo in ('compra','transferencia') and em > now() - interval '1 hour') >= 30 then
    raise exception 'Você já enviou 30 pedidos por e-mail na última hora. Aguarde um pouco.'; end if;

  v_falta := public.ace_email_cota(v_motivo, v_quem);
  if v_falta is not null then raise exception 'O e-mail não foi enviado. % O pedido continua emitido. Baixe o PDF e envie por outro meio, ou reenvie amanhã.', v_falta; end if;

  v_num := lpad(o.numero::text, greatest(4, length(o.numero::text)), '0');
  v_tit := case v_motivo when 'compra' then 'Pedido de compra' else 'Transferência' end || ' nº ' || v_num;
  v_sub := case o.tipo when 'c0' then 'Para ' || public.ace_loja_nome('RP') when 'c1' then 'Para ' || public.ace_loja_nome('PP')
    when 't01' then public.ace_loja_nome('RP') || ' para ' || public.ace_loja_nome('PP')
    else public.ace_loja_nome('PP') || ' para ' || public.ace_loja_nome('RP') end;
  select jsonb_agg(jsonb_build_object('c', x->>'c', 'n', coalesce(i.dados->>'n', x->>'n', ''), 'q', x->>'q') order by ord)
    into v_itens from jsonb_array_elements(o.itens) with ordinality as e(x, ord) left join public.ace_itens i on i.cod = x->>'c';

  n := public.ace_email_disparar(v_motivo, 'Pedido ' || v_num, o.numero, v_uid, v_lojas, null,
    v_tit || ': ' || v_sub,
    public.ace_email_html(v_tit, v_sub,
      case v_motivo when 'compra' then 'Um pedido de compra de acessórios foi emitido.' else 'Um pedido de transferência de acessórios entre as lojas foi emitido.' end
        || case when v_pdf is not null then ' O PDF completo está anexado.' else '' end,
      case when v_motivo = 'compra' then jsonb_build_array(jsonb_build_array('Origem', 'Fornecedor'),
             jsonb_build_array('Destino', public.ace_loja_nome(v_lojas[1])))
           else jsonb_build_array(jsonb_build_array('Origem', public.ace_loja_nome(case o.tipo when 't01' then 'RP' else 'PP' end)),
             jsonb_build_array('Destino', public.ace_loja_nome(case o.tipo when 't01' then 'PP' else 'RP' end))) end
        || jsonb_build_array(jsonb_build_array('Responsável', o.resp),
             jsonb_build_array('Emitido em', to_char(o.em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI'))),
      v_itens, o.obs, 'Abrir o sistema'),
    v_pdf, case v_motivo when 'compra' then 'Compra_' else 'Transferencia_' end || v_num || '.pdf');
  if n = 0 then raise exception 'Não foi possível iniciar o envio do e-mail. O pedido continua emitido. Tente reenviar em alguns minutos.'; end if;
  update public.ace_pedidos set email_em = now(), email_qtd = n where numero = o.numero;
  return n;
end $f$;

create or replace function public.ace_teste_aviso(p_id bigint) returns text
language plpgsql security definer set search_path = '' as $f$
declare d public.ace_destinatarios; v_uid uuid := auth.uid(); v_falta text;
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM envia testes.'; end if;
  select * into d from public.ace_destinatarios where id = p_id;
  if d.id is null then raise exception 'Destinatário não encontrado.'; end if;
  v_falta := public.ace_email_falta();
  if v_falta is not null then raise exception 'O teste não foi enviado. %', v_falta; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ace_email' || v_uid::text, 0));
  if exists (select 1 from public.ace_emails where motivo = 'teste' and st <> 'erro' and lower(para) = lower(d.email) and em > now() - interval '1 minute') then
    raise exception 'Um teste acabou de ser enviado para esta pessoa. Aguarde um minuto.'; end if;
  if (select count(*) from public.ace_emails where motivo = 'teste' and por = v_uid and em > now() - interval '1 hour') >= 10 then
    raise exception 'Você já enviou 10 testes na última hora. Aguarde um pouco.'; end if;
  v_falta := public.ace_email_cota('teste', 1);
  if v_falta is not null then raise exception 'O teste não foi enviado. %', v_falta; end if;
  if public.ace_email_disparar('teste', 'Teste', null, v_uid, null, d.id, 'Teste: avisos do sistema Acessórios Bravick',
    public.ace_email_html('Os avisos estão funcionando', null, 'Olá, ' || d.nome || '! Este é um teste. Veja o que está marcado para este e-mail:',
      jsonb_build_array(jsonb_build_array('Loja', public.ace_loja_nome(d.loja)),
        jsonb_build_array('Compras', case when d.compra then 'Sim' else 'Não' end),
        jsonb_build_array('Transferências', case when d.transferencia then 'Sim' else 'Não' end),
        jsonb_build_array('Pedidos de vendedores', case when d.solicitacao then 'Sim' else 'Não' end),
        jsonb_build_array('Situação', case when d.ativo then 'Ativo' else 'Inativo: não recebe avisos' end)),
      '[]'::jsonb, null, 'Abrir o sistema'), null, null) = 0 then
    raise exception 'Não foi possível iniciar o envio do teste. Tente de novo em alguns minutos.'; end if;
  return 'Teste enviado para ' || d.email || '. Confira a caixa de entrada e o spam.';
end $f$;

-- Vendedor pediu peça: avisa os marcados em "Pedidos de vendedores".
-- É um gatilho, e não uma mudança em ace_solicitar. Qualquer falha é engolida, e a espera
-- por outro envio é de no máximo 2 segundos: o pedido do vendedor sempre fica gravado.
-- O mesmo vendedor pedindo a mesma peça de novo em menos de 1 hora não gera outro e-mail.
create or replace function public.ace_sol_avisar() returns trigger
language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $f$
declare v_ref text := 'Solicitação ' || new.id;
begin
  begin
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ace_sol' || new.vendedor::text, 0));
    if exists (select 1 from public.ace_emails e join public.ace_solicitacoes s on e.referencia = 'Solicitação ' || s.id
        where e.motivo = 'solicitacao' and e.por = new.vendedor and e.st <> 'erro' and e.em > now() - interval '1 hour'
          and s.vendedor = new.vendedor and s.cod = new.cod and s.id <> new.id) then return new; end if;
    if (select count(distinct referencia) from public.ace_emails where por = new.vendedor and motivo = 'solicitacao' and em > now() - interval '1 hour') >= 30 then
      -- passou do limite: o pedido fica gravado, sem e-mail, com um único registro por hora
      if not exists (select 1 from public.ace_emails where por = new.vendedor and motivo = 'solicitacao' and para = '(ninguém)' and em > now() - interval '1 hour') then
        insert into public.ace_emails(motivo, referencia, para, st, detalhe, por) values ('solicitacao', v_ref, '(ninguém)', 'erro',
          'Mais de 30 pedidos de ' || new.vendedor_nome || ' em uma hora. Os seguintes ficaram só no sistema, sem e-mail.', new.vendedor); end if;
      return new;
    end if;
    perform public.ace_email_disparar('solicitacao', v_ref, null, new.vendedor, array[new.loja], null,
      'Pedido de peça: ' || new.qtd || ' x ' || new.nome || ' (' || public.ace_loja_nome(new.loja) || ')',
      public.ace_email_html('Um vendedor pediu uma peça', 'Para ' || public.ace_loja_nome(new.loja),
        'A peça está sem estoque na loja e o pedido aguarda a sua análise no sistema.',
        jsonb_build_array(jsonb_build_array('Vendedor', new.vendedor_nome), jsonb_build_array('Loja', public.ace_loja_nome(new.loja)),
          jsonb_build_array('Cliente', new.cliente),
          jsonb_build_array('Pedido em', to_char(new.criado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI'))),
        jsonb_build_array(jsonb_build_object('c', new.cod, 'n', new.nome, 'q', new.qtd)), new.obs, 'Analisar o pedido'), null, null);
  exception when others then
    begin
      insert into public.ace_emails(motivo, referencia, para, st, detalhe, por) values ('solicitacao', v_ref, '(ninguém)', 'erro',
        'O aviso não foi enviado (código ' || sqlstate || '). O pedido está gravado no sistema.', new.vendedor);
    exception when others then null; end;
  end;
  return new;
end $f$;
drop trigger if exists ace_sol_avisar on public.ace_solicitacoes;
create trigger ace_sol_avisar after insert on public.ace_solicitacoes for each row execute function public.ace_sol_avisar();

-- ---------------------------------------------------------------------
-- 6) Sugestões de compra e transferência
--    Saldo de cada loja = estoque + a caminho - a sair, contando a projeção,
--    os pedidos em aberto e os já recebidos que ainda não entraram em uma
--    atualização de estoque.
--    Transferir: destino com saldo 0 ou menos e origem com 2 ou mais (também
--    fisicamente, porque não dá para transferir o que ainda não chegou). A
--    origem sempre fica com ao menos 1.
--    Comprar: as duas com saldo 0 ou menos e procura não atendida nos últimos
--    90 dias. Procura = solicitações de vendedores ainda sem pedido emitido e
--    orçamentos em aberto. Como a mesma venda pode estar nos dois, a quantidade
--    usa o maior dos dois números, nunca a soma.
-- ---------------------------------------------------------------------
create or replace function public.ace_sugestoes() returns json
language plpgsql stable security definer set search_path = '' as $f$
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM vê as sugestões.'; end if;
  return (
    with m as (            -- previsto (projeção e pedidos em aberto) e já recebido fora da última planilha
      select cod, sum(c0) filter (where not rec) c0, sum(c1) filter (where not rec) c1, sum(t01) filter (where not rec) t01, sum(t10) filter (where not rec) t10,
             sum(c0) filter (where rec) rc0, sum(c1) filter (where rec) rc1, sum(t01) filter (where rec) rt01, sum(t10) filter (where rec) rt10
      from (select cod, c0::bigint, c1::bigint, t01::bigint, t10::bigint, false as rec from public.ace_projecao
            union all select cod, c0, c1, t01, t10, recebido from public.ace_mov_linhas()) x group by 1
    ), sol as (
      select cod, loja, count(*) n, sum(qtd) q from public.ace_solicitacoes
      where criado_em > now() - interval '90 days'
        and (st = 'nova' or (st in ('compra','transferencia') and pedido is null)) group by 1, 2
    ), orc as (            -- orçamentos repetidos para o mesmo cliente contam uma vez só
      select cod, loja, count(*) n, sum(q) q from (
        select x->>'c' as cod, o.loja, max((x->>'q')::int) q
        from public.ace_orcamentos o cross join lateral jsonb_array_elements(o.itens) x
        where o.st = 'aberto' and o.criado_em > now() - interval '90 days'
        group by 1, 2, o.vendedor, lower(o.cliente)) t group by 1, 2
    ), lj as (             -- uma linha por peça e loja
      select i.cod, i.ordem, l.loja, case l.loja when 'RP' then e.rp else e.pp end::bigint as est,
        case l.loja when 'RP' then coalesce(m.c0,0)+coalesce(m.t10,0) else coalesce(m.c1,0)+coalesce(m.t01,0) end as vem,
        case l.loja when 'RP' then coalesce(m.t01,0) else coalesce(m.t10,0) end as sai,
        case l.loja when 'RP' then coalesce(m.rc0,0)+coalesce(m.rt10,0) else coalesce(m.rc1,0)+coalesce(m.rt01,0) end as veio,
        case l.loja when 'RP' then coalesce(m.rt01,0) else coalesce(m.rt10,0) end as saiu,
        coalesce(sol.n,0) sn, coalesce(sol.q,0) sq, coalesce(orc.n,0) onu, coalesce(orc.q,0) oq
      from public.ace_itens i join public.ace_estoque e on e.cod = i.cod
      cross join (values ('RP'),('PP')) l(loja)
      left join m on m.cod = i.cod
      left join sol on sol.cod = i.cod and sol.loja = l.loja
      left join orc on orc.cod = i.cod and orc.loja = l.loja
    ), s as (
      select *, est + vem + veio - sai - saiu as saldo, greatest(sq, oq) as procura,
        case loja when 'RP' then 'Rio Preto' else 'Prudente' end as nome,
        case loja when 'RP' then 'Rio Preto' else 'Prudente' end || ' tem ' || est || ' em estoque'
          || case when vem > 0 then ', ' || vem || ' a caminho' else '' end
          || case when sai > 0 then ', ' || sai || ' a sair' else '' end
          || case when veio > 0 then ', ' || veio || ' já recebida' || case when veio > 1 then 's' else '' end || ' e fora da última planilha' else '' end
          || case when saiu > 0 then ', ' || saiu || ' já transferida' || case when saiu > 1 then 's' else '' end || ' e ainda na última planilha' else '' end as situ,
        nullif(concat_ws(' e ',
          case when sn > 0 then sn || case when sn = 1 then ' pedido de vendedor sem atendimento (' else ' pedidos de vendedores sem atendimento (' end
            || sq || case when sq = 1 then ' peça)' else ' peças)' end end,
          case when onu > 0 then onu || case when onu = 1 then ' cliente com orçamento em aberto (' else ' clientes com orçamento em aberto (' end
            || oq || case when oq = 1 then ' peça)' else ' peças)' end end), '') as proc_txt
      from lj
    ), r as (
      -- d = loja que recebe, o = a outra loja
      select d.cod, d.ordem, 'transferencia' as acao, case d.loja when 'PP' then 't01' else 't10' end as tipo,
        t.qtd, o.situ || '. ' || d.situ || '. '
          || case when d.proc_txt is not null then 'Em ' || d.nome || ', nos últimos 90 dias: ' || d.proc_txt || '.'
             else 'Transferir ' || t.qtd || ' deixa ' || d.nome || ' com ' || (d.saldo + t.qtd) || ' e ' || o.nome || ' com ' || (o.saldo - t.qtd) || '.' end as motivo,
        d.procura
      from s d join s o on o.cod = d.cod and o.loja <> d.loja
      cross join lateral (select least(greatest(d.procura, 1) - d.saldo, least(o.saldo, o.est - o.sai - o.saiu) - 1) as qtd) t
      where d.saldo <= 0 and least(o.saldo, o.est - o.sai - o.saiu) >= 2
      union all
      select d.cod, d.ordem, 'compra', case d.loja when 'RP' then 'c0' else 'c1' end,
        least(d.procura - d.saldo, 9999),
        case d.loja when 'RP' then d.situ || '. ' || o.situ else o.situ || '. ' || d.situ end
          || '. Em ' || d.nome || ', nos últimos 90 dias: ' || d.proc_txt || '.', d.procura
      from s d join s o on o.cod = d.cod and o.loja <> d.loja
      where d.saldo <= 0 and o.saldo <= 0 and d.procura > 0
    )
    select coalesce(json_agg(json_build_object('cod', cod, 'acao', acao, 'tipo', tipo, 'qtd', qtd, 'motivo', motivo)
      order by procura desc, ordem, cod, tipo), '[]'::json) from r);
end $f$;

-- ---------------------------------------------------------------------
-- 7) Quem pode executar: só usuários logados, e só as funções da tela
-- ---------------------------------------------------------------------
do $g$ declare f record; begin
  for f in select p.oid::regprocedure as a, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('ace_dest_conferir','ace_esc','ace_loja_nome','ace_travar','ace_mov_linhas','ace_pedido_antes','ace_pedido_mudou','ace_email_cota','ace_email_quantos','ace_email_falta','ace_email_html','ace_email_disparar','ace_emails_atualizar','ace_sol_avisar',
      'ace_salvar_orcamento','ace_orcamento_situacao','ace_conferir_emails','ace_enviar_pedido','ace_teste_aviso','ace_sugestoes','ace_salvar_projecao','ace_movimento','ace_analisar','ace_emitir','ace_valores','ace_mao_obra') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.a);
    if f.proname in ('ace_salvar_orcamento','ace_orcamento_situacao','ace_conferir_emails','ace_enviar_pedido','ace_teste_aviso','ace_sugestoes','ace_salvar_projecao','ace_movimento','ace_analisar','ace_emitir','ace_valores','ace_mao_obra') then
      execute format('grant execute on function %s to authenticated', f.a); end if;
  end loop;
end $g$;

-- ---------------------------------------------------------------------
-- 8) Ligação com os logins. Fica por último porque segura a tabela de logins
--    até o commit. Se o login for excluído, o orçamento continua existindo.
-- ---------------------------------------------------------------------
do $g$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.ace_orcamentos'::regclass and contype = 'f') then
    alter table public.ace_orcamentos add constraint ace_orcamentos_vendedor_fkey
      foreign key (vendedor) references auth.users(id) on delete set null;
  end if;
end $g$;

notify pgrst, 'reload schema';
commit;

-- ---------------------------------------------------------------------
-- 9) Bucket privado com os PDFs dos orçamentos (à parte: se o Supabase não
--    permitir, só o envio do link fica indisponível, o resto já está valendo)
--    Caminho: <uid>/<id do orçamento>-<aleatório>.pdf. Não há regra de
--    alteração nem de exclusão: um link já enviado ao cliente não muda.
--    As regras só são criadas se faltarem. Para mudar uma delas, apague-a
--    antes em Storage > Policies.
-- ---------------------------------------------------------------------
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
do $g$ begin
  insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('orcamentos', 'orcamentos', false, 5242880, array['application/pdf'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
exception when others then
  raise warning 'O bucket "orcamentos" não foi criado (%). Crie em Storage > New bucket: privado, 5 MB, só application/pdf.', sqlerrm;
end $g$;
do $g$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'ace_orc_pdf_enviar') then
    create policy ace_orc_pdf_enviar on storage.objects for insert to authenticated with check (
      bucket_id = 'orcamentos'
      and (select public.ace_papel()) is not null
      and (storage.foldername(name))[1] = (select auth.uid())::text
      and name ~ '^[0-9a-f-]{36}/\d{1,18}-[A-Za-z0-9_-]{8,80}\.pdf$'
      -- o orçamento precisa existir e ser visível para quem envia (a própria RLS responde)
      and exists (select 1 from public.ace_orcamentos o
                  where o.id::text = split_part(split_part(objects.name, '/', 2), '-', 1)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'ace_orc_pdf_ler') then
    create policy ace_orc_pdf_ler on storage.objects for select to authenticated using (
      bucket_id = 'orcamentos'
      and ((select public.ace_e_adm())
        or ((select public.ace_papel()) is not null and (storage.foldername(name))[1] = (select auth.uid())::text)));
  end if;
exception when others then
  raise warning 'As regras do bucket "orcamentos" não foram criadas (%). O restante da versão 2 está valendo. Rode este arquivo de novo ou crie as regras ace_orc_pdf_enviar e ace_orc_pdf_ler em Storage > Policies.', sqlerrm;
end $g$;
commit;

-- conferência: aparece como resultado no SQL Editor
select 'Versão 2 aplicada' as banco,
  case when exists (select 1 from storage.buckets where id = 'orcamentos' and not public)
    and (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('ace_orc_pdf_enviar','ace_orc_pdf_ler')) = 2
  then 'Pronto' else 'FALTA: link do orçamento indisponível, veja o aviso (warning)' end as arquivos;
