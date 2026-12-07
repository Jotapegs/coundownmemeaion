# coundownmemeaion

Countdown (meme) pro patch de quarta, 25/11/2026, do AION 2.

- Manutenção: 06:30–09:30 UTC (03:30–06:30 Brasília)
- Alvo do countdown: 10:00 UTC (07:00 Brasília), convertido pro fuso de quem abre a página
- Página estática: só `index.html`, sem build

Página de fã, sem relação com a NCSOFT.

## Arkanis: rotas de speedrun (`/arkanis/`)

Planejador de rotas da DG Arkanis para um grupo de 5. Cada jogador recebe uma sequência de passos (limpar pack, ativar kisk, teleportar, matar boss, esperar) e o mapa desenha o caminho de cada um, com avisos quando um teleporte usa um kisk que ninguém ativa ou quando não há caminho a pé.

- Página estática em `arkanis/`, sem build
- O plano fica salvo no navegador; dá para exportar e importar em JSON e copiar em texto para o Discord
- Estrutura do mapa (corredores, windstreams, packs, kisks, bosses) em `arkanis/map-data.js`
