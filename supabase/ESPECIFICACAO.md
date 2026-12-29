# Acessórios Bravick v2: especificação

## Contexto
Sistema interno de uma concessionária Royal Enfield (lojas São José do Rio Preto = RP e Presidente Prudente = PP). Versão atual em /home/claude/site (app.js denso, funciona e está no ar). O dono disse que ela é "básica, simples e aparenta ser amadora" e pediu visual "mais limpo, instintivo e profissional". Este visual será depois a BASE da reforma do sistema de vendas (Vendas Royal), então precisa ser um sistema de design reutilizável, não estilos soltos.
Hospedagem: GitHub Pages estático (sem build) + Supabase (login, Postgres com RLS, Storage). Tudo em português do Brasil. Sem travessões no texto da interface.

## Perfis (ace_eu().papel)
- vendedor (vendedores e supervisores): catálogo, orçamentos, pedir peça zerada na própria loja, meus pedidos. NUNCA vê compras, transferências, projeção, e-mails.
- estoque (ADM Estoque): tudo do ADM menos Acessos.
- geral (André): tudo.

## Novidades
1. **Orçamento**: vendedor (e ADM) adiciona peças do catálogo, ajusta quantidades, informa cliente e telefone, vê total, gera PDF profissional com fotos e envia por WhatsApp.
   - Celular com navigator.canShare({files}): compartilha o PDF direto (a pessoa escolhe o WhatsApp).
   - Sempre disponível: "Enviar link": sobe o PDF no bucket privado `orcamentos`, cria URL assinada de 15 dias e abre https://wa.me/55<telefone>?text=... com mensagem curta e o link. Também "Baixar PDF".
   - Peça sem preço entra como "A consultar" e fica fora do total, com aviso. Peça sem estoque pode entrar; vendedor vê aviso interno, que NÃO sai no PDF. O PDF nunca mostra quantidade em estoque nem nome da tabela da fábrica. Rodapé do PDF: "Valores válidos até dd/mm/aaaa. Sujeito à disponibilidade de estoque."
   - Histórico "Orçamentos": reabrir, editar, duplicar, marcar como Fechado / Perdido. ADM vê os de todos.
2. **Sugestões** de compra e transferência no ADM, com motivo em linguagem simples e botão "Incluir" (soma na projeção).
3. **E-mails**: aba "Avisos por e-mail" (só ADM geral e estoque): cadastro de destinatários (nome, e-mail, loja: ambas/RP/PP) com chaves Compras, Transferências, Pedidos de vendedores, Ativo; botão de teste por pessoa; histórico. Ao emitir compra/transferência o e-mail com o PDF segue sozinho aos marcados; a tela mostra para quantos foi, e em Pedidos há "E-mail enviado/não enviado" e "Reenviar". Sem destinatário marcado: emitir funciona e avisa que ninguém está marcado, com atalho para a aba.

