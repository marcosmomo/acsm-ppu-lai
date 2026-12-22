# CPS-LAI-02/03 Physical Evidence Qualification V1

Data da análise: 2026-12-21  
Escopo: artefatos locais e consultas MongoDB exclusivamente de leitura.

## 1. Conclusão executiva

O MongoDB local estava disponível em `127.0.0.1:27017`. Foram encontrados registros históricos para ambos os CPS. A existência desses registros não qualifica automaticamente seu conteúdo como evidência física.

O resultado central é:

- existem **2.418 snapshots OPC UA físicos do CPS-LAI-02** e **1.205 snapshots OPC UA físicos do CPS-LAI-03**, adquiridos em 2026-12-16;
- esses snapshots sustentam os marcadores Boolean de inicialização/modo e a derivação `MANUAL`/`AUTOMATIC`/`UNKNOWN` usada nos adapters;
- eles não contêm sinais semanticamente confirmados de junção ou classificação;
- todos os registros históricos de OEE, Health e conhecimento cognitivo dos CPS-LAI-02/03 são sintéticos ou demonstrativos;
- não foram encontrados eventos produtivos individualizados físicos, contagens qualificadas de peças, força, pressão, resultado de classificação, destino, limiar, duração de operação ou qualidade medida;
- portanto, é possível implementar remotamente um **Historical Replay de comunicação e modo operacional**, isolado e com escopo explícito, mas não um replay da operação produtiva de Joining ou Sorting.

Nenhum dado, índice, coleção ou configuração MongoDB foi modificado. Nenhum serviço, replay, Node-RED, MQTT, OPC UA, CLP, HCM ou checkpoint foi acionado.

## 2. Inventário MongoDB

### 2.1 CPS-LAI-02 — `cpslai2_db`

| Coleção | Registros | Qualificação principal |
| --- | ---: | --- |
| `operational_records` | 11.270 | 2.418 físicos OPC UA; 8.852 demonstrativos/sintéticos |
| `cognitive_knowledge` | 2.044 | `SYNTHETIC`, `DEMONSTRATION_SYNTHETIC`, `physicalValidation=false` |
| `ppu_events` | 43 | Eventos de ciclo de vida/governança, não eventos produtivos físicos |
| `hcm_episodes` | 0 | Sem episódios MongoDB |
| `hcm_knowledge` | 33 | Conhecimento HCM persistido; não comprova evidência produtiva física |

| Tipo/tópico | Quantidade | Primeiro timestamp | Último timestamp | Proveniência |
| --- | ---: | --- | --- | --- |
| `cpslai2/data` | 4.631 | 2026-10-25T18:43:06.939Z | 2026-12-16T21:30:26.022Z | 2.213 demo + 2.418 OPC UA |
| `cpslai2/status` | 2.213 | 2026-10-25T18:43:06.939Z | 2026-10-25T19:57:09.623Z | Demonstrativo sintético |
| `cpslai2/oee` | 2.213 | 2026-10-25T18:43:06.939Z | 2026-10-25T19:57:09.623Z | Demonstrativo sintético |
| `cpslai2/health` | 2.213 | 2026-10-25T18:43:06.939Z | 2026-10-25T19:57:09.623Z | Demonstrativo sintético |

Períodos identificáveis:

1. Demonstração sintética: 2026-10-25T18:43:06.939Z a 2026-10-25T19:57:09.623Z, aproximadamente 2,008 s entre amostras.
2. Telemetria OPC UA: 2026-12-16T20:49:53.641Z a 2026-12-16T21:30:26.022Z, aproximadamente 1 s entre snapshots.
3. Lacuna entre os períodos: 4.495.964.018 ms, cerca de 52 dias. Não representa necessariamente perda de comunicação do equipamento; representa ausência de registros nesta coleção.

Indicadores armazenados, todos sintéticos:

- OEE: 0,780669 a 0,879915;
- Availability: 0,950005 a 0,994051;
- Performance: 0,816034 a 0,947272;
- Quality: 0,962 a 0,979866;
- Health: constante em 92.

