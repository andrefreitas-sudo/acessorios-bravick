-- =====================================================================
-- ACESSÓRIOS BRAVICK v3: cadastro de vendedor (só acessórios), fechamento
-- de venda com campos obrigatórios + e-mail (flag "Venda fechada") e
-- solicitação automática de peça em falta.
-- Rode DEPOIS de acessorios.sql e acessorios_v2.sql. Só objetos "ace_".
-- Reexecutável com segurança. Lê public.config e public.perfis do Vendas Royal.
-- =====================================================================
begin;

-- 1) Lista de modelos: CÓPIA do cadastro do Vendas Royal, guardada aqui.
--    Copiada uma única vez na migração; depois o sistema não consulta mais o Vendas Royal.
create table if not exists public.ace_modelo(
  nome text primary key check (length(nome) between 1 and 80),
  ordem int not null default 0
);
alter table public.ace_modelo enable row level security;   -- só a função ace_modelos() (security definer) lê
-- cópia única da lista atual do Vendas Royal (não sobrescreve o que já houver aqui)
insert into public.ace_modelo(nome, ordem)
select t.nome, t.ord from (
  select btrim(value) as nome, (row_number() over ())::int as ord
  from jsonb_array_elements_text(coalesce((select dados->'motos' from public.config where id = 1), '[]'::jsonb))
) t where btrim(t.nome) <> ''
on conflict (nome) do nothing;

create or replace function public.ace_modelos() returns jsonb
language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(nome order by ordem, nome), '[]'::jsonb) from public.ace_modelo;
$f$;

-- 2) Vendedor com acesso só ao sistema de acessórios (inativo no Vendas Royal)
alter table public.ace_adm drop constraint if exists ace_adm_nivel_check;
alter table public.ace_adm add constraint ace_adm_nivel_check check (nivel in ('geral','estoque','vendedor'));

create or replace function public.ace_criar_vendedor(p_nome text, p_email text, p_senha text, p_loja text) returns void
language plpgsql security definer set search_path = '' as $f$
declare novo uuid;
begin
  if public.ace_papel() is distinct from 'geral' then raise exception 'Apenas o ADM geral.'; end if;
  if nullif(btrim(p_nome),'') is null then raise exception 'Informe o nome.'; end if;
  if length(coalesce(p_senha,'')) < 8 then raise exception 'A senha precisa ter ao menos 8 caracteres.'; end if;
  novo := public.criar_usuario(p_email => p_email, p_senha => p_senha, p_nome => p_nome, p_role => 'vendedor');
  update public.perfis set ativo = false, loja = case when p_loja = 'PP' then 'PP' else 'RP' end where id = novo;
  insert into public.ace_adm(user_id, nivel, so_estoque) values (novo, 'vendedor', true);
end $f$;

-- remover um login "só acessórios" (estoque ou vendedor) volta a valer para os dois níveis
create or replace function public.ace_definir_adm(p_user uuid, p_adm boolean) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  if public.ace_papel() is distinct from 'geral' then raise exception 'Apenas o ADM geral.'; end if;
  if p_adm then insert into public.ace_adm(user_id) values (p_user) on conflict do nothing;
  else delete from public.ace_adm where user_id = p_user and nivel in ('estoque','vendedor'); end if;
end $f$;

-- 3) Flag "Venda fechada" nos destinatários e novo motivo de e-mail
alter table public.ace_destinatarios add column if not exists fechamento boolean not null default false;
alter table public.ace_emails drop constraint if exists ace_emails_motivo_check;
alter table public.ace_emails add constraint ace_emails_motivo_check
  check (motivo in ('compra','transferencia','solicitacao','teste','fechamento'));

create or replace function public.ace_email_quantos(p_motivo text, p_lojas text[]) returns int
language sql stable set search_path = '' as $f$
  select count(*)::int from public.ace_destinatarios x where x.ativo and (x.loja is null or x.loja = any(p_lojas))
    and case p_motivo when 'compra' then x.compra when 'transferencia' then x.transferencia
      when 'solicitacao' then x.solicitacao when 'fechamento' then x.fechamento else false end;