## Contrato do banco (v1 já existe; ler site/supabase/acessorios.sql)
Continuam iguais: ace_itens, ace_estoque, ace_cargas, ace_pedidos, ace_solicitacoes e as funções ace_eu, ace_solicitar, ace_cancelar_solicitacao, ace_analisar e ace_emitir (mesma assinatura, regras novas abaixo), ace_atualizar_estoque, ace_preco, ace_acessos, ace_definir_adm, ace_criar_adm.
ace_projecao: SELECT direto (ADM). **Escrita direta não existe mais**: usar `ace_salvar_projecao`.
Novos (arquivo supabase/acessorios_v2.sql, reexecutável; se a v1 for executada de novo, executar a v2 em seguida):
- `ace_orcamentos`(id bigint identity, criado_em, atualizado_em, vendedor uuid, vendedor_nome, loja, cliente, telefone (só dígitos, 10 ou 11, ou null), itens jsonb `[{c,n,q,v}]` (v null = a consultar), total numeric, validade date, obs, moto text ou null (até 40), st 'aberto'|'fechado'|'perdido'). SELECT: próprio dono ou ADM. Escrita só por função.
- `ace_salvar_orcamento(p_id bigint, p_cliente text, p_telefone text, p_itens jsonb, p_validade date, p_obs text, p_moto text default null)` → json da linha. p_moto só aceita os nomes de MOD em js/dados.js (null ou vazio = sem moto; editar sem enviar p_moto apaga a moto). Cliente obrigatório; até 100 peças, quantidade de 1 a 999; validade de hoje a +90 dias; 200 orçamentos por dia por pessoa. p_id null cria. p_itens `[{c,q}]`: nome e preço vêm do banco (nunca do cliente). Só o dono edita, e só enquanto 'aberto'. Validade nula = hoje+7.
- `ace_orcamento_situacao(p_id bigint, p_st text)` → void (dono ou ADM).
- Bucket privado `orcamentos` (PDF, máx. 5 MB); caminho `<uid>/<id>-<aleatório de 8 a 80 letras, números, _ ou ->.pdf`, com orçamento já salvo, sem upsert; dono envia e lê a própria pasta; ADM lê.
- `ace_destinatarios`(id bigint identity, nome, email, loja 'RP'|'PP'|null=ambas, compra bool, transferencia bool, solicitacao bool, ativo bool). SELECT/INSERT/UPDATE/DELETE direto, só ADM. E-mail único sem diferenciar maiúsculas.
- `ace_emails`(id, em, motivo 'compra'|'transferencia'|'solicitacao'|'teste', referencia text, para text, request_id bigint, st 'enviando'|'enviado'|'erro', detalhe text, pedido int, por uuid). SELECT só ADM. `para` = '(ninguém)' quando um aviso não saiu por limite ou falha.
- `ace_salvar_projecao(p_cod text, p_campos jsonb, p_antes jsonb)` → json {cod,c0,c1,t01,t10,ok}. ADM. Ex.: p_campos {"c0":5}, p_antes {"c0":2} (valor que a tela tinha lido, 0 se não havia linha). Só muda as chaves de p_campos, e só se todas ainda valem p_antes; senão ok=false, nada muda e vem a linha atual para a tela mostrar. Inteiros de 0 a 9999.
- `ace_emitir`: recusa o que passar da projeção daquele tipo (com ou sem p_limpar) e, em transferência, o que passar do estoque da origem menos o que já está saindo. O mesmo ADM repetir tipo e itens iguais em até 2 minutos recebe o número já emitido (pedido cancelado não conta). As solicitações são ligadas da mais antiga para a mais nova enquanto a quantidade cobrir; as outras continuam em_projecao. O nome gravado em cada item vem do banco.
- `ace_analisar(transferencia)`: disponível = estoque da origem − projeção − saindo em pedidos emitidos.
- `ace_movimento()` → json [{cod,c0,c1,t01,t10}], ADM: unidades em pedidos abertos e em pedidos recebidos depois da última atualização de estoque. "Saindo" acima é t01 (origem RP) ou t10 (origem PP) daqui. Mercadoria recebida e ainda fora da planilha não conta como disponível para transferir.
- `ace_pedidos.recebido_em` (gravado pelo banco ao marcar recebido; null nos recebidos antes da v2, que são ignorados nas contas). Situações (UPDATE direto de `st`): aberto → recebido ou cancelado; recebido → aberto (limpa a data e devolve as solicitações que o recebimento marcou); recebido → cancelado é recusado; cancelado é definitivo.
- `ace_enviar_pedido(p_numero int, p_pdf text)` → int (destinatários). p_pdf base64 ou null. Loja: compra avisa a loja do pedido; transferência avisa origem e destino; loja null recebe tudo. Grava `ace_pedidos.email_em` e `ace_pedidos.email_qtd` (colunas novas). ADM. Devolve 0 só quando ninguém está marcado; sem chave, sem remetente, limite ou falha geral: exceção com mensagem clara, e o pedido continua emitido (a exceção desfaz o registro em ace_emails). PDF até 3 MB. Reenvio: 1 por minuto e 6 por dia por pedido; 30 pedidos por hora por pessoa.
- ace_solicitar passa a avisar os marcados em "solicitacao" (falha de e-mail nunca impede o pedido). Mesmo vendedor e mesma peça: um aviso por hora. Até 30 avisos por hora por vendedor.
- Limite diário de mensagens deste sistema (a conta do Brevo é dividida com o Vendas Royal): 150 no total, das quais até 80 de solicitações. Dia no horário de São Paulo. O aviso que não couber inteiro não sai.
- `ace_teste_aviso(p_id bigint)` → text. ADM. 1 por minuto por destinatário, 10 por hora por pessoa.
- `ace_conferir_emails()` → void: atualiza ace_emails.st a partir de net._http_response e corrige email_qtd/email_em do pedido se o envio falhou. ADM. Chamar alguns segundos depois de enviar.
- `ace_sugestoes()` → json `[{cod, acao:'transferencia'|'compra', tipo:'c0'|'c1'|'t01'|'t10', qtd, motivo}]`. ADM. c0=comprar RP, c1=comprar PP, t01=RP→PP, t10=PP→RP. Saldo efetivo por loja = estoque + a caminho (projeção, pedidos abertos e recebidos ainda fora da planilha) − a sair. Transferir: destino ≤0 e origem ≥2, também fisicamente; a origem fica com ao menos 1. Comprar: as duas ≤0 e houve procura (solicitações ou orçamentos nos últimos 90 dias) ainda não atendida (solicitações sem pedido emitido e orçamentos em aberto; vale o maior dos dois, nunca a soma). Motivo cita os números reais; nunca inventar histórico de vendas.
E-mail: Brevo via pg_net, chave no Vault `brevo_api_key`, remetente em public.config id=1 dados->>'iscRemetente' (ver ref/vendas-royal/supabase/isc.sql, isc_teste_email). Escapar todo texto no HTML.

## Regras gerais
- Não tocar em ref/vendas-royal nem em /home/claude/site. Não publicar, não dar push, não usar navegador do usuário nem ferramentas de artefato. Nenhum e-mail real.
- CSP só com 'self' + Supabase + Google Fonts (ou fonte local em vendor/fonts). Nada de CDN.
- Modo `?dentro=1` (iframe dentro do Vendas Royal): sem cabeçalho próprio, tema claro, postMessage({aceNovas:n}) ao pai, sem tela de login própria (mostra "Sua sessão terminou…").
- localStorage com prefixo `ace-` (origem dividida com outros sistemas). signOut sempre {scope:'local'}.
- Service worker só apaga caches com prefixo `acessorios-`.

## Mão de obra e valor único (29/12)
- `ace_itens.mao_obra` por unidade, cadastrada só pelo ADM geral e ADM Estoque. O banco calcula `valor` (peça + mão de obra) e `instalado` (bool).
- Vendedor só consegue ler `cod, ordem, dados, valor, instalado` (nunca `select *`). As partes vêm de `ace_valores()` → `[{cod,preco,preco_manual,mao_obra}]`, só ADM.
- `ace_mao_obra(p_cod, p_valor)`: nulo ou zero limpa. `ace_preco` continua valendo para a peça.
- Itens do orçamento têm `i` = instalação incluída em `v`.
