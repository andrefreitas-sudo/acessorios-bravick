# Acessórios Bravick
Consulta de acessórios Royal Enfield para vendedores e painel de compras e transferências para o ADM.

- **Vendedor / supervisor** (login do Vendas Royal): vê estoque das duas lojas e valores, e pede peças zeradas na própria loja.
- **ADM Estoque**: também atualiza o estoque, analisa solicitações e emite compras e transferências.
- **ADM geral**: também define quem é ADM Estoque.

Banco: mesmo projeto Supabase do Vendas Royal, em tabelas `ace_*` separadas (`supabase/acessorios.sql`). A permissão é garantida no banco (RLS), não só na tela.

Para publicar mudança: enviar para `main` e aumentar `V` em `sw.js`.
