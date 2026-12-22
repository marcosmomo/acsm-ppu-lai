# CPS-LAI-03 Physical Productive Sequence Qualification V1

## Resultado

**PASS para qualificação observacional limitada ao experimento `cpslai3-sensors-v1-sorting-003`.** Seis operações físicas foram contabilizadas presencialmente e seis sequências digitais candidatas foram reconstruídas. A correspondência agregada observada de 100% vale exclusivamente para estas seis operações e não representa precisão universal.

As categorias físicas foram confirmadas somente de forma agregada — três vermelhas, uma prata e duas pretas. Não há base para atribuí-las individualmente às seis sequências digitais. Também não há prova de destino correto, ausência de defeitos, integridade mecânica ou qualidade real do produto.

## Evidência e integridade

- Evidência original: `node-red/lai/diagnostics/cpslai3-physical-sensor-validation-v1.jsonl`
- SHA-256: `10ccb0a83415a582be5bdd7f2c292b2aeb112f6cbc994779e0f2cc98f04e7159`
- Tamanho: 6.268.678 bytes
- Experimento: `cpslai3-sensors-v1-sorting-003`
- Registros do experimento: 280, sendo 273 `BATCH_SNAPSHOT`, 2 `BASELINE_SNAPSHOT` e 5 `DIAGNOSTIC_CONTROL`
- Lotes: 273/273 completos
- Leituras: 3.549/3.549 válidas, 13 sinais por lote
- Indisponibilidades: zero
- Intervalo configurado: 500 ms
- Janela dos lotes: `2026-12-21T21:41:26.062Z` a `2026-12-21T21:43:46.581Z`, por `collectedAt`

O JSONL original foi tratado como somente leitura. O hash identifica a evidência analisada; todos os resultados abaixo são derivados separados.

## Confirmação humana

O pesquisador presente no LAI/UFSC confirmou seis operações físicas e a composição agregada de três peças vermelhas, uma prata e duas pretas. O registro está em `CPS-LAI-03-PHYSICAL-PRODUCTIVE-SEQUENCE-HUMAN-CONFIRMATION-V1.md`. Como não foram fornecidas identidade nominal, assinatura digital nem ordem individual das categorias, a contribuição não constitui cadeia de custódia independente e não permite rotular cada sequência.

## Reconstrução das seis sequências

A reconstrução utilizou todos os lotes completos, ordenados por `collectedAt`. Os seis grupos foram delimitados pela atividade de `G1KF1_A1`, corroborada pelas alternâncias de `G1MB3` e por ao menos um marcador de presença (`G1BG1`, `B1BG1`, `B1BG2` ou `B1BG3`) em cada grupo ou imediatamente antes dele.

Pausas de esteira entre aproximadamente 0,5 e 1,55 s dentro de um grupo foram preservadas como pausas internas. Elas não foram interpretadas como encerramento, pois houve retomada da atividade e continuidade do padrão de `G1MB3`. Os intervalos inativos entre grupos foram de aproximadamente 6,2 a 12,4 s. A separação por uma lacuna candidata de 3 s reproduz as seis operações neste ensaio, mas esse limiar ainda exige validação prospectiva.

| Seq. | Início | Encerramento candidato | Duração | Pulsos de esteira | Pausas internas | Marcadores de presença |
|---:|---|---|---:|---:|---:|---|
| 1 | 21:42:05.325Z | 21:42:10.423Z | 5.098 ms | 2 | 1 | G1BG1, B1BG1, B1BG2 |
| 2 | 21:42:22.811Z | 21:42:27.472Z | 4.661 ms | 2 | 1 | G1BG1, B1BG2, B1BG3 |
| 3 | 21:42:34.778Z | 21:42:39.445Z | 4.667 ms | 2 | 1 | G1BG1, B1BG1, B1BG2 |
| 4 | 21:42:46.715Z | 21:42:51.889Z | 5.174 ms | 2 | 1 | B1BG1 |
| 5 | 21:42:58.105Z | 21:43:03.248Z | 5.143 ms | 3 | 2 | B1BG1 |
| 6 | 21:43:09.439Z | 21:43:14.557Z | 5.118 ms | 2 | 1 | G1BG1, B1BG1, B1BG2 |

