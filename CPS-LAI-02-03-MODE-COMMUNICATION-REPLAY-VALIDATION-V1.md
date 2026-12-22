# CPS-LAI-02/03 Mode and Communication Historical Replay Validation V1

## 1. Escopo e conclusão

Validação final, executada em 2026-12-21, dos artefatos já produzidos pelo `MODE_AND_COMMUNICATION_HISTORICAL_REPLAY_V1`. Os replays completos não foram reexecutados. A validação foi somente leitura, exceto pela criação deste relatório.

| CPS | Resultado | Evidências | Resultados | Duplicatas | Tardias | Resultado de integridade |
|---|---:|---:|---:|---:|---:|---|
| CPS-LAI-02 (`cpslai2`) | **PASS** | 2.418 | 2.418 | 0 | 0 | hashes, contagens, identidade, ordem e referências válidos |
| CPS-LAI-03 (`cpslai3`) | **PASS** | 1.205 | 1.205 | 0 | 0 | hashes, contagens, identidade, ordem e referências válidos |

O resultado PASS é restrito a cognição retrospectiva de modo operacional e disponibilidade de comunicação. Não constitui validação de produção, OEE, Health, qualidade, prediction, diagnóstico de falha ou causa física dos intervalos.

## 2. Artefatos finais localizados

Raiz: `services/cps-lai-cognitive-common/experiments/`.

### CPS-LAI-02

- `mode-communication-historical-replay-v1-cpslai2/evidence.jsonl`
- `mode-communication-historical-replay-v1-cpslai2/results.jsonl`
- `mode-communication-historical-replay-v1-cpslai2/manifest.json`
- `mode-communication-historical-replay-v1-cpslai2/checkpoint.json`
- `mode-communication-historical-replay-v1-cpslai2/report.json`

SHA-256 recalculados:

- `evidence.jsonl`: `fa70d4767755a89f1aeee1f0eec548fd6802845c575b611f0f7a69f565e54cab`
- `results.jsonl`: `4bb9bef356e49a31bdc9ca07b80abd73e81f9a5eb61ab9e636ee9bcf7726f852`
- `manifest.json`: `498061f09247d0dd6868df7fc4f0c4a06ca60aa8e24ca1be1187b16877a488b7`
- `checkpoint.json`: `a599809e216a812dda1507a6d57d4f2617ac32da38e59bb053d6a968b28b121e`
- `report.json`: `4ca0088a75b7891d7b6d2e59b89e4b0e2b9b3504d6d836c70262ef254be6f460`

### CPS-LAI-03

- `mode-communication-historical-replay-v1-cpslai3/evidence.jsonl`
- `mode-communication-historical-replay-v1-cpslai3/results.jsonl`
- `mode-communication-historical-replay-v1-cpslai3/manifest.json`
- `mode-communication-historical-replay-v1-cpslai3/checkpoint.json`
- `mode-communication-historical-replay-v1-cpslai3/report.json`

SHA-256 recalculados:

- `evidence.jsonl`: `58e107326e8509fb0aedcda2a11a3203e03488d559fa7b3aa61b55b7418f4b12`
- `results.jsonl`: `a171ab76f4043687a4b73519c96d9a0acf6420c386df8061897108364cb7b444`
- `manifest.json`: `0cb3419429f99e80b6c15bf86473ab45a412aecb1c110c91411de62bb58d5086`
- `checkpoint.json`: `31aaf51eac7592af4ba0209b6878dadf6a4bdd28d37471c66cb01bbbec9f164c`
- `report.json`: `d312a6e0773bf9aa3cb5893ba56fa5512cb3db9dc5cc1a549ef831305f54443d`

O comparativo final está em `mode-communication-historical-replay-v1-comparison.json` e declara `combinedModel=false`, `combinedStatistics=false` e `individualCpsResults=true`.

## 3. Integridade, ordenação e timestamps

A leitura e análise linha a linha confirmou:

