-- =====================================================================
-- ACESSÓRIOS BRAVICK (consulta do vendedor + painel do ADM)
-- Roda no mesmo projeto do Vendas Royal e usa os mesmos logins.
-- Só cria objetos com prefixo "ace_". Não altera tabelas, regras nem
-- funções do Vendas Royal. Pode ser executado de novo com segurança.
-- =====================================================================
begin;

-- 1) Quem é ADM neste sistema (independe do perfil no Vendas Royal)
create table if not exists public.ace_adm(
  user_id uuid primary key references auth.users(id) on delete cascade,
  nivel text not null default 'estoque' check (nivel in ('geral','estoque')),
  so_estoque boolean not null default false,   -- login criado só para este sistema (inativo no Vendas Royal)
  criado_em timestamptz not null default now()
);

-- 'geral' | 'estoque' | 'vendedor' | null (sem acesso)
create or replace function public.ace_papel() returns text
language sql stable security definer set search_path = '' as $f$
  select case
    when a.user_id is not null and (a.so_estoque or p.ativo is not false) then a.nivel
    when p.ativo is not false then 'vendedor' end
  from public.perfis p left join public.ace_adm a on a.user_id = p.id
  where p.id = auth.uid();
$f$;
create or replace function public.ace_e_adm() returns boolean
language sql stable security definer set search_path = '' as $f$
  select coalesce(public.ace_papel() in ('geral','estoque'), false);
$f$;

-- 2) Catálogo e estoque
create table if not exists public.ace_itens(
  cod text primary key,
  ordem int not null default 0,
  dados jsonb not null,
  preco numeric(12,2),
  preco_manual numeric(12,2) check (preco_manual is null or preco_manual > 0)
);
create table if not exists public.ace_estoque(
  cod text primary key references public.ace_itens(cod) on delete cascade,
  rp int not null default 0 check (rp >= 0),
  pp int not null default 0 check (pp >= 0)
);
create table if not exists public.ace_cargas(
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  por uuid default auth.uid(),
  por_nome text,
  arquivo text,
  itens jsonb not null            -- foto completa do estoque, para conferir ou voltar atrás
);

-- 3) Só do ADM: projeção e pedidos emitidos
create table if not exists public.ace_projecao(
  cod text primary key references public.ace_itens(cod) on delete cascade,
  c0 int not null default 0 check (c0 between 0 and 9999),
  c1 int not null default 0 check (c1 between 0 and 9999),
  t01 int not null default 0 check (t01 between 0 and 9999),
  t10 int not null default 0 check (t10 between 0 and 9999)
);
create table if not exists public.ace_pedidos(
  numero int generated always as identity primary key,
  tipo text not null check (tipo in ('c0','c1','t01','t10')),
  em timestamptz not null default now(),
  st text not null default 'aberto' check (st in ('aberto','recebido','cancelado')),
  resp text, obs text,
  itens jsonb not null,
  por uuid default auth.uid()
);

-- 4) Solicitações dos vendedores
create table if not exists public.ace_solicitacoes(
  id bigint generated always as identity primary key,
  cod text not null references public.ace_itens(cod),
  nome text not null,
  loja text not null check (loja in ('RP','PP')),
  qtd int not null check (qtd between 1 and 99),
  cliente text, obs text,
  st text not null default 'nova' check (st in ('nova','compra','transferencia','chegou','recusada','cancelada')),
  resposta text,
  em_projecao boolean not null default false,
  pedido int references public.ace_pedidos(numero),
  vendedor uuid not null references auth.users(id) on delete cascade,
  vendedor_nome text not null,
  criado_em timestamptz not null default now(),
  analisado_em timestamptz,
  analisado_por text
);
create index if not exists ace_sol_vend on public.ace_solicitacoes(vendedor, criado_em desc);
create index if not exists ace_sol_st on public.ace_solicitacoes(st, criado_em desc);