Os 2.044 itens cognitivos foram produzidos pelo modelo `cpslai2-cognitive-v1` exclusivamente com entrada declarada `SYNTHETIC`, `DEMONSTRATION_SYNTHETIC`, `physicalValidation=false`.

### 2.2 CPS-LAI-03 — `cpslai3_db`

| Coleção | Registros | Qualificação principal |
| --- | ---: | --- |
| `operational_records` | 4.181 | 1.205 físicos OPC UA; 2.976 demonstrativos/sintéticos |
| `cognitive_knowledge` | 578 | `SYNTHETIC`, `DEMONSTRATION_SYNTHETIC`, sem validação física |
| `ppu_events` | 8 | Eventos `PLUG/COMPLETED`, não eventos produtivos físicos |
| `hcm_episodes` | 0 | Sem episódios MongoDB |
| `hcm_knowledge` | 0 | Sem conhecimento HCM MongoDB |

| Tipo/tópico | Quantidade | Primeiro timestamp | Último timestamp | Proveniência |
| --- | ---: | --- | --- | --- |
| `cpslai3/data` | 1.949 | 2026-10-25T19:32:15.907Z | 2026-12-16T21:30:30.773Z | 744 demo + 1.205 OPC UA |
| `cpslai3/status` | 744 | 2026-10-25T19:32:15.907Z | 2026-10-25T19:57:09.985Z | Demonstrativo sintético |
| `cpslai3/oee` | 744 | 2026-10-25T19:32:15.907Z | 2026-10-25T19:57:09.985Z | Demonstrativo sintético |
| `cpslai3/health` | 744 | 2026-10-25T19:32:15.907Z | 2026-10-25T19:57:09.985Z | Demonstrativo sintético |

Períodos identificáveis:

1. Demonstração sintética: 2026-10-25T19:32:15.907Z a 2026-10-25T19:57:09.985Z, aproximadamente 2,011 s entre amostras.
2. Telemetria OPC UA: 2026-12-16T20:50:13.766Z a 2026-12-16T21:30:30.773Z, aproximadamente 2 s entre snapshots.
3. Lacuna entre os períodos: 4.495.983.781 ms, cerca de 52 dias, com a mesma limitação interpretativa do CPS-LAI-02.

Indicadores armazenados, todos sintéticos/demonstrativos:

- OEE: 0,804859 a 0,862500;
- Availability: 0,950000 a 0,985207;
- Performance: 0,848564 a 0,931579;
- Quality: 0,962667 a 0,975806;
- Health: constante em 92.

Os 578 itens cognitivos usam entrada declarada `SYNTHETIC`/`DEMONSTRATION_SYNTHETIC`; não sustentam validação cognitiva física.

## 3. Qualidade e proveniência dos dados físicos

### CPS-LAI-02

- `GCT_0`, `sys_man`, `sys_sup`, `sys_man2`, `sys_menu`, `man_step_0` e `man_step_1` aparecem em 2.418 snapshots.
- Todos foram armazenados como Boolean e qualidade `Good`.
- `GCT_0` foi marcado `PHYSICALLY_VALIDATED_INIT_MARKER`.
- `sys_man`, `sys_sup` e `sys_man2` foram marcados `PHYSICALLY_VALIDATED_MODE_MARKER`.
- `sys_menu`, `man_step_0` e `man_step_1` permanecem `PRELIMINARY_UNVALIDATED`.
- `sys_man` e `sys_sup` apresentam `true` e `false`; `sys_man2`, `man_step_0` e `man_step_1` permaneceram `false`; `sys_menu` apresentou ambos os valores.
- Os timestamps OPC UA internos de `sys_*` em amostra representativa apontam para 2014, enquanto `collectedAt` é 2026. Assim, o tempo confiável para análise histórica é o timestamp de aquisição local, não o `sourceTimestamp/serverTimestamp` legado.

