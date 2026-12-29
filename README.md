# Acessórios Bravick
Consulta de acessórios Royal Enfield, orçamentos para o cliente e reposição entre as lojas.

- **Vendedor / supervisor** (login do Vendas Royal): escolhe a moto, vê estoque das duas lojas e valores, faz orçamentos em PDF e pede peças zeradas na própria loja.
- **ADM Estoque**: também analisa solicitações, lança a reposição, emite compras e transferências, atualiza o estoque e cuida dos avisos por e-mail.
- **ADM geral**: também define quem é ADM Estoque.
- **Ver como vendedor** (menu da conta): o ADM geral escolhe uma pessoa e o ADM Estoque escolhe uma loja. A tela mostra o que o vendedor vê, com uma faixa azul fixa. É só consulta: a trava fica no `portao` de `js/banco.js`, por onde passa todo pedido ao servidor.

- **Valores e mão de obra** (ADM geral e ADM Estoque): a mão de obra é por unidade e o banco soma no valor da peça. Vendedor, cliente, PDF e WhatsApp recebem só o total, com “Peça instalada” ou “Instalação incluída”. As duas partes vêm de `ace_valores()`, que o banco nega aos vendedores; por isso nunca use `select('*')` em `ace_itens`.

No catálogo, a lista começa pelo que há na loja da pessoa, depois o que só há na outra loja, e termina com o que está zerado nas duas.

## Arquivos
- `ui.css`: sistema visual reutilizável (veja `DESIGN.md`). `app.css`: telas deste sistema.
- `js/main.js`: entrada, menu e troca de telas. Cada área tem o seu arquivo em `js/`. Não há etapa de montagem: o navegador lê os arquivos como estão.
- `js/banco.js`: tudo que fala com o Supabase. `js/dados.js`: motos, categorias e fotos. `js/busca.js`: nomes da loja aceitos na busca ("guidão" encontra "guiador").
- `vendor/`: bibliotecas e fonte (Mona Sans, licença aberta OFL). Nada vem de fora.
- `supabase/acessorios.sql` e depois `supabase/acessorios_v2.sql`: banco, no mesmo projeto do Vendas Royal, em tabelas `ace_*`. A permissão é garantida no banco (RLS), não só na tela.

## Publicar
Rode `acessorios_v2.sql` e depois `nomes_brasil.sql` antes de publicar a tela. Envie para `main` e aumente `V` em `sw.js`. Arquivo novo em `js/` também entra na lista de `sw.js`.

Endereço com `?dentro=1` é a versão usada dentro do Vendas Royal.