- igualdade entre as contagens de `evidence.jsonl`, `results.jsonl`, `report.json` e `checkpoint.json`;
- 2.418 fingerprints únicos no CPS-LAI-02 e 1.205 no CPS-LAI-03;
- correspondência bijetiva entre cada par `recordId + originalRecordSha256` da evidência e a referência no resultado;
- SHA-256 dos arquivos de evidência e resultados iguais aos valores registrados nos manifests/reports;
- ordenação não decrescente por `effectiveAvailability` e por `experimentalTime`;
- `replayWatermark === experimentalTime` em todos os resultados;
- `effectiveAvailability` exatamente igual a `max(sourceTimestamp, receivedAt)` em todos os registros;
- preservação de precisão de milissegundos (`.sssZ`) em `sourceTimestamp`, `receivedAt`, `effectiveAvailability`, timestamps do payload e timestamps presentes nos marcadores;
- intervalos observáveis finais de `2026-12-16T20:49:53.652Z` a `2026-12-16T21:30:26.029Z` para CPS-LAI-02 e de `2026-12-16T20:50:13.780Z` a `2026-12-16T21:30:30.785Z` para CPS-LAI-03.

A normalização para ISO UTC preserva os instantes e milissegundos, mas os documentos MongoDB originais não são reproduzidos integralmente no conjunto congelado; sua integridade é vinculada por `originalRecordSha256`.

## 4. Duplicatas, observações tardias, modos e freshness

### CPS-LAI-02

- Duplicatas: 0; observações tardias: 0.
- Modos: MANUAL 2.130, UNKNOWN 1, AUTOMATIC 287.
- Transições: `MANUAL -> UNKNOWN` 1; `UNKNOWN -> AUTOMATIC` 1.
- Freshness: 3.000 ms; intervalo nominal 1.006 ms; p95 1.017 ms; máximo 16.440 ms.
- Intervalos acima do freshness: 8, todos retrospectivos, classificados como `COMMUNICATION_LOST`, com causa `NOT_DETERMINED`.

### CPS-LAI-03

- Duplicatas: 0; observações tardias: 0.
- Modos: MANUAL 1.061, UNKNOWN 1, AUTOMATIC 143.
- Transições: `MANUAL -> UNKNOWN` 1; `UNKNOWN -> AUTOMATIC` 1.
- Freshness: 6.000 ms; intervalo nominal 2.007 ms; p95 2.017 ms; máximo 14.058 ms.
- Intervalos acima do freshness: 2, ambos retrospectivos, classificados como `COMMUNICATION_LOST`, com causa `NOT_DETERMINED`.

Os períodos de modo representam spans entre observações, não duração de ciclo produtivo. `COMMUNICATION_LOST` significa somente ausência retrospectiva de aquisição acima do limiar; não prova falha da rede, PLC, broker ou OPC UA.

## 5. Separação entre smoke e resultados finais

Os diagnósticos estão isolados em diretórios com sufixos `-smoke-20` e `-smoke-20b`, com 20 registros por CPS, e em comparativos igualmente sufixados. Os resultados finais usam diretórios sem sufixo e o comparativo `mode-communication-historical-replay-v1-comparison.json`. Nenhuma contagem ou hash final referencia os artefatos smoke.

## 6. Isolamento por CPS e em relação ao CPS-LAI-01

Todos os 3.623 registros foram verificados quanto a `cpsId`, tópico, `payload.cpsId`, banco de origem e diretório:

- CPS-LAI-02: somente `cpslai2`, `cpslai2/data` e `cpslai2_db`;
- CPS-LAI-03: somente `cpslai3`, `cpslai3/data` e `cpslai3_db`;
- nenhuma identidade, tópico, banco, checkpoint, evidência ou resultado de `cpslai1` foi encontrado nos conjuntos finais;
- modelos, estatísticas, checkpoints e diretórios não são combinados entre os CPS.

## 7. Segurança operacional e ausência de efeitos externos