### CPS-LAI-03

- `GCT_0`, `sys_man`, `sys_sup` e `sys_man2` aparecem em 1.205 snapshots.
- Todos foram armazenados como Boolean, qualidade `Good`, com `dataTypeNodeId=ns=0;i=1` nas amostras recentes.
- `GCT_0` foi marcado `PHYSICALLY_VALIDATED_INIT_MARKER`.
- Os três `sys_*` foram marcados `PHYSICALLY_VALIDATED_MODE_MARKER`.
- `sys_man` e `sys_sup` apresentam `true` e `false`; `sys_man2` permaneceu `false`.

Em ambos os CPS, foram observados estados derivados `MANUAL`, `AUTOMATIC` e um registro `UNKNOWN`. O agregado encontrou três transições de estado no conjunto de cada CPS. Isso qualifica a mudança de modo declarada pelo adapter, não a execução de uma operação produtiva.

## 4. AAS e correspondência com evidência observada

As AAS declaram Joining para CPS-LAI-02 e Sorting para CPS-LAI-03, interfaces MQTT/OPC UA, ciclo de vida, OEE, capacidades cognitivas e governança. As AAS também registram explicitamente que bindings físicos de processo aguardam confirmação.

### CPS-LAI-02

- AAS: Joining Station, PLC Siemens CPU 1512C-1 PN, endpoint declarado `opc.tcp://192.168.1.20:4840`.
- OperationMode: derivado dos marcadores `sys_man`, `sys_sup`, `sys_man2`; correspondência encontrada no MongoDB e no flow.
- `PieceAtEntry`, `PiecePositioned`, `PieceAtExit`, `JoiningReady`, `JoiningActive`, `JoiningCompleted`, `JoiningError`, `JoiningForce`, `JoiningPressure`, contagens e `ProcessingTimeMs`: declarados, mas com `OPCUA_NODEID_CONFIRMATION_REQUIRED` e sem registros históricos correspondentes.
- OEE AAS: `NO_PHYSICAL_DATA`, coerente com a proveniência sintética dos registros MongoDB.
- Não foram encontradas unidades qualificadas para força/pressão nos valores observados, pois essas variáveis não foram adquiridas.

### CPS-LAI-03

- AAS: Sorting Station, endpoint declarado `opc.tcp://192.168.1.30:4840`.
- OperationMode: correspondência encontrada entre AAS, flow e MongoDB para `GCT_0`, `sys_man`, `sys_sup`, `sys_man2`.
- `PieceAtEntry`, `PieceDetected`, `PieceClassified`, `PieceAtExit`, `SortingReady`, `SortingActive`, `SortingCompleted`, `SortingError`, `ClassificationResult`, `SortingDestination`, `SortingThreshold` e contagens: declarados, mas não ligados a NodeIds confirmados e sem registros históricos semanticamente correspondentes.
- Os valores técnicos/AAS são declarações do ativo, não medições históricas.

## 5. Análise dos flows Node-RED locais

Nenhuma instância Node-RED foi acessada. Somente JSON, funções e backups locais foram lidos.

### CPS-LAI-02

O adapter local contém sete tags Boolean read-only:

| Tag | NodeId | MongoDB | Interpretação |
| --- | --- | ---: | --- |
| `GCT_0` | `ns=3;s="GCT_0"` | 2.418 | Init marker validado |
| `sys_man` | `ns=3;s="sys_man"` | 2.418 | Manual mode marker validado |
| `sys_sup` | `ns=3;s="sys_sup"` | 2.418 | Automatic mode marker validado |
| `sys_man2` | `ns=3;s="sys_man2"` | 2.418 | Step-by-step marker validado, sem valor `true` observado |
| `sys_menu` | `ns=3;s="sys_menu"` | 2.418 | Endereçável, sem semântica produtiva confirmada |
| `man_step_0` | `ns=3;s="man_step_0"` | 2.418 | Endereçável, sem semântica produtiva confirmada |
| `man_step_1` | `ns=3;s="man_step_1"` | 2.418 | Endereçável, sem semântica produtiva confirmada |

