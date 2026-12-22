# CPS-LAI-02 Physical Productive Sequence Qualification V1

## Resultado

**PASS para qualificação observacional limitada ao experimento `cpslai2-sensors-v2-joining-002`.** Foram confirmadas presencialmente 10 operações físicas e reconstruídas 10 sequências digitais, sem divergência de contagem neste ensaio. A correspondência observada de 100% é um resultado deste conjunto de dez operações, não uma garantia de precisão universal.

Não há, a partir desta evidência, prova de ausência de defeitos, integridade mecânica, qualidade real do produto ou causalidade física completa.

## Evidência e integridade

- Evidência original: `node-red/lai/diagnostics/cpslai2-physical-sensor-validation-v2.jsonl`
- SHA-256: `506581581fc6700e3245534e2e21d8a60a3cc0f9355a4f58638eb306dd7626b9`
- Tamanho verificado: 3.514.793 bytes
- Experimento: `cpslai2-sensors-v2-joining-002`
- Registros do experimento: 362, sendo 251 `BATCH_SNAPSHOT`, 2 `BASELINE_SNAPSHOT` e 109 `DIAGNOSTIC_CONTROL`
- Lotes produtivos: 251/251 completos
- Sinais por lote: 12
- Leituras válidas: 3.012/3.012, todas com `statusCode` Good
- Indisponibilidades: zero
- Intervalo configurado: 1.000 ms
- Janela dos lotes: `2026-12-21T20:52:48.606Z` a `2026-12-21T20:57:06.963Z`, por `collectedAt`

O JSONL original foi tratado como somente leitura. O hash acima identifica exatamente a evidência analisada; os resultados derivados estão em arquivos separados.

## Contribuição humana

O pesquisador presente no LAI/UFSC confirmou a conclusão e a contagem presencial de exatamente 10 operações de Joining. A confirmação é limitada ao ensaio indicado e foi registrada separadamente em `CPS-LAI-02-PHYSICAL-PRODUCTIVE-SEQUENCE-HUMAN-CONFIRMATION-V1.md`. Não foi fornecida identidade nominal ou assinatura digital, portanto o registro não deve ser apresentado como cadeia de custódia independente.

## Reconstrução das sequências

A reconstrução utilizou os estados completos de cada lote, ordenados por `collectedAt`. Foram observadas, em cada sequência, associações entre:

- `G2BG2`: detecção e posterior liberação da peça no centro da esteira;
- `G1BG1`: saída da posição retraída e retorno;
- `G1BG2`: chegada à posição estendida;
- `G1BG3`: saída e retorno da ventosa à posição superior;
- `G1BP1`: ativação e desativação do vácuo.

Eventos que aparecem no mesmo lote são tratados como um conjunto não ordenado. A qualificação não infere uma ordem interna menor que o intervalo de amostragem.

| Sequência | Início (`collectedAt`) | Retorno ao repouso | Duração (ms) |
|---:|---|---|---:|
| 1 | 2026-12-21T20:54:41.163Z | 2026-12-21T20:54:50.467Z | 9.304 |
| 2 | 2026-12-21T20:54:53.577Z | 2026-12-21T20:55:01.676Z | 8.099 |
| 3 | 2026-12-21T20:55:04.779Z | 2026-12-21T20:55:13.954Z | 9.175 |
| 4 | 2026-12-21T20:55:16.052Z | 2026-12-21T20:55:25.395Z | 9.343 |
| 5 | 2026-12-21T20:55:27.502Z | 2026-12-21T20:55:36.819Z | 9.317 |
| 6 | 2026-12-21T20:55:39.965Z | 2026-12-21T20:55:48.297Z | 8.332 |
| 7 | 2026-12-21T20:55:51.384Z | 2026-12-21T20:56:00.747Z | 9.363 |
| 8 | 2026-12-21T20:56:02.774Z | 2026-12-21T20:56:12.103Z | 9.329 |
| 9 | 2026-12-21T20:56:14.192Z | 2026-12-21T20:56:23.581Z | 9.389 |
| 10 | 2026-12-21T20:56:26.728Z | 2026-12-21T20:56:35.041Z | 8.313 |

O detalhamento por marco e amostra está em `CPS-LAI-02-PHYSICAL-PRODUCTIVE-SEQUENCES-V1.csv`.

## Durações

| Métrica | Ensaio atual: 10 sequências, 1.000 ms | Ensaio anterior: 7 sequências, 2.000 ms |
|---|---:|---:|
| Média | 8.996,4 ms | 8.876,6 ms |
| Mediana | 9.310,5 ms | 8.298,0 ms |
| Mínimo | 8.099 ms | 8.209 ms |
| Máximo | 9.389 ms | 10.392 ms |
| Amplitude | 1.290 ms | 2.183 ms |
| Desvio-padrão populacional | 496,2 ms | 933,5 ms |

Os ensaios permanecem separados: possuem evidências e frequências de aquisição diferentes. A tabela é descritiva e não demonstra equivalência estatística, estabilidade de processo ou melhoria. O conjunto anterior contém sete sequências digitais identificadas e não foi incorporado ao CSV atual.

## Máquina de estados observacional proposta