O detalhamento está em `CPS-LAI-03-PHYSICAL-PRODUCTIVE-SEQUENCES-V1.csv`. A coluna de categoria física permanece `NOT_ASSIGNABLE_FROM_AVAILABLE_ORDER` em todas as linhas.

## Estatística de duração

- Média: 4.976,8 ms
- Mediana: 5.108,0 ms
- Mínimo: 4.661 ms
- Máximo: 5.174 ms
- Amplitude: 513 ms
- Variância populacional: 49.473,8 ms²
- Desvio-padrão populacional: 222,4 ms

Com intervalo configurado de 500 ms, cada fronteira amostrada possui incerteza conservadora de até ±500 ms e cada duração, até ±1.000 ms. Eventos no mesmo lote não possuem ordem interna determinável. Latência OPC UA, jitter e atraso físico dos sensores não foram calibrados separadamente.

## Máquina de estados observacional candidata

1. **REPOUSO/AGUARDO** — esteira inativa e ausência de uma sequência aberta. Estados persistentes de separadores e comandos não são, isoladamente, início ou fim.
2. **PRESENÇA/RECONHECIMENTO CANDIDATO** — transição em pelo menos um entre `G1BG1`, `B1BG1`, `B1BG2` e `B1BG3`, admitindo o lote imediatamente anterior ao início da esteira.
3. **TRANSPORTE/PROCESSAMENTO** — `G1KF1_A1=true`, com alternâncias observadas de `G1MB3`; mudanças de `G1BG2`, `G1BG4`, `G1MB1` ou `G1MB2` qualificam a rota candidata, mas não determinam destino.
4. **PAUSA INTERNA** — `G1KF1_A1=false` por uma lacuna curta, seguida de retomada compatível com a mesma sequência. Não contar uma nova operação nem concluir automaticamente.
5. **PASSAGEM PELA RAMPA (COMPLEMENTAR)** — pulso de `G1BG3`, quando presente. Não é obrigatório, pois ocorreu em apenas duas das seis sequências.
6. **CONCLUSÃO OBSERVACIONAL CANDIDATA** — última queda de `G1KF1_A1`, acompanhada do retorno observado de `G1MB3`, e ausência de retomada durante a janela candidata de 3 s.
7. **RETORNO AO REPOUSO** — janela de inatividade satisfeita; só então a próxima detecção pode abrir nova sequência.

O limiar de 3 s separou as pausas internas dos intervalos entre operações neste ensaio. Ele não deve ser promovido a regra universal antes de ensaios com velocidades, destinos, espaçamentos e perturbações diferentes.

## Avaliação dos sinais

A matriz completa está em `CPS-LAI-03-PHYSICAL-SENSOR-QUALIFICATION-MATRIX-V1.csv`.

- `G1KF1_A1` e `G1MB3` apresentaram a associação temporal mais repetível com os seis grupos.
- `G1BG1` apareceu em quatro sequências; `B1BG1` em cinco; `B1BG2` em quatro; `B1BG3` em uma. O conjunto, e não um sensor isolado, é o marcador candidato de presença/reconhecimento.
- `G1BG2`, `G1BG4`, `G1MB1` e `G1MB2` mantiveram estados que atravessam limites de operações. Podem apoiar inferência futura de rota, mas não permitem atribuir destino individual neste ensaio.
- `G1BG3` respondeu em duas das seis sequências e permanece evidência complementar, nunca marcador universal de conclusão.
- `xSlideFull` permaneceu `false`; isso não representa perda de comunicação, pois houve 273 leituras Good.

### iResultValue