O flow publica apenas `cpslai2/data` físico. Os registros históricos `status`, `oee` e `health` vieram da demonstração `NODE_RED_TEMP_DEMO`. Os campos `demonstrationCycleActive`, `demonstrationCompletedPulse`, `demonstrationAlarm` e `demonstrationProcess` são demonstrativos e não podem ser associados à operação real de junção.

### CPS-LAI-03

O adapter físico usa `GCT_0`, `sys_man`, `sys_sup` e `sys_man2`, com leitura read-only, validação de datatype/qualidade/freshness e publicação em `cpslai3/data`.

O flow sintético separado usa parâmetros como `plannedWindowMs=60000`, `idealCycleTimeMs=5000`, `syntheticPerformanceRatio=0.90` e `syntheticQualityRatio=0.98`. A própria implementação declara que Quality não é medida e que contagens experimentais são proxies. Esses valores não qualificam Sorting físico.

## 6. Matrizes de qualificação

### 6.1 CPS-LAI-02

| Variável | Significado/AAS | OPC UA | MQTT/histórico | Transições | Aplicabilidade | Limitação | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `GCT_0` | Inicialização | `ns=3;s="GCT_0"` | `cpslai2/data`, 2.418 | Somente `false` no período | Contexto de modo | Não representa junção | `PHYSICAL_EVIDENCE_CONFIRMED` |
| `sys_man` | Modo manual | `ns=3;s="sys_man"` | 2.418 | true/false | Contexto e segmentação temporal | Não é estado produtivo | `PHYSICAL_EVIDENCE_CONFIRMED` |
| `sys_sup` | Modo automático | `ns=3;s="sys_sup"` | 2.418 | true/false | Contexto e segmentação temporal | Não confirma ciclo | `PHYSICAL_EVIDENCE_CONFIRMED` |
| `sys_man2` | Step-by-step | `ns=3;s="sys_man2"` | 2.418 | Somente false | Evidência de ausência no período | Sem ativação observada | `HISTORICAL_EVIDENCE_AVAILABLE` |
| `sys_menu`, `man_step_0/1` | Hipóteses de interface/passos | NodeIds observados | 2.418 cada | `sys_menu` mudou; passos não | Descoberta/seleção futura | Sem semântica física validada | `SEMANTIC_MAPPING_UNCONFIRMED` |
| Piece arrival/position/exit | Processo Joining | Não ligado | Ausente | — | Nenhuma | Apenas declarado na AAS | `DECLARED_ONLY` |
| Joining ready/active/completed/error | Fases de junção | Não ligado | Ausente | — | Nenhuma | Apenas declarado na AAS | `DECLARED_ONLY` |
| Joining force/pressure | Variáveis de processo | Não ligado | Ausente | — | Nenhuma | Unidade e sensor não observados | `NOT_AVAILABLE` |
| Piece counts/processing time | Produção | Não ligado | Ausente | — | Nenhuma | Sem evento individualizado | `NOT_AVAILABLE` |
| OEE/Health | Indicadores | Sem fonte física | 2.213 cada | Variação OEE; Health=92 | Teste de software | Demonstração sintética | `SYNTHETIC_ONLY` |

### 6.2 CPS-LAI-03