1. **REPOUSO** — `G1BG1=true`, `G1BG2=false`, `G1BG3=true` e `G1BP1=false`.
2. **PEÇA_NO_CENTRO** — subida de `G2BG2`; marca o início observacional candidato.
3. **PROCESSAMENTO_OBSERVADO** — após a detecção, ocorre pelo menos a excursão `G1BG1 true→false` e a ativação `G1BP1 false→true`. `G1BG2=true` e movimento de `G1BG3` reforçam a associação, sem impor ordem dentro de um lote.
4. **CONCLUSÃO_OBSERVACIONAL** — após a evidência de processamento, o vácuo foi desativado e o conjunto retornou ao estado de repouso.
5. **RETORNO_AO_REPOUSO** — estado estável apto a delimitar uma nova sequência, evitando sobreposição.

Critério candidato de qualificação: início por subida de `G2BG2`; evidência intermediária obrigatória de excursão do deslizador e ativação do vácuo; conclusão pelo primeiro lote posterior que restabeleça o estado de repouso, com vácuo desativado. Ausência de eventos obrigatórios, lacuna de dados, indisponibilidade ou nova detecção antes do retorno devem produzir sequência incompleta/ambígua, não uma operação confirmada automaticamente.

Esse critério descreve repetibilidade observável. Ele não prova que a junção foi executada corretamente nem que a peça resultante atende requisitos de qualidade.

## Matriz de sensores

A matriz completa está em `CPS-LAI-02-PHYSICAL-SENSOR-QUALIFICATION-MATRIX-V1.csv`. Os 12 bindings OPC UA foram tecnicamente confirmados no ensaio com 251 leituras Good por tag e zero indisponibilidades. Somente `G2BG2`, `G1BG1`, `G1BG2`, `G1BG3` e `G1BP1` receberam papel na sequência produtiva observacional; os demais permanecem tecnicamente válidos, mas sem qualificação semântica produtiva nesta análise.

## Tempo e incerteza

Os timestamps OPC UA originais foram preservados na evidência e apresentam divergência de ano em relação ao relógio de aquisição — valores observados em 2014 frente a `collectedAt` em 2026. Por isso, `collectedAt` é a referência exclusiva para correlação experimental e cálculo de duração.

Com amostragem configurada em 1.000 ms, cada fronteira detectada possui incerteza conservadora de até ±1.000 ms; a duração entre duas fronteiras possui incerteza conservadora de até ±2.000 ms. Transições no mesmo lote não têm ordem temporal determinável. Latência OPC UA, jitter de coleta e defasagem física do sensor não foram calibrados independentemente.

## Uso posterior das evidências

- **Health:** pode usar completude, qualidade de comunicação, presença/ausência de transições esperadas e desvios de duração como indicadores experimentais. Não deve inferir desgaste, falha mecânica ou integridade sem dados e limites independentes.
- **OEE:** contagem observacional e duração podem futuramente apoiar desempenho/throughput. Disponibilidade exige calendário e semântica de parada; qualidade não está disponível nesta evidência.
- **Learning:** pode aprender perfis de transição e distribuições de duração, preservando experimento, frequência e incerteza. Requer mais sessões independentes para generalização e validação fora da amostra.
- **Reasoning:** pode classificar fase observada, sequência completa, incompleta ou ambígua e lacunas de dados. Não deve atribuir causa física ou defeito a partir destes sinais isolados.
- **Prediction:** não deve ser habilitada com este conjunto. Uso futuro requer dados independentes, eventos-alvo verificáveis, avaliação prospectiva, calibração e controle explícito de falsos positivos/negativos.

Recomendação: implementar primeiro um extrator somente leitura de estados e sequências, com versionamento do critério, rastreabilidade até os lotes e estados `complete/incomplete/ambiguous`. Para Health, limitar a primeira versão à saúde da evidência e conformidade observacional. Para Learning, manter separação por experimento e frequência e treinar somente após ampliar a amostra presencial e validar em ensaios independentes.

## Limitações científicas

- Amostra única, curta e conduzida presencialmente, com somente dez operações.
- Correspondência perfeita pode refletir as condições específicas do ensaio e não estima taxa de erro universal.
- Não houve ensaio com defeitos conhecidos, operações abortadas, peças ausentes, falhas de sensor ou sequências sobrepostas.
- A confirmação humana cobre a contagem, não a qualidade do produto ou a correção mecânica de cada junção.
- A máquina de estados é observacional e candidata; necessita validação externa e prospectiva.
- A divergência temporal OPC UA impede usar `sourceTimestamp`/`serverTimestamp` como relógio experimental sem correção e validação metrológica.

## Artefatos derivados

- `CPS-LAI-02-PHYSICAL-PRODUCTIVE-SEQUENCE-QUALIFICATION-V1.md`
- `CPS-LAI-02-PHYSICAL-PRODUCTIVE-SEQUENCES-V1.csv`
- `CPS-LAI-02-PHYSICAL-SENSOR-QUALIFICATION-MATRIX-V1.csv`
- `CPS-LAI-02-PHYSICAL-PRODUCTIVE-SEQUENCE-HUMAN-CONFIRMATION-V1.md`

Nenhum flow, PLC, replay, checkpoint, HCM, governança, ciclo PPU ou serviço cognitivo foi alterado ou executado nesta consolidação.
