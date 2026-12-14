# Acidentes nas rodovias federais ao longo do ano e nos feriados (2017–2025)

Dashboard interativo sobre os acidentes nas rodovias federais brasileiras ao longo do ano, com os feriados nacionais em destaque. Os dados são os abertos da **Polícia Rodoviária Federal (PRF)**: 632.713 acidentes e 50.825 mortes de 2017 a 2025.

**[Abrir o dashboard](https://naturo777.github.io/dashboard-acidentes-transito/)**

## Perguntas que o dashboard responde

- Os feriados são mesmo mais perigosos nas estradas? Quais são os piores?
- Como os acidentes e as mortes variam ao longo do ano, por mês e por dia da semana?
- Quais estados e tipos de acidente concentram mais mortes?

## Principais achados (2017–2025, todo o Brasil)

- **Nos feriadões morrem 20% mais pessoas por dia** do que em dias comuns: 18,3 contra 15,2 mortes por dia.
- **Mas o perigo vem do fim de semana, não só do feriado**: um sábado ou domingo comum tem 21,4 mortes por dia, mais do que a média dos feriadões. Comparar feriado só com a média geral exagera o efeito.
- **Independência (7 de setembro) é o feriado mais letal**: 22,4 mortes por dia, o único acima dos fins de semana comuns no período todo.
- **Colisão frontal é o tipo de acidente que mais mata**, e Minas Gerais é o estado com mais mortes nas rodovias federais.

## Como funciona

```
PRF Dados Abertos (9 arquivos anuais, 2017–2025)      IBGE (malha dos estados)
        │                                                     │
        ▼                                                     ▼
scripts/etl.py   (Python + pandas)
  1. Extração       baixa os .zip anuais e a malha do IBGE
  2. Limpeza        datas, vírgula decimal, textos, duplicados
  3. Transformação  calendário de feriados nacionais e "feriadões"
  4. Carga          docs/data/dados.json (agregado por dia × estado) e docs/data/uf.geojson
        │
        ▼
docs/index.html  (HTML + CSS + JavaScript + Chart.js + mapa em SVG, publicado no GitHub Pages)
```

### Calendário de feriados

- **Fixos:** Confraternização Universal, Tiradentes, Dia do Trabalho, Independência, Nossa Senhora Aparecida, Finados, Proclamação da República, Natal e, a partir de 2024, Consciência Negra (Lei 14.759/2023).
- **Móveis:** Carnaval, Sexta-feira Santa e Corpus Christi, calculados a partir da data da Páscoa (algoritmo de Meeus/Jones/Butcher, sem bibliotecas externas).
- **Feriadão:** o feriado mais o fim de semana encostado e a "ponte" (segunda antes de um feriado na terça, sexta depois de um feriado na quinta).

### Decisões de análise

| Decisão | Motivo |
| --- | --- |
| Comparar por **média diária**, não por total | Feriadões têm durações diferentes (de 1 a 4 dias). |
| Duas linhas de referência: dias comuns e **fins de semana comuns** | Feriadões são, em boa parte, sábados e domingos. Sem essa comparação, o efeito do feriado parece maior do que é. |
| Gráfico diário com média móvel de 7 dias | O valor de cada dia é muito ruidoso; a média móvel mostra a tendência. |
| Média por dia da semana **sem** os dias de feriado | Evita que os feriados inflem os dias da semana em que caem. |

### Limites dos dados

- Só **rodovias federais**: vias urbanas, estaduais e municipais não entram.
- Mortes contadas no registro da ocorrência; óbitos posteriores, no hospital, podem não estar incluídos.
- Feriados estaduais e municipais não entram.

## Como rodar localmente

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows  (Linux/Mac: source .venv/bin/activate)
pip install -r requirements.txt
python scripts/etl.py           # baixa os dados (~31 MB) e gera docs/data/
python -m http.server 8000 --directory docs
```

Depois abra http://localhost:8000.

## Tecnologias

Python · pandas · JavaScript · Chart.js · SVG · HTML/CSS · GitHub Pages

## Fontes

- Polícia Rodoviária Federal, [Dados Abertos](https://www.gov.br/prf/pt-br/acesso-a-informacao/dados-abertos/dados-abertos-da-prf): acidentes agrupados por ocorrência, 2017 a 2025.
- IBGE, [API de malhas territoriais](https://servicodados.ibge.gov.br/api/docs/malhas): contorno dos estados.

---

Projeto de portfólio de **Marcelo Falcão**, analista de dados júnior · [LinkedIn](https://www.linkedin.com/in/marcelo-jos%C3%A9-dos-santos-jr-732514202/) · [outros projetos](https://github.com/Naturo777)