| Variável | Significado/AAS | OPC UA | MQTT/histórico | Transições | Aplicabilidade | Limitação | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `GCT_0` | Inicialização | `ns=3;s="GCT_0"` | `cpslai3/data`, 1.205 | Somente false | Contexto de modo | Não representa Sorting | `PHYSICAL_EVIDENCE_CONFIRMED` |
| `sys_man` | Modo manual | `ns=3;s="sys_man"` | 1.205 | true/false | Contexto e segmentação | Não é estado produtivo | `PHYSICAL_EVIDENCE_CONFIRMED` |
| `sys_sup` | Modo automático | `ns=3;s="sys_sup"` | 1.205 | true/false | Contexto e segmentação | Não confirma ciclo | `PHYSICAL_EVIDENCE_CONFIRMED` |
| `sys_man2` | Step-by-step | `ns=3;s="sys_man2"` | 1.205 | Somente false | Evidência de ausência no período | Sem ativação observada | `HISTORICAL_EVIDENCE_AVAILABLE` |
| Arrival/detection/exit | Fluxo da peça | Não ligado | Ausente | — | Nenhuma | Apenas declarado na AAS | `DECLARED_ONLY` |
| Classification/result/destination | Decisão de Sorting | Não ligado | Ausente | — | Nenhuma | Sem resultado físico registrado | `DECLARED_ONLY` |
| Sorting ready/active/completed/error | Fases de Sorting | Não ligado | Ausente | — | Nenhuma | Sem sequência confirmada | `DECLARED_ONLY` |
| Sorting threshold | Parâmetro governável declarado | Não ligado | Ausente | — | Nenhuma | Governabilidade não prova atuação | `NOT_AVAILABLE` |
| Counts/processing time | Produção | Não ligado | Ausente | — | Nenhuma | Sem evento individualizado | `NOT_AVAILABLE` |
| OEE/Health | Indicadores | Sem fonte física qualificada | 744 cada | Variação OEE; Health=92 | Teste de software | Demonstração sintética/proxy | `SYNTHETIC_ONLY` |

## 7. Sequências produtivas identificáveis

### CPS-LAI-02

Não é possível identificar chegada, posicionamento, início, fases, conclusão ou saída da peça. É possível identificar somente períodos de modo manual/automático e mudanças entre esses modos. `demonstrationCompletedPulse` não pode ser promovido a conclusão física.

### CPS-LAI-03

Não é possível identificar chegada, característica, decisão, encaminhamento, conclusão ou saída. É possível identificar somente o modo operacional. Nenhuma sequência Sorting semanticamente sustentada foi encontrada.

## 8. Viabilidade cognitiva

### CPS-LAI-02

| Capacidade | Classificação | Fundamentação |
| --- | --- | --- |
| Physical Health | `PARTIALLY_SUPPORTED` | Freshness, qualidade OPC UA e consistência/exclusividade de marcadores podem ser avaliadas; saúde mecânica/processual não |
| Physical Learning | `PARTIALLY_SUPPORTED` | Pode aprender duração/distribuição de períodos de modo e estabilidade de comunicação; não o processo Joining |
| Physical Reasoning | `PARTIALLY_SUPPORTED` | Pode distinguir modo, evidência insuficiente e lacunas; não pode diagnosticar junção |
| Physical Prediction | `INSUFFICIENT_EVIDENCE` | Nenhum alvo produtivo semanticamente confirmado |
| Physical Recommendation | `REQUIRES_PHYSICAL_VALIDATION` | Somente recomendações informativas sobre aquisição/qualidade de evidência seriam sustentáveis |
| Historical Replay | `READY_FOR_HISTORICAL_VALIDATION` | Replay isolado de telemetria/mode markers; explicitamente não produtivo |

### CPS-LAI-03

| Capacidade | Classificação | Fundamentação |
| --- | --- | --- |
| Physical Health | `PARTIALLY_SUPPORTED` | Integridade da telemetria e exclusividade dos marcadores; não saúde de classificação |
| Physical Learning | `PARTIALLY_SUPPORTED` | Pode aprender períodos de modo/comunicação; não comportamento Sorting |
| Physical Reasoning | `PARTIALLY_SUPPORTED` | Pode avaliar transições de modo, freshness e perda de evidência |
| Physical Prediction | `INSUFFICIENT_EVIDENCE` | Nenhuma variável-alvo de classificação confirmada |
| Physical Recommendation | `REQUIRES_PHYSICAL_VALIDATION` | Nenhum ajuste de threshold pode ser recomendado com os dados atuais |
| Historical Replay | `READY_FOR_HISTORICAL_VALIDATION` | Replay isolado dos quatro marcadores de modo, sem inferir produção |

