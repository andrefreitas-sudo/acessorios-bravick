# Sistema visual Bravick

Base visual do Acessórios Bravick, pronta para o Vendas Royal. Está toda em `ui.css` (prefixo `rb-`). O arquivo `app.css` só arruma as telas de Acessórios e não precisa ser levado.

## Ideia
Balcão de peças: fundo cinza claro (a mesa), superfícies brancas (o papel) e fotos sobre branco. Foto, preço e disponibilidade aparecem primeiro. O vermelho Royal Enfield é raro: marca a ação principal da tela, a posição no menu e as novidades. O que está selecionado usa a cor de tinta, não vermelho.

## Como adotar em outro sistema
1. Copie `ui.css` e `vendor/fonts/` (mantenha a licença) e ligue o CSS antes do seu.
2. As classes começam com `rb-`, mas a seção 3 (Base) ajusta `body`, títulos, botões e campos. Em um sistema antigo, traga uma tela por vez.
3. Ícones: `js/icones.js`. Painel, diálogo, confirmação e aviso: `js/ui.js` (usa `js/util.js`).

## Tokens
| Grupo | Nomes | Uso |
|---|---|---|
| Neutros | `--rb-papel` `--rb-mesa` `--rb-mesa-2` `--rb-tinta` `--rb-tinta-2` `--rb-linha` `--rb-linha-campo` | superfície, fundo, pressionado, texto, apoio, divisória, contorno de campo |
| Marca | `--rb-marca` (#c4161c) `--rb-marca-forte` | uma ação principal por tela |
| Significado | `--rb-ok` `--rb-alerta` `--rb-info` `--rb-erro` e `-suave` | tem estoque, atenção, em andamento, erro. Sempre com texto ou ícone junto |
| Letra | Mona Sans variável; `--rb-t1` (13) a `--rb-t6` (28) | `--rb-largo` em títulos, `--rb-estreito` em códigos e tabelas |
| Espaço | `--rb-e1` a `--rb-e7` | 4, 8, 12, 16, 24, 32, 48 |
| Cantos | `--rb-r1` a `--rb-r4` | selo 4, controle 8, superfície 12, janela 18 |
| Sombra | `--rb-s1` `--rb-s2` | só no que flutua. Cartão não tem sombra |

## Componentes
| Componente | Classe | Observação |
|---|---|---|
| Botão | `rb-bt` + `pri`, `escuro`, `leve`, `perigo`, `peq`, `icone`, `cheio` | `pri` uma vez por tela. `aria-busy="true"` mostra o giro |
| Campo | `rb-campo` com `rb-entrada` dentro | dica em `<small>`, erro em `rb-erro-campo` |
| Busca, quantidade, chave, marcação | `rb-busca` `rb-qtd` `rb-chave` `rb-marca` | chave grava na hora; marcação faz parte de um formulário |
| Fichas e abas | `rb-ficha` (filtro) `rb-abas` (partes da mesma tela) | `aria-pressed` e `aria-current` definem o visual |
| Superfície e lista | `rb-cartao` `rb-lista` | |
| Tabela | `rb-tabela`, células numéricas `n` | |
| Tabela de digitação | `rep` em `app.css`, com `andarNaColuna()` de `js/ui.js` | uma linha por item, Enter e setas descem a coluna, grava sozinha e mostra o estado no topo. Vira cartões abaixo de 980 px |
| Selo, contador, recado | `rb-selo` `rb-conta` `rb-nota` + `ok`, `alerta`, `info`, `erro` | |
| Painel e diálogo | `rb-painel` `rb-dialogo` | `<dialog>`: Esc fecha e o foco volta. Painel sobe no celular e entra pela direita no computador |
| Aviso, vazio, carregando | `rb-aviso` `rb-vazio` `rb-osso` | vazio sempre diz o próximo passo. O aviso encaixa acima do menu (`--rb-aviso-base`) ou acima dos botões da janela, some em até 6 s e ao trocar de tela |
| Casca | `rb-casca` `rb-lateral` `rb-topo` `rb-baixo` `rb-tela` | menu lateral a partir de 1024 px, barra embaixo antes disso |

## Texto
Frases curtas, sem caixa alta e sem travessão. O botão diz o que acontece ("Emitir pedido") e o aviso confirma com a mesma palavra. Erro diz o que fazer. Nomes do catálogo passam por `nomeBonito()` (`js/nomes.js`); siglas ou linhas novas entram nas listas desse arquivo.

## Acessibilidade
Toque de 44 px no celular, foco sempre visível, contraste mínimo 4,5:1 no texto, animação desligada para quem pede menos movimento.