O código foi inspecionado e contém apenas leitura MongoDB agregada e escrita local exclusiva (`flag: wx`) nos diretórios experimentais. A conexão MongoDB usa `retryWrites: false` e o manifest declara `source.access=READ_ONLY`. Não existem clientes ou chamadas de publicação MQTT, escrita OPC UA, APIs operacionais, governança, Data Space ou HCM no caminho do replay. Todos os manifests registram como `false`: modificação MongoDB original, publicação MQTT, acesso OPC UA, checkpoint operacional, HCM, governança, PPU e Data Space.

Todos os resultados registram `operationalAuthorization=NOT_AUTHORIZED` e `execution=NOT_EXECUTED`. A validação não alterou frontend, adapters OPC UA, flows Node-RED, APIs operacionais, governança, Data Space, HCM ou replay do CPS-LAI-01.

Limite de auditoria: a ausência histórica de efeitos externos é sustentada pelo código executável, manifests, artefatos e isolamento observável no workspace; sem logs imutáveis externos de broker, PLC, MongoDB e HCM, ela não pode ser demonstrada retrospectivamente como prova forense independente.

## 8. Classificação científica

Os snapshots de entrada têm proveniência `LIVE_PHYSICAL` porque foram adquiridos fisicamente via OPC UA, mas a saída é explicitamente `HISTORICAL_REPLAY` e limitada a marcadores de modo/comunicação. Em todos os resultados:

- `learning.productiveInterpretation=NOT_AVAILABLE`;
- `prediction.state=NOT_AVAILABLE` e `PHYSICAL_PREDICTION_NOT_AVAILABLE`;
- `PRODUCTIVE_SEQUENCE_NOT_AVAILABLE`;
- `PRODUCTIVE_CYCLE_DURATION_NOT_AVAILABLE`;
- `PRODUCTIVE_HEALTH_NOT_EVALUATED`;
- `ACTUAL_PRODUCT_QUALITY_NOT_EVALUATED`.

Não há classificação como evidência física de produção, OEE, Health, prediction ou qualidade. O termo `LIVE_PHYSICAL` qualifica somente a origem dos quatro marcadores OPC UA confirmados e não autoriza interpretação produtiva.

## 9. Inconsistências documentadas, sem correção

1. Os campos de caminho absoluto dentro dos `report.json` exibem mojibake em `ImplementaÃ§Ã£o`. Os caminhos relativos, arquivos reais, referências e hashes são válidos. Trata-se de defeito de portabilidade/apresentação do metadado, não de corrupção dos artefatos. Nenhuma correção foi realizada nesta etapa final.
2. `node --test test/mode-communication-historical-replay-v1.test.mjs` foi impedido pelo ambiente com `spawn EPERM`. O mesmo arquivo foi executado diretamente com `node test/mode-communication-historical-replay-v1.test.mjs`: 5 testes passaram, 0 falharam. Isso é limitação do runner no sandbox, não falha funcional.

## 10. Pendências técnicas e científicas

- Corrigir futuramente, fora desta validação, a serialização/apresentação dos caminhos absolutos com caracteres não ASCII; preferir caminhos relativos portáveis.
- Se for necessária prova forense de ausência de efeitos externos, adicionar trilhas imutáveis/auditáveis nos sistemas externos antes de nova execução.
- Os gaps requerem investigação correlacionada com logs de infraestrutura para atribuição causal.
- Uma coleta presencial e bindings físicos de processo continuam necessários para estudar sequência produtiva, ciclo, OEE, Health, qualidade e prediction.
- Os limiares de freshness são regras experimentais de três cadências nominais, não limites físicos validados de falha.

## 11. Verificação executada

- Validador independente em PowerShell sobre todas as linhas dos artefatos finais: PASS para 3.623 evidências e 3.623 resultados.
- Teste focado `test/mode-communication-historical-replay-v1.test.mjs`: 5/5 PASS.
- Replays completos: não reexecutados.
- Correções funcionais e novas funcionalidades: não realizadas.