$f$;

-- recriada: agora aceita 'fechamento' e uma lista extra de destinatários (p_extra [{email,nome}]),
-- usada para colocar o vendedor em cópia. Assinatura nova, então removemos a antiga primeiro.
drop function if exists public.ace_email_disparar(text, text, int, uuid, text[], bigint, text, text, text, text);
create or replace function public.ace_email_disparar(p_motivo text, p_ref text, p_pedido int, p_por uuid, p_lojas text[], p_dest bigint,
  p_assunto text, p_html text, p_pdf text, p_arquivo text, p_extra jsonb default '[]'::jsonb) returns int
language plpgsql set search_path = '' as $f$
declare d record; v_falta text; v_cota text; v_key text; v_rem text; v_body jsonb; v_req bigint; n int := 0;
begin
  v_falta := public.ace_email_falta();
  if v_falta is null then
    v_cota := public.ace_email_cota(p_motivo, case when p_dest is not null then 1
      else public.ace_email_quantos(p_motivo, p_lojas) + coalesce(jsonb_array_length(p_extra),0) end);
    if v_cota is not null then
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
          and case p_motivo when 'compra' then x.compra when 'transferencia' then x.transferencia
            when 'solicitacao' then x.solicitacao when 'fechamento' then x.fechamento else false end end
    union
    select nullif(btrim(e->>'nome'),''), e->>'email' from jsonb_array_elements(coalesce(p_extra,'[]'::jsonb)) e
      where e->>'email' is not null
    order by 2
  loop
    if v_falta is not null then
      insert into public.ace_emails(motivo, referencia, para, st, detalhe, pedido, por)
        values (p_motivo, p_ref, d.email, 'erro', v_falta, p_pedido, p_por);
      continue;
    end if;
    begin
      select net.http_post(
        url := 'https://api.brevo.com/v3/smtp/email',
        body := v_body || jsonb_build_object('to', jsonb_build_array(jsonb_build_object('email', d.email, 'name', left(coalesce(d.nome,d.email),70)))),
        headers := jsonb_build_object('api-key', v_key, 'Content-Type','application/json', 'accept','application/json'),
        timeout_milliseconds := 30000) into v_req;
      insert into public.ace_emails(motivo, referencia, para, request_id, pedido, por)
        values (p_motivo, p_ref, d.email, v_req, p_pedido, p_por);
      n := n + 1;
    exception when others then
      insert into public.ace_emails(motivo, referencia, para, st, detalhe, pedido, por)
        values (p_motivo, p_ref, d.email, 'erro', 'Não foi possível iniciar o envio (código ' || sqlstate || ').', p_pedido, p_por);
    end;
  end loop;
  return n;
end $f$;

-- 4) Campos do fechamento no orçamento
alter table public.ace_orcamentos add column if not exists modelo text check (modelo is null or length(modelo) <= 80);
alter table public.ace_orcamentos add column if not exists chassi text check (chassi is null or length(chassi) <= 40);
alter table public.ace_orcamentos add column if not exists prev_entrega date;

-- 5) Fechar venda: valida os campos, cria solicitação da peça em falta e dispara o e-mail
create or replace function public.ace_fechar_venda(p_id bigint, p_cliente text, p_modelo text, p_chassi text, p_prev date) returns json
language plpgsql security definer set search_path = '' as $f$
declare
  o public.ace_orcamentos; r record;
  v_cli text := btrim(regexp_replace(coalesce(p_cliente,''), '\s+', ' ', 'g'));
  v_mod text := btrim(coalesce(p_modelo,''));
  v_cha text := btrim(coalesce(p_chassi,''));
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_falta jsonb := '[]'::jsonb; v_criadas int := 0; v_qtd int;
  v_assunto text; v_intro text; v_nota text; v_info jsonb; v_html text;
  v_vemail text; v_vnome text; v_extra jsonb;