`iResultValue` esteve tecnicamente disponível como `Int16`, com `statusCode=Good` nos 273 lotes, porém permaneceu igual a `0`. Embora a documentação associe `0` a RED, a composição física agregada incluiu três vermelhas, uma prata e duas pretas. Portanto, no contexto observado, o sinal é classificado como **tecnicamente disponível, mas semanticamente não validado para reconhecimento individual**.

Não se infere categoria, conclusão ou destino a partir de `iResultValue`. As hipóteses incluem atualização fora da janela, binding semântico inadequado, registro retentivo ou variável não usada pelo programa observado; nenhuma delas foi testada aqui.

## Comparação sorting-001 × sorting-003

| Experimento | Intervalo | Operações físicas | Sequências digitais | Divergência agregada |
|---|---:|---:|---:|---:|
| sorting-001 | 1.000 ms | 10 | 9 | 1 |
| sorting-003 | 500 ms | 6 | 6 | 0 |

As evidências e frequências permanecem separadas. O experimento `sorting-003` teve resolução temporal maior e correspondência agregada completa, mas a diferença não pode ser atribuída exclusivamente à frequência. Espaçamento entre peças, duração das transições, destino, operação física, estado inicial, janela de coleta e critério de segmentação também podem influenciar a observabilidade. A comparação é descritiva, não um ensaio controlado de efeito da frequência.

## Uso futuro e critérios candidatos

- **OEE:** usar contagens e durações somente após validar prospectivamente início/fim e tratar sequências incompletas. Performance exige tempo ideal validado; disponibilidade exige calendário e semântica de paradas; qualidade não pode ser derivada desta evidência.
- **Health:** iniciar por saúde da evidência — completude, qualidade OPC UA, lacunas, duração anômala e ausência de transições esperadas. Não converter desvio de sinal em diagnóstico mecânico sem rótulos físicos.
- **Learning:** preservar estados completos, frequência, experimento e contribuição humana; aprender perfis de sequência e pausa com conjuntos independentes. Categorias só podem ser alvo após fornecer a ordem física individual e validar os sinais de reconhecimento.
- **Prediction:** permanecer desabilitada até haver alvos verificáveis, validação prospectiva, calibração de incerteza e avaliação de falsos positivos/negativos. `iResultValue` não é alvo nem ground truth neste estágio.

Uma implementação futura deve produzir estados `complete`, `incomplete` e `ambiguous`, registrar a versão do critério, preservar rastreabilidade aos lotes e impedir que pausas internas sejam contadas como novas operações.

## Limitações científicas

- Ensaio único com seis operações e composição categórica apenas agregada.
- Correspondência de 100% restrita à contagem agregada deste ensaio.
- Ausência da ordem física das categorias impede validação digital por peça.
- Destinos finais e atuação física efetiva dos separadores não foram confirmados individualmente.
- Não houve operações abortadas, falhas conhecidas, peças sobrepostas ou ensaios de estresse.
- O critério de lacuna de 3 s foi derivado desta amostra e exige validação externa.
- Timestamps OPC UA originais apresentam ano de 2015, enquanto `collectedAt` está em 2026. Os timestamps foram preservados, mas `collectedAt` é a autoridade de correlação experimental.

## Artefatos derivados

- `CPS-LAI-03-PHYSICAL-PRODUCTIVE-SEQUENCE-QUALIFICATION-V1.md`
- `CPS-LAI-03-PHYSICAL-PRODUCTIVE-SEQUENCES-V1.csv`
- `CPS-LAI-03-PHYSICAL-SENSOR-QUALIFICATION-MATRIX-V1.csv`
- `CPS-LAI-03-PHYSICAL-PRODUCTIVE-SEQUENCE-HUMAN-CONFIRMATION-V1.md`

Nenhum experimento foi reexecutado e nenhum flow, PLC, MongoDB, checkpoint, HCM, governança, ciclo PPU ou serviço cognitivo foi alterado ou ativado.
