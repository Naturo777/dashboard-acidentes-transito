---
name: Acidentes nas rodovias federais
description: Painel executivo em branco, preto e vermelho de sinalização, sobre a vista de um para-brisa na chuva.
colors:
  page: "#f2f2f2"
  surface: "#ffffff"
  text: "#111111"
  text-2: "#595959"
  grid: "#e8e8e8"
  axis: "#c4c4c4"
  vermelho: "#d62828"
  vermelho-escuro: "#a51d1d"
typography:
  display:
    fontFamily: "Overpass, Highway Gothic, Arial Narrow, sans-serif"
    fontSize: "32px"
    fontWeight: 300
  kpi:
    fontFamily: "Overpass, Highway Gothic, Arial Narrow, sans-serif"
    fontSize: "30px"
    fontWeight: 800
  body:
    fontFamily: "Overpass, Highway Gothic, Arial Narrow, sans-serif"
    fontSize: "14px"
    fontWeight: 400
rounded:
  sm: "4px"
---

# DESIGN.md · Acidentes nas rodovias federais

## Overview

**Estrela-guia: a placa de estrada.** A tipografia Overpass vem da Highway Gothic, a família das placas rodoviárias, e o vermelho é o de sinalização de perigo. O fundo animado (para-brisa com chuva e semáforos, em `js/fundo.js`) dá o contexto; os painéis brancos por cima são a leitura objetiva.

## Colors

O vermelho (`#d62828`) marca perigo e destaque: feriados, mortes e o valor selecionado. O preto é estrutura (pílulas e títulos). Nenhuma outra cor de destaque.

## Typography

Overpass em toda a interface e nos gráficos (`Chart.defaults.font.family` e a função `fonte()` em `app.js`). Indicadores em peso 800 com números tabulares.

## Components

- **Cartão de indicador**: folha branca com borda vermelha translúcida de 1 px por inteiro. Nunca uma faixa só em uma lateral.

## Do's and Don'ts

- Não faça: faixas coloridas em só um lado do cartão, fonte de sistema, degradês decorativos.