begin
  if public.ace_papel() is null then raise exception 'Usuário sem acesso.'; end if;
  select * into o from public.ace_orcamentos where id = p_id for update;
  if o.id is null then raise exception 'Orçamento não encontrado.'; end if;
  if not (o.vendedor = auth.uid() or public.ace_e_adm()) then raise exception 'Você não pode fechar este orçamento.'; end if;
  if v_cli = '' then raise exception 'Informe o nome do cliente.'; end if;
  if length(v_cli) > 80 then raise exception 'O nome do cliente pode ter até 80 letras.'; end if;
  if v_mod = '' then raise exception 'Escolha o modelo.'; end if;
  if not exists (select 1 from jsonb_array_elements_text(public.ace_modelos()) m where m = v_mod) then
    raise exception 'Modelo não reconhecido. Escolha um da lista.'; end if;
  if v_cha = '' then raise exception 'Informe o chassi.'; end if;
  if length(v_cha) > 40 then raise exception 'O chassi pode ter até 40 caracteres.'; end if;
  if p_prev is null then raise exception 'Informe a previsão de entrega.'; end if;
  if p_prev < v_hoje then raise exception 'A previsão de entrega precisa ser de hoje em diante.'; end if;

  update public.ace_orcamentos set st = 'fechado', cliente = v_cli, modelo = v_mod, chassi = v_cha,
    prev_entrega = p_prev, atualizado_em = now() where id = p_id returning * into o;

  -- peças do orçamento zeradas na loja: abre solicitação ao ADM (sem duplicar) e marca como falta
  for r in
    select it.c as cod, coalesce(i.dados->>'n', it.c) as nome, greatest(least(coalesce(it.q,1),99),1) as q
    from jsonb_to_recordset(o.itens) as it(c text, q int)
    join public.ace_itens i on i.cod = it.c
    join public.ace_estoque e on e.cod = it.c
    where (case when o.loja = 'PP' then e.pp else e.rp end) = 0
  loop
    if not exists (select 1 from public.ace_solicitacoes s where s.vendedor = o.vendedor and s.cod = r.cod
        and s.st = 'nova' and coalesce(s.cliente,'') = v_cli) then
      insert into public.ace_solicitacoes(cod, nome, loja, qtd, cliente, obs, vendedor, vendedor_nome)
      values (r.cod, r.nome, o.loja, r.q, v_cli,
        'Venda fechada nº ' || to_char(o.id,'FM0000') || ' (' || v_mod || ')', o.vendedor, o.vendedor_nome);
      v_criadas := v_criadas + 1;
    end if;
    v_falta := v_falta || jsonb_build_array(jsonb_build_object('c', r.cod, 'n', r.nome, 'q', r.q));
  end loop;

  -- vendedor em cópia
  select email, nome into v_vemail, v_vnome from public.perfis where id = o.vendedor;
  v_extra := case when v_vemail is not null
    then jsonb_build_array(jsonb_build_object('email', v_vemail, 'nome', coalesce(v_vnome,'Vendedor'))) else '[]'::jsonb end;

  v_info := jsonb_build_array(
    jsonb_build_array('Cliente', v_cli),
    jsonb_build_array('Modelo', v_mod),
    jsonb_build_array('Chassi', v_cha),
    jsonb_build_array('Entrega prevista', to_char(p_prev,'DD/MM/YYYY')),
    jsonb_build_array('Loja', public.ace_loja_nome(o.loja)),
    jsonb_build_array('Vendedor', o.vendedor_nome),
    jsonb_build_array('Orçamento', 'nº ' || to_char(o.id,'FM0000')));

  if jsonb_array_length(v_falta) > 0 then
    v_assunto := 'URGENTE: venda fechada com peça em falta — ' || v_mod || ', ' || v_cli;
    v_intro := 'Venda fechada. ATENÇÃO: há peça de acessório em falta na loja; é preciso comprar ou transferir com urgência. A solicitação já foi aberta no sistema.';
    v_nota := 'Peças em falta: ' || (select string_agg((x->>'n') || ' (' || (x->>'q') || ')', ', ') from jsonb_array_elements(v_falta) x);
  else
    v_assunto := 'Venda fechada — ' || v_mod || ', ' || v_cli;
    v_intro := 'Venda fechada. As peças de acessórios do orçamento têm estoque na loja.';
    v_nota := null;
  end if;

  v_html := public.ace_email_html(v_assunto, null, v_intro, v_info, v_falta, v_nota, 'Abrir o sistema');
  perform public.ace_email_disparar('fechamento', 'Venda nº ' || to_char(o.id,'FM0000'), null, auth.uid(),
    array[o.loja], null, v_assunto, v_html, null, null, v_extra);

  return json_build_object('ok', true, 'falta', jsonb_array_length(v_falta), 'solicitacoes', v_criadas);
