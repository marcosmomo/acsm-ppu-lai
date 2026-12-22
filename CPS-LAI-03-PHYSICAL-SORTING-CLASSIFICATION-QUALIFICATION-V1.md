# CPS-LAI-03 Physical Sorting Classification Qualification V1

## Resultado

**PASS como qualificação experimental de um classificador candidato; não promovido a regra operacional.** O pós-processamento identificou nove sequências produtivas completas e as hipóteses propostas foram consistentes com as categorias humanas esperadas em 9/9 casos do próprio conjunto: três SILVER, três RED e três BLACK.

Esse resultado é consistência interna de uma amostra pequena e dirigida, não acurácia externa, garantia de generalização ou qualidade calculada autonomamente pelo CPS.

## Fonte, integridade e proveniência

- Fonte somente leitura: `node-red/lai/diagnostics/cpslai3-physical-sensor-validation-v1.jsonl`
- SHA-256: `d5f715274737a68d9cec01e27679138b96b8e99e9ef16fb011e63bb4c0dc1aeb`
- Tamanho analisado: 13.248.753 bytes
- Autoridade temporal: `collectedAt`
- Resolução nominal: 500 ms
- Total selecionado: 707 lotes completos, 9.191 leituras Good e zero indisponibilidades
- Operações físicas: nove

Os `sourceTimestamp` e `serverTimestamp` originais foram preservados no JSONL, mas apresentam ano de 2015 frente à aquisição em 2026. Eles não foram corrigidos nem usados para correlação experimental.

### Critérios de seleção

| Conjunto analítico | Identificador original | Janela/batches | Leituras |
|---|---|---:|---:|
| `cpslai3-sorting-silver-001` | `cpslai3-sorting-silver-001` | 21:56:15.911Z–21:59:34.346Z; 385 | 5.005 |
| `cpslai3-sorting-red-001` | `cpslai3-sorting-silver-001` | 22:01:14.381Z–22:02:35.811Z; 158 | 2.054 |
| `cpslai3-sorting-black-001` | `cpslai3-sorting-black-001` | 22:06:16.332Z–22:07:41.056Z; 164 | 2.132 |

O conjunto RED foi gravado com o identificador SILVER por ausência de atualização antes da coleta. O identificador analítico `cpslai3-sorting-red-001` foi criado somente nos derivados; o identificador original foi preservado em todas as linhas e registros de proveniência.

## Confirmação humana e qualidade

O pesquisador confirmou presencialmente:

- Rampa 1 = SILVER, com 3/3 peças pratas chegando corretamente;
- Rampa 2 = RED, com 3/3 peças vermelhas chegando corretamente;
- Rampa 3 = BLACK, com 3/3 peças pretas chegando corretamente;
- existem somente três rampas físicas.

A qualidade presencial observada foi 9/9. Esse valor é `HUMAN_CONFIRMED_DESTINATION`, não uma métrica de qualidade calculada autonomamente pelo CPS.

Os artefatos distinguem explicitamente:

- `HUMAN_CONFIRMED_EXPECTED_CATEGORY`: categoria preparada e observada pelo pesquisador;
- `HUMAN_CONFIRMED_DESTINATION`: chegada física presencial à rampa correta;
- `DIGITAL_CLASSIFICATION_CANDIDATE`: resultado das assinaturas B1BG2/B1BG3;
- `DIGITAL_DESTINATION_EVIDENCE`: estados de sensores/comandos dos separadores, sem equivalê-los à chegada física;
- `CLASSIFICATION_CONSISTENCY`: concordância interna entre candidato digital e categoria humana esperada.

Categoria inferida e comando de atuador não foram usados como comprovação independente de qualidade.

## Reconstrução das sequências

A metodologia do Sorting V1 foi reutilizada:

1. detecção por `G1BG1`, `B1BG1`, `B1BG2` ou `B1BG3`;
2. início operacional pela subida de `G1KF1_A1`;
3. identificação sensorial dentro da janela da sequência;
4. preservação das pausas internas de esteira;
5. encerramento candidato pela última queda de `G1KF1_A1`, retorno compatível de `G1MB3` e ausência de retomada por 3 s;
6. `G1BG3` tratado apenas como evidência complementar.

A espera anterior ao transporte foi separada da duração operacional. O primeiro caso BLACK teve detecção 7.177 ms antes do início do transporte; esse período não foi incorporado aos 4.921 ms operacionais.

| Categoria | Durações operacionais (ms) | Média (ms) |
|---|---|---:|
| SILVER | 4.549; 4.575; 3.556 | 4.226,7 |
| RED | 5.171; 5.199; 5.180 | 5.183,3 |
| BLACK | 4.921; 5.620; 5.136 | 5.225,7 |
| Total | nove sequências | 4.878,6 |

Mediana geral: 5.136 ms; mínimo: 3.556 ms; máximo: 5.620 ms. Cada fronteira possui incerteza conservadora de ±500 ms e cada duração, ±1.000 ms. Eventos ocorridos no mesmo lote não têm ordem interna determinável.

## Assinaturas candidatas

Todos os valores brutos dos lotes selecionados foram inspecionados, não apenas as listas de transições.