Possíveis alvos preditivos físicos: **nenhum neste estágio**. Duração do modo `AUTOMATIC` poderia ser analisada descritivamente, mas não deve ser apresentada como duração de ciclo ou alvo produtivo.

## 9. Cenários sintéticos necessários

Os seguintes cenários podem ser definidos como `SYNTHETIC_TEST`, sem criação de episódios HCM reais:

1. Operação normal: sequência coerente de evidências sintéticas dentro de um perfil de CPS.
2. Inatividade: modo válido sem eventos produtivos, sem declarar parada física comprovada.
3. Perda de comunicação: interrupção explícita de timestamps/freshness.
4. Evidência insuficiente: janela abaixo do mínimo ou proveniência indeterminada.
5. Desvio estatístico: mudança controlada em uma variável sintética qualificada.
6. Persistência de desvios: múltiplas janelas distintas com o mesmo padrão.
7. Solicitação de avaliação humana: recomendação informativa sintética, sem autorização operacional.
8. Conflito de marcadores: dois modos simultaneamente ativos.
9. Timestamp OPC UA legado: aquisição atual com timestamp de origem incompatível, preservando ambos.

## 10. Implementações remotas objetivamente viáveis

Sem nova coleta presencial, é possível:

1. Construir um snapshot imutável e isolado dos registros `source=OPC_UA` de 16/12/2026.
2. Implementar um adapter de Historical Replay restrito a marcadores de modo, usando `collectedAt/acquisitionReceivedAt` como tempo confiável e preservando timestamps OPC UA originais.
3. Validar freshness, deduplicação, ordenação, gaps, exclusividade dos modos e separação entre `UNKNOWN`, `MANUAL` e `AUTOMATIC`.
4. Produzir Learning/Reasoning sobre comunicação e modo operacional, com nomes explícitos que impeçam interpretação como conhecimento do processo Joining/Sorting.
5. Testar os cenários sintéticos isolados da arquitetura cognitiva generalizada.

Não é sustentado remotamente:

- implementar Health mecânico/processual;
- aprender ciclos produtivos;
- prever duração, qualidade ou resultado de Joining/Sorting;
- recomendar força, pressão ou threshold;
- avaliar efetividade operacional;
- promover os resultados para HCM operacional.

## 11. Recomendação para a próxima implementação

Implementar primeiro um **Mode and Communication Historical Replay V1** para o CPS-LAI-02, usando exclusivamente os 2.418 snapshots físicos de 16/12/2026. O replay deve:

- permanecer experimental e isolado;
- filtrar `source=OPC_UA`;
- preservar `Good`, datatype, NodeId e todos os timestamps;
- ordenar pelo timestamp local de aquisição;
- tratar timestamps OPC UA de 2014 como metadado legado, não como tempo do experimento;
- avaliar apenas comunicação, freshness, exclusividade e transições de modo;
- declarar explicitamente `PRODUCTIVE_SEQUENCE_NOT_AVAILABLE`;
- não produzir Prediction física ou recomendação de atuação;
- não persistir na HCM real.

Depois, repetir o mesmo adapter para o CPS-LAI-03. Uma coleta presencial continua necessária apenas para avançar da cognição de modo/comunicação para cognição do processo produtivo.

## 12. Rastreabilidade metodológica

Fontes verificadas:

- bancos `cpslai2_db` e `cpslai3_db` por agregações MongoDB de leitura;
- AAS revisadas em `cps-defs/`;
- field mappings em `node-red/lai/config/`;
- flows, backups e funções locais em `node-red/lai/flows/` e `node-red/lai/functions/`;
- contratos de persistência em `services/cps-lai-02-mongodb/` e `services/cps-lai-03-mongodb/`.

Não foram usadas informações futuras para reconstruir decisões anteriores, nem dados atuais para preencher lacunas históricas.