-- 5) Travas de acesso (RLS)
alter table public.ace_adm enable row level security;
alter table public.ace_itens enable row level security;
alter table public.ace_estoque enable row level security;
alter table public.ace_cargas enable row level security;
alter table public.ace_projecao enable row level security;
alter table public.ace_pedidos enable row level security;
alter table public.ace_solicitacoes enable row level security;
revoke all on public.ace_adm, public.ace_itens, public.ace_estoque, public.ace_cargas,
  public.ace_projecao, public.ace_pedidos, public.ace_solicitacoes from anon, authenticated;
grant select on public.ace_itens, public.ace_estoque, public.ace_cargas, public.ace_pedidos, public.ace_solicitacoes to authenticated;
grant select, insert, update, delete on public.ace_projecao to authenticated;
grant update (st) on public.ace_pedidos to authenticated;

drop policy if exists ace_itens_ler on public.ace_itens;
create policy ace_itens_ler on public.ace_itens for select to authenticated using ((select public.ace_papel()) is not null);
drop policy if exists ace_estoque_ler on public.ace_estoque;
create policy ace_estoque_ler on public.ace_estoque for select to authenticated using ((select public.ace_papel()) is not null);
drop policy if exists ace_cargas_ler on public.ace_cargas;
create policy ace_cargas_ler on public.ace_cargas for select to authenticated using ((select public.ace_e_adm()));
drop policy if exists ace_projecao_adm on public.ace_projecao;
create policy ace_projecao_adm on public.ace_projecao for all to authenticated
  using ((select public.ace_e_adm())) with check ((select public.ace_e_adm()));
drop policy if exists ace_pedidos_ler on public.ace_pedidos;
create policy ace_pedidos_ler on public.ace_pedidos for select to authenticated using ((select public.ace_e_adm()));
drop policy if exists ace_pedidos_st on public.ace_pedidos;
create policy ace_pedidos_st on public.ace_pedidos for update to authenticated
  using ((select public.ace_e_adm())) with check ((select public.ace_e_adm()));
drop policy if exists ace_sol_ler on public.ace_solicitacoes;
create policy ace_sol_ler on public.ace_solicitacoes for select to authenticated
  using ((select public.ace_e_adm()) or (vendedor = (select auth.uid()) and (select public.ace_papel()) is not null));
-- ace_adm não tem regra de leitura: só as funções abaixo a consultam.

-- 6) Funções
-- quem sou eu + data do estoque
create or replace function public.ace_eu() returns json
language sql stable security definer set search_path = '' as $f$
  select json_build_object('papel', public.ace_papel(), 'nome', p.nome, 'loja', p.loja,
    'estoque_em', (select max(em) from public.ace_cargas))
  from public.perfis p where p.id = auth.uid();
$f$;

-- vendedor pede peça zerada na loja dele
create or replace function public.ace_solicitar(p_cod text, p_qtd int, p_cliente text, p_obs text) returns bigint
language plpgsql security definer set search_path = '' as $f$
declare p public.perfis; s int; novo bigint;
begin
  if public.ace_papel() is null then raise exception 'Usuário sem acesso.'; end if;
  select * into p from public.perfis where id = auth.uid();
  select case when p.loja = 'PP' then e.pp else e.rp end into s from public.ace_estoque e where e.cod = p_cod;
  if s is null then raise exception 'Peça não encontrada.'; end if;
  if s > 0 then raise exception 'Esta peça tem estoque na sua loja.'; end if;
  if p_qtd is null or p_qtd < 1 or p_qtd > 99 then raise exception 'Quantidade inválida.'; end if;
  if (select count(*) from public.ace_solicitacoes where vendedor = p.id and st = 'nova') >= 100 then
    raise exception 'Há solicitações demais em análise.'; end if;
  if exists (select 1 from public.ace_solicitacoes where vendedor = p.id and cod = p_cod and st = 'nova'
      and coalesce(cliente,'') = coalesce(nullif(left(btrim(p_cliente),80),''),'')) then
    raise exception 'Você já pediu esta peça e ela está em análise.'; end if;
  insert into public.ace_solicitacoes(cod, nome, loja, qtd, cliente, obs, vendedor, vendedor_nome)
  select i.cod, i.dados->>'n', case when p.loja = 'PP' then 'PP' else 'RP' end, p_qtd,
         nullif(left(btrim(p_cliente),80),''), nullif(left(btrim(p_obs),300),''), p.id, p.nome
  from public.ace_itens i where i.cod = p_cod returning id into novo;
  return novo;