| Resultado candidato | B1BG2 observado ativo | B1BG3 observado ativo | Resultado na amostra |
|---|---:|---:|---|
| SILVER | sim | sim | 3/3 sequências pratas |
| RED | sim | não | 3/3 sequências vermelhas |
| BLACK | não | não | 3/3 sequências pretas |
| `UNKNOWN_CLASSIFICATION` | não | sim | não observado; combinação não qualificada |

As ausências acima significam somente **ausência de ativação amostrada**. Pulsos inferiores a 500 ms podem não ter sido observados. A aplicação do candidato exige sequência identificada, amostras Good, disponibilidade, janela não truncada e cobertura sem lacunas incompatíveis. Os maiores intervalos entre lotes foram 533 ms (SILVER), 536 ms (RED) e 764 ms (BLACK), sem perda de amostras ou indisponibilidades.

`INSUFFICIENT_EVIDENCE` deve ser produzido quando faltar sequência qualificada, houver qualidade ruim/indisponível, lacuna acima do limite candidato de 1.000 ms, truncamento ou sobreposição ambígua. `UNKNOWN_CLASSIFICATION` cobre combinações válidas ainda não qualificadas.

## Avaliação dos 13 sinais

- `G1BG1` e `B1BG1`: detecção de presença útil, mas nenhum é universal isoladamente.
- `B1BG2`: ativo nas seis sequências SILVER/RED e não amostrado ativo nas três BLACK; principal discriminador candidato entre BLACK e não-BLACK.
- `B1BG3`: ativo nas três SILVER e não amostrado ativo nas RED/BLACK; discriminador candidato SILVER.
- `G1KF1_A1`: delimitou atividade operacional, incluindo múltiplos pulsos e pausas internas.
- `G1MB3`: acompanhou as fases de transporte, sem constituir prova física de movimento.
- `G1BG2`, `G1BG4`, `G1MB1` e `G1MB2`: forneceram assinaturas de estados/acionamentos dos separadores, mas estados persistentes atravessam operações e não provam destino.
- `G1BG3`: respondeu apenas em parte das sequências e não é marcador universal de conclusão.
- `xSlideFull`: permaneceu constante; tecnicamente disponível, sem contribuição classificatória observada.
- `iResultValue`: `Int16`, Good e igual a zero em todos os 707 lotes. Não discrimina as três categorias e foi excluído como verdade de referência.

Não há evidência para TRANSPARENT nem para uma quarta rampa; nenhuma dessas classes foi inferida.

## Prontidão para Physical OEE

| Componente | Estado | Evidência/pendência |
|---|---|---|
| Contagem total | Proxy experimental disponível | Sequências qualificadas; validar em produção contínua e casos incompletos |
| Performance | Proxy disponível | Duração operacional separada da espera; requer tempo de ciclo ideal e política para pausas |
| Availability | Insuficiente | Requer calendário planejado, estados de parada e tempo programado |
| Quality | Humana, não autônoma | 9/9 destinos corretos confirmados; requer verificação digital independente de chegada/defeito |
| OEE composto | Não pronto | Availability e Quality autônoma ausentes |

## Prontidão para Physical Health e serviço cognitivo

Disponível agora como proxy: integridade da aquisição, `statusCode`, completude, lacunas, duração, pausas, sequência incompleta/ambígua e desvio da assinatura esperada. Ainda são necessários limites físicos validados, modos de falha rotulados, separação entre falha de sensor e processo, confirmação independente do destino e conjuntos prospectivos.

Para Learning/Reasoning futuro, as nove sequências podem fundamentar hipóteses e testes, mas não treinamento conclusivo. Prediction deve permanecer desabilitada até avaliação fora da amostra, calibração, análise de falsos positivos/negativos e ampliação para variações de velocidade, espaçamento, destino, defeitos e sinais ausentes.

## Limitações científicas

- Apenas três exemplos por categoria, coletados em blocos homogêneos e não aleatorizados.
- As regras foram avaliadas no mesmo conjunto que as motivou; não há validação externa.
- Ausência amostrada não exclui pulsos subamostrados.
- Comandos de atuadores e categoria inferida não são evidência independente de destino físico.
- A chegada às rampas foi confirmada por humano, não por um sensor digital de destino individual qualificado.
- O limiar de cobertura de 1.000 ms e a janela de encerramento de 3 s são candidatos e exigem validação prospectiva.
- O erro de identificador RED exige seleção temporal cuidadosa e impede usar apenas `experimentId` original.
- Nenhuma peça transparente, erro de classificação, destino incorreto ou falha deliberada foi incluída.

## Artefatos

- `CPS-LAI-03-PHYSICAL-SORTING-CLASSIFICATION-QUALIFICATION-V1.md`
- `sorting-classification-evidence-v1.csv`
- `sorting-sensor-signatures-v1.csv`
- `sorting-human-confirmation-v1.json`
- `sorting-classification-candidate-v1.json`

Nenhum experimento, flow, PLC, banco, checkpoint, HCM, governança, ciclo PPU ou serviço cognitivo foi executado ou modificado nesta consolidação.