end $f$;

-- 6) ADM edita um pedido já emitido (só enquanto em aberto). Não mexe na projeção.
create or replace function public.ace_editar_pedido(p_numero int, p_itens jsonb, p_resp text, p_obs text) returns void
language plpgsql security definer set search_path = '' as $f$
declare r record; v_itens jsonb := '[]'::jsonb; o public.ace_pedidos;
begin
  if not public.ace_e_adm() then raise exception 'Apenas o ADM edita pedidos.'; end if;
  select * into o from public.ace_pedidos where numero = p_numero for update;
  if o.numero is null then raise exception 'Pedido não encontrado.'; end if;
  if o.st <> 'aberto' then raise exception 'Só dá para editar um pedido em aberto. Reabra o pedido antes.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'O pedido precisa de ao menos um item.'; end if;
  if jsonb_array_length(p_itens) > 500 then raise exception 'Itens demais no pedido.'; end if;
  for r in select x->>'c' as c, x->>'q' as q from jsonb_array_elements(p_itens) x loop
    if r.c is null or not exists (select 1 from public.ace_itens where cod = r.c) then
      raise exception 'Peça não encontrada: %.', coalesce(left(r.c,40),'sem código'); end if;
    if r.q is null or r.q !~ '^\d{1,4}$' or r.q::int < 1 then
      raise exception 'Quantidade inválida na peça %. Use de 1 a 9999.', r.c; end if;
  end loop;
  for r in
    select t.c, coalesce(i.dados->>'n', t.c) as nome, t.q from (
      select x->>'c' as c, sum((x->>'q')::int)::int as q, min(ord) as ord
      from jsonb_array_elements(p_itens) with ordinality as e(x, ord) group by 1) t
    join public.ace_itens i on i.cod = t.c order by t.ord
  loop
    if r.q > 9999 then raise exception 'Quantidade inválida na peça %. Use de 1 a 9999.', r.c; end if;
    v_itens := v_itens || jsonb_build_array(jsonb_build_object('c', r.c, 'n', r.nome, 'q', r.q));
  end loop;
  -- o pedido mudou: o e-mail anterior fica desatualizado, então volta a "não enviado"
  update public.ace_pedidos set itens = v_itens,
    resp = nullif(left(btrim(coalesce(p_resp,'')), 80), ''),
    obs  = nullif(left(btrim(coalesce(p_obs,'')), 500), ''),
    email_em = null, email_qtd = null
  where numero = p_numero;
end $f$;

-- 7) Permissões das funções novas (mesmo padrão do acessorios.sql)
do $g$ declare f record; begin
  for f in select oid::regprocedure as a from pg_proc where pronamespace = 'public'::regnamespace and proname like 'ace\_%' loop
    execute format('revoke all on function %s from public, anon', f.a);
    execute format('grant execute on function %s to authenticated', f.a);
  end loop;
end $g$;
commit;