end $f$;

create or replace function public.ace_cancelar_solicitacao(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  update public.ace_solicitacoes set st = 'cancelada' where id = p_id and vendedor = auth.uid() and st = 'nova'
    and public.ace_papel() is not null;
  if not found then raise exception 'Este pedido já foi analisado.'; end if;
end $f$;

-- ADM decide: compra | transferencia | recusada | chegou | nova (volta para análise)
create or replace function public.ace_analisar(p_id bigint, p_acao text, p_resposta text default null) returns void
language plpgsql security definer set search_path = '' as $f$
declare s public.ace_solicitacoes; k text; outra int; ja int;
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM analisa pedidos.'; end if;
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
      if ja + s.qtd > coalesce(outra,0) then
        raise exception 'A outra loja tem % em estoque e já há % para transferir.', coalesce(outra,0), ja; end if;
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

-- ADM emite um pedido a partir da projeção (tudo ou nada)
create or replace function public.ace_emitir(p_tipo text, p_itens jsonb, p_resp text, p_obs text, p_limpar boolean) returns int
language plpgsql security definer set search_path = '' as $f$
declare n int; i record;
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM emite pedidos.'; end if;
  if p_tipo not in ('c0','c1','t01','t10') then raise exception 'Tipo inválido.'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Pedido sem itens.'; end if;
  for i in select x->>'c' as c, (x->>'q')::int as q from jsonb_array_elements(p_itens) x loop
    if i.q is null or i.q < 1 or i.q > 9999 or not exists (select 1 from public.ace_itens where cod = i.c) then
      raise exception 'Item inválido no pedido: %', i.c; end if;
  end loop;
  insert into public.ace_pedidos(tipo, resp, obs, itens)
    values (p_tipo, nullif(left(btrim(p_resp),80),''), nullif(left(btrim(p_obs),500),''), p_itens) returning numero into n;
  if p_limpar then
    for i in select x->>'c' as c, (x->>'q')::int as q from jsonb_array_elements(p_itens) x loop
      update public.ace_projecao set
        c0  = case when p_tipo='c0'  then greatest(c0-i.q,0)  else c0 end,
        c1  = case when p_tipo='c1'  then greatest(c1-i.q,0)  else c1 end,
        t01 = case when p_tipo='t01' then greatest(t01-i.q,0) else t01 end,
        t10 = case when p_tipo='t10' then greatest(t10-i.q,0) else t10 end
      where cod = i.c;
    end loop;
    delete from public.ace_projecao where c0=0 and c1=0 and t01=0 and t10=0;
  end if;
  update public.ace_solicitacoes s set pedido = n, em_projecao = false
  where s.em_projecao and s.cod in (select x->>'c' from jsonb_array_elements(p_itens) x)
    and ((p_tipo='c0' and s.st='compra' and s.loja='RP') or (p_tipo='c1' and s.st='compra' and s.loja='PP')
      or (p_tipo='t10' and s.st='transferencia' and s.loja='RP') or (p_tipo='t01' and s.st='transferencia' and s.loja='PP'));
  return n;
end $f$;

-- pedido recebido: as solicitações ligadas a ele chegaram; pedido cancelado: voltam para análise
create or replace function public.ace_pedido_mudou() returns trigger
language plpgsql security definer set search_path = '' as $f$
begin
  if new.st = 'recebido' and old.st is distinct from 'recebido' then
    update public.ace_solicitacoes set st = 'chegou', analisado_em = now() where pedido = new.numero and st in ('compra','transferencia');
  elsif new.st = 'cancelado' and old.st is distinct from 'cancelado' then
    update public.ace_solicitacoes set st = 'nova', pedido = null where pedido = new.numero and st in ('compra','transferencia');
  end if;
  return new;
end $f$;
drop trigger if exists ace_pedido_mudou on public.ace_pedidos;
create trigger ace_pedido_mudou after update of st on public.ace_pedidos for each row execute function public.ace_pedido_mudou();

-- ADM atualiza o estoque da semana: [{c,rp,pp}] já somados; o que não veio fica zerado
create or replace function public.ace_atualizar_estoque(p_itens jsonb, p_arquivo text) returns int
language plpgsql security definer set search_path = '' as $f$
declare n int;
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM atualiza o estoque.'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Planilha sem itens.'; end if;
  insert into public.ace_estoque(cod, rp, pp)
  select i.cod, coalesce(x.rp,0), coalesce(x.pp,0) from public.ace_itens i
  left join (select e->>'c' as c, sum(greatest((e->>'rp')::int,0))::int as rp, sum(greatest((e->>'pp')::int,0))::int as pp
             from jsonb_array_elements(p_itens) e group by 1) x on x.c = i.cod
  on conflict (cod) do update set rp = excluded.rp, pp = excluded.pp;
  get diagnostics n = row_count;
  insert into public.ace_cargas(por_nome, arquivo, itens)
  select (select nome from public.perfis where id = auth.uid()), left(p_arquivo,200),
    (select jsonb_object_agg(cod, jsonb_build_array(rp,pp)) from public.ace_estoque);
  return n;
end $f$;

create or replace function public.ace_preco(p_cod text, p_valor numeric) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM altera valores.'; end if;
  update public.ace_itens set preco_manual = p_valor where cod = p_cod;
  if not found then raise exception 'Peça não encontrada.'; end if;
end $f$;

-- Acessos: só o ADM geral
create or replace function public.ace_acessos() returns json
language plpgsql stable security definer set search_path = '' as $f$
begin
  if public.ace_papel() is distinct from 'geral' then raise exception 'Apenas o ADM geral.'; end if;
  return (select json_agg(json_build_object('id',p.id,'nome',p.nome,'email',p.email,'loja',p.loja,'ativo',p.ativo,
      'nivel',a.nivel,'so_estoque',coalesce(a.so_estoque,false)) order by a.nivel nulls last, p.loja, p.nome)
    from public.perfis p left join public.ace_adm a on a.user_id = p.id
    where p.ativo is not false or a.user_id is not null);
end $f$;
create or replace function public.ace_definir_adm(p_user uuid, p_adm boolean) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  if public.ace_papel() is distinct from 'geral' then raise exception 'Apenas o ADM geral.'; end if;
  if p_adm then insert into public.ace_adm(user_id) values (p_user) on conflict do nothing;
  else delete from public.ace_adm where user_id = p_user and nivel = 'estoque'; end if;
end $f$;
-- cria um login só para o estoque: fica inativo no Vendas Royal, então não entra lá nem aparece como vendedor
create or replace function public.ace_criar_adm(p_nome text, p_email text, p_senha text, p_loja text) returns void
language plpgsql security definer set search_path = '' as $f$
declare novo uuid;
begin
  if public.ace_papel() is distinct from 'geral' then raise exception 'Apenas o ADM geral.'; end if;
  if nullif(btrim(p_nome),'') is null then raise exception 'Informe o nome.'; end if;
  if length(coalesce(p_senha,'')) < 8 then raise exception 'A senha precisa ter ao menos 8 caracteres.'; end if;
  novo := public.criar_usuario(p_email => p_email, p_senha => p_senha, p_nome => p_nome, p_role => 'vendedor');
  update public.perfis set ativo = false, loja = case when p_loja = 'PP' then 'PP' else 'RP' end where id = novo;
  insert into public.ace_adm(user_id, nivel, so_estoque) values (novo, 'estoque', true);
end $f$;

do $g$ declare f record; begin
  for f in select oid::regprocedure as a from pg_proc where pronamespace='public'::regnamespace and proname like 'ace\_%' loop
    execute format('revoke all on function %s from public, anon', f.a);
    execute format('grant execute on function %s to authenticated', f.a);
  end loop;
end $g$;
commit;
