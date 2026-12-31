-- acessorios_v6.sql — Desconto (máx. 5%) e parcelamento sem juros no orçamento
begin;

alter table public.ace_orcamentos add column if not exists desconto numeric(5,2) not null default 0 check (desconto >= 0 and desconto <= 5);
alter table public.ace_orcamentos add column if not exists parcelas int not null default 1 check (parcelas >= 1 and parcelas <= 24);

-- remove a assinatura antiga (7 args) para não haver ambiguidade com a nova
drop function if exists public.ace_salvar_orcamento(bigint, text, text, jsonb, date, text, text);

create or replace function public.ace_salvar_orcamento(
  p_id bigint, p_cliente text, p_telefone text, p_itens jsonb, p_validade date, p_obs text,
  p_moto text default null, p_desconto numeric default 0, p_parcelas int default 1)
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
  v_desc numeric := round(coalesce(p_desconto,0), 2); v_parc int := coalesce(p_parcelas,1); v_liq numeric := 0;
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
  if v_desc < 0 or v_desc > 5 then raise exception 'O desconto pode ser de 0 a 5%%.'; end if;
  v_val := coalesce(p_validade, v_hoje + 7);
  if v_val < v_hoje then raise exception 'A validade precisa ser de hoje em diante.'; end if;
  if v_val > v_hoje + 90 then raise exception 'A validade pode ser de até 90 dias.'; end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Inclua ao menos uma peça no orçamento.'; end if;
  if jsonb_array_length(p_itens) = 0 then raise exception 'Inclua ao menos uma peça no orçamento.'; end if;
  if jsonb_array_length(p_itens) > 100 then raise exception 'Um orçamento pode ter até 100 peças diferentes.'; end if;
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

  -- parcelamento sem juros: parcela mínima de R$ 100,00 sobre o total com desconto
  v_liq := round(v_total * (1 - v_desc / 100), 2);
  if v_parc < 1 then v_parc := 1; end if;
  if v_parc > 24 then raise exception 'O parcelamento pode ser de até 24 vezes.'; end if;
  if v_liq < 100 then
    v_parc := 1;
  elsif v_parc > floor(v_liq / 100) then
    raise exception 'Parcela mínima de R$ 100,00. Reduza o número de parcelas.';
  end if;

  if p_id is null then
    select * into o from public.ace_orcamentos q where q.vendedor = p.id and q.st = 'aberto' and q.criado_em > now() - interval '2 minutes'
      and q.itens = v_itens and q.validade = v_val and q.desconto = v_desc and q.parcelas = v_parc
      and (q.cliente, coalesce(q.telefone,''), coalesce(q.obs,''), coalesce(q.moto,''))
        = (v_cli, coalesce(v_tel,''), coalesce(v_obs,''), coalesce(v_moto,'')) order by q.id desc limit 1;
    if o.id is not null then return row_to_json(o); end if;
    insert into public.ace_orcamentos(vendedor, vendedor_nome, loja, cliente, telefone, itens, total, validade, obs, moto, desconto, parcelas)
    values (p.id, p.nome, case when p.loja = 'PP' then 'PP' else 'RP' end, v_cli, v_tel, v_itens, v_total, v_val, v_obs, v_moto, v_desc, v_parc)
    returning * into o;
  else
    update public.ace_orcamentos set cliente = v_cli, telefone = v_tel, itens = v_itens, total = v_total,
      validade = v_val, obs = v_obs, moto = v_moto, desconto = v_desc, parcelas = v_parc, atualizado_em = now() where id = p_id returning * into o;
  end if;
  return row_to_json(o);
end $f$;

revoke all on function public.ace_salvar_orcamento(bigint, text, text, jsonb, date, text, text, numeric, int) from public, anon;
grant execute on function public.ace_salvar_orcamento(bigint, text, text, jsonb, date, text, text, numeric, int) to authenticated;

commit;
