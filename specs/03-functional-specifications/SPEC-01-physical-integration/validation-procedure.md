# SPEC-01 — Procedimento de validação presencial no LAI

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Etapa:** SDD-03.1 — Functional Specifications  
**Data:** 2026-12-15  
**Execução:** não realizada; todos os experimentos estão `NOT_EXECUTED`

## 1. Regras operacionais

Este roteiro somente prepara execução futura pelo pesquisador/equipe autorizada no LAI. Antes de cada ação, aplicar segurança do laboratório, registrar autorização e confirmar `READ_ONLY`. Não alterar CLP, AAS, mapping oficial, flow, broker ou serviço para “fazer passar” um critério. Interromper diante de risco, identidade ambígua, escrita habilitada ou configuração não aprovada.

Estados: `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`. Evidência histórica qualificada pode ser reaproveitada por decisão explícita do pesquisador e permanece separada da evidência prospectiva; seu reaproveitamento não dispensa confirmar as condições atuais de segurança, deployment, identidade, AAS/mapping carregados e `READ_ONLY`.

## 2. Catálogo de experimentos

| ID | Etapa | Escopo | Critérios principais | Estado inicial |
| --- | --- | --- | --- | --- |
| EXP-01-001 | A | Preparação, segurança e perfil de deployment | AC-01-001, 003, 006 | NOT_EXECUTED |
| EXP-01-002 | B | Recuperação/qualificação histórica CPS-LAI-01 | AC-01-002, 005, 008, 020 | NOT_EXECUTED |
| EXP-01-003 | B | OPC UA e bindings CPS-LAI-01 | AC-01-002–007 | NOT_EXECUTED |
| EXP-01-004 | B | MQTT → ACSM CPS-LAI-01 | AC-01-008–011, 017 | NOT_EXECUTED |
| EXP-01-005 | B | Persistência CPS-LAI-01, quando incluída | AC-01-012 | NOT_EXECUTED |
| EXP-01-006 | C | OPC UA/discovery read-only CPS-LAI-02 | AC-01-002–006, 015 | NOT_EXECUTED |
| EXP-01-007 | C | Contrato, MQTT e ACSM CPS-LAI-02 | AC-01-007–011, 017 | NOT_EXECUTED |
| EXP-01-008 | D | OPC UA/discovery read-only CPS-LAI-03 | AC-01-002–006, 015 | NOT_EXECUTED |
| EXP-01-009 | D | Contrato, MQTT e ACSM CPS-LAI-03 | AC-01-007–011, 017 | NOT_EXECUTED |
| EXP-01-010 | B–D | Perda e restabelecimento por CPS | AC-01-013, 014, 016 | NOT_EXECUTED |
| EXP-01-011 | E | Integração de um CPS | AC-01-017 | NOT_EXECUTED |
| EXP-01-012 | E | Integração incremental de dois CPS | AC-01-018, 021 | NOT_EXECUTED |
| EXP-01-013 | E | Integração incremental de três CPS | AC-01-019, 021 | NOT_EXECUTED |
| EXP-01-014 | F | Consolidação e decisão do pesquisador | AC-01-020 e resultados anteriores | NOT_EXECUTED |

## 3. Etapa A — Preparação

### EXP-01-001 — Preparar ambiente

1. Registrar data/hora, responsáveis, branch/commit ou pacote, versões de Node.js/Node-RED/flows, ACSM e serviços.
2. Registrar AAS oficial ativa, versão/revisão e integridade para cada CPS planejado.
3. Identificar fisicamente os três CLPs e confirmar que correspondem aos IPs/endpoints documentados; divergência bloqueia o CPS afetado.
4. Registrar rede/sub-rede, host experimental, sincronização/qualificação dos relógios e política OPC UA, sem registrar credenciais.
5. Escolher explicitamente o perfil: broker/WS Compose `1883/9001` ou Windows LAI `1885/9003`; não misturar perfis sem justificativa.
6. Confirmar instância Node-RED (`1881` e, se aprovado, browse isolado `1882`), flows carregados e mappings efetivos.
7. Confirmar ACSM `3000`, backend MQTT e, se aplicável, MongoDB `27017`, persistência `3011` e query APIs `3101`–`3103`.
8. Verificar que não há segunda instância concorrente e que Data Space, Sidecar, Cloudflare, MES e cognição não são pré-condições.
9. Confirmar `READ_ONLY`, `WriteEnabled=false`/equivalente e `ALLOW_OPCUA_WRITES=false`; qualquer ambiguidade resulta em `BLOCKED`.
10. Registrar condições iniciais, serviços já ativos e limitações. Inicialização/parada só ocorrerá por responsável autorizado e não por este documento.

## 4. Etapa B — CPS-LAI-01

### EXP-01-002 — Recuperar evidências históricas

1. Solicitar ao pesquisador registros originais de OPC UA, Node-RED/MQTT, dados físicos, OEE e persistência.
2. Identificar data, versão, AAS/mapping, equipamento, procedimento, origem dos dados e limitações.
3. Classificar cada evidência como retrospectiva, sem misturá-la aos resultados novos.
4. Decidir, por critério, se a evidência é suficiente. Somente o pesquisador pode dispensar repetição.
5. Manter como pendente qualquer mapping sem registro original recuperável, ainda que esteja documentado na AAS.
6. Mesmo quando houver reaproveitamento, confirmar presencialmente as condições atuais de segurança, perfil de deployment, identidade, versão da AAS/mapping e bloqueio de escrita.

### EXP-01-003 — Confirmar OPC UA e bindings

1. Confirmar identidade/endereço do CLP e endpoint `opc.tcp://192.168.1.10:4840`.
2. Usar o adapter/flow aprovado em modo read-only.
3. Ler, um a um, apenas os NodeIds documentados como READ: `G1BG1–3`, `C2BG1–2` e outros somente após autorização.
4. Registrar NodeId solicitado/retornado, tipo, valor, StatusCode, source/server/received timestamps e comportamento físico observado por responsável do laboratório.
5. Verificar a lógica reversa documentada de `PieceAtExit` sem inferir significado apenas pelo nome.
6. Tratar `C2BG3`, `SF5`, `xMEnAuto`, `xMStartProcess`, `xMProcessBusy` e `ALARMS` conforme sua pendência semântica/documental.
7. Não usar contadores/endereço de memória como binding OPC UA até confirmar NodeId/tipo.
8. Registrar mappings confirmados e remanescentes; não editar a AAS ou mapping durante o experimento.

### EXP-01-004 — Verificar MQTT e ACSM

1. Observar a amostra confirmada sendo normalizada no contrato CPS.
2. Confirmar categoria `PHYSICAL_MEASURED` e metadados; informação derivada deve ter categoria própria.
3. Observar publicação `cpslai1/data`/`sensordata`, `status` e `health` aplicáveis; `oee` somente com origem/fórmula qualificadas.
4. Correlacionar a mensagem com recepção/read model ACSM e verificar que não altera outro CPS.
5. Comparar estado físico, integração do CPS e estado lógico ACSM; registrar divergências legítimas.
6. Confirmar origem dos campos utilizados por Health/OEE; valor default/sintético não pode ser rotulado físico.

### EXP-01-005 — Verificar persistência opcional

1. Executar somente se `3011`/Mongo/query `3101` integrarem o perfil aprovado.
2. Correlacionar uma mensagem válida com o registro persistido e consulta read-only.
3. Verificar identidade, tópicos, timestamps, qualidade, deduplicação/proveniência e classificação do dado.
4. Se a persistência não integrar o cenário básico, registrar `NOT_APPLICABLE`, não `PASS`; essa exclusão não elimina sua validação em especificação ou sessão posterior aprovada.

Evitar repetição dos EXP-01-003–005 quando a evidência histórica correspondente for considerada suficiente pelo pesquisador para o critério específico; a decisão e a limitação devem ficar explícitas.

## 5. Etapa C — CPS-LAI-02

### EXP-01-006 — Confirmar conectividade e tags

1. Confirmar endpoint `opc.tcp://192.168.1.20:4840`, identidade e modo read-only.
2. Confirmar estruturas/namespaces e os marcadores históricos `sys_man`, `sys_sup`, `sys_man2` sem assumir que continuam válidos.
3. Se necessário e aprovado, executar browse/read-only controlado para campos de processo; nunca escrever ou acionar a estação.
4. Para cada candidato, registrar BrowseName/tag, NodeId, tipo, unidade, acesso, qualidade e evidência física supervisionada.
5. Reconciliar `OperatingMode` Int32 documentado no mapping com os três marcadores antes de utilizá-lo semanticamente.
6. Campos não confirmados permanecem `FIELD_CONFIRMATION_REQUIRED`/`UNBOUND`.

### EXP-01-007 — Associar contratos e verificar fluxo

1. Associar somente bindings confirmados aos campos `OperationalData`/Status/Health.
2. Observar transformação e `cpslai2/data`; confirmar quaisquer outros tópicos antes de incluí-los.
3. Verificar identidade, timestamps, qualidade, classificação de origem e recepção ACSM.
4. Registrar lacunas de Health/OEE; não usar flows sintéticos como evidência física.
5. Se persistência `cpslai2_db`/`3102` for aprovada, aplicar AC-01-012; caso contrário, `NOT_APPLICABLE`, preservando sua validação para especificação ou sessão posterior.

## 6. Etapa D — CPS-LAI-03

### EXP-01-008 — Confirmar conectividade e tags

1. Confirmar endpoint `opc.tcp://192.168.1.30:4840`, identidade e modo read-only.
2. Revalidar `ns=3;s=OperatingMode`, tipo Int32 e qualidade; não atribuir significado definitivo ao valor sem validação semântica.
3. Usar browse isolado/read-only apenas quando aprovado. Candidatas `B1BG1`, `B1BG3`, `G1BG3`, `G1MB1–3` permanecem sem significado físico até observação supervisionada.
4. Registrar todos os atributos do binding e evidência física; não inferir presença/classificação/conclusão por nome ou mudança isolada.
5. Manter campos de processo `UNBOUND` até confirmação.

### EXP-01-009 — Associar contratos e verificar fluxo

1. Associar somente bindings confirmados ao contrato.
2. Observar `cpslai3/data` e tópicos físicos efetivamente aprovados; excluir `experimental-metrics`, sintéticos e lifecycle como prova de medição física.
3. Verificar recepção ACSM, isolamento, timestamps e proveniência.
4. Registrar lacunas de Status/Health/OEE e, se aprovada, persistência `cpslai3_db`/`3103`; quando excluída do cenário básico, a persistência permanece pendente para especificação ou sessão posterior.

## 7. Etapa transversal de falha

### EXP-01-010 — Perda e restabelecimento

Executar separadamente por CPS e somente com método aprovado que não comprometa o CLP. Interrupção OPC UA e interrupção MQTT são subcenários distintos e não devem ser agregados:

1. Registrar estado nominal.
2. No subcenário OPC UA, produzir ou aguardar interrupção segura entre adapter e endpoint, mantendo o estado MQTT documentado; registrar efeitos na aquisição, publicação, ACSM e persistência.
3. Restaurar OPC UA pelo responsável autorizado e registrar sessão restabelecida e primeira amostra física válida.
4. No subcenário MQTT, produzir ou aguardar interrupção segura entre publisher/broker/consumer, mantendo o estado OPC UA documentado; registrar efeitos na publicação, recepção ACSM e persistência.
5. Restaurar MQTT pelo responsável autorizado e registrar reconexão e primeira mensagem recebida.
6. Em ambos, observar último timestamp, stale/indisponível, ausência de valores fabricados e distinção entre falha de aquisição, transporte, recepção e persistência.
7. Registrar separadamente duração, perdas conhecidas, estimadas ou indetermináveis e restabelecimento; não presumir replay/recuperação.

## 8. Etapa E — Integração incremental

### EXP-01-011 — Um CPS

Selecionar qualquer CPS apto; executar seu fluxo ponta a ponta e registrar recursos, tópicos, estado e dependências. A aprovação é individual.

### EXP-01-012 — Dois CPS

Com um CPS estável, integrar o segundo. Comparar antes/durante/depois: sessões OPC UA, Node-RED, tópicos, payloads, read model, uso de recursos, atrasos, perdas e indisponibilidades. Verificar ausência de mistura e registrar qualquer impacto no primeiro. Em ambiente isolado ou controlado, sem atuação física, submeter uma mensagem de teste com conflito deliberado entre tópico e `cpsId`; confirmar rejeição/isolamento e ausência de sobrescrita do outro CPS, conforme AC-01-021. Não usar mensagem física nem tópico operacional sem autorização.

### EXP-01-013 — Três CPS

Repetir com o terceiro somente se os três estiverem individualmente aptos. Registrar isolamento de identidades, endpoints, mappings, tópicos, dados, estados e dependências. Falha de um não deve ser ocultada pelo estado dos outros. Em ambiente isolado ou controlado e sem atuação física, repetir o cenário de conflito entre tópico e `cpsId` para identidades distintas das usadas no EXP-01-012, verificando rejeição/isolamento e integridade dos três estados. O resultado vale apenas para este arranjo de três CPS e não demonstra escalabilidade industrial.

## 9. Etapa F — Consolidação

### EXP-01-014 — Consolidar resultados

1. Reunir resultados prospectivos sem misturar evidência histórica.
2. Atribuir estado a cada experimento e critério por CPS.
3. Distinguir funcionamento observado, atendimento a critério/requisito, melhoria comparativa e avaliação de hipótese; esta SPEC não conclui as duas últimas.
4. Registrar desvios, lacunas impeditivas/não impeditivas e dados indisponíveis.
5. Submeter ao pesquisador, única autoridade para aceitar, rejeitar, solicitar repetição ou qualificar evidência histórica.

## 10. Registro obrigatório por experimento

| Campo | Conteúdo |
| --- | --- |
| Identificador/estado | `EXP-01-NNN`; `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED` ou `NOT_APPLICABLE` |
| Escopo | CPS, ativo, CLP e componente avaliado |
| Tempo | Data/hora, timezone e qualificação dos relógios |
| Versões | Protótipo/commit, AAS ID/versão/revisão/hash, mapping, flow, adapter e serviços |
| Configuração | Rede/endpoint/portas/perfil sem credenciais; flags read-only |
| Critérios | `AC-01-NNN` relacionados |
| Procedimento | Passos realmente realizados e operador responsável |
| Resultado | Observação bruta e interpretação separadas |
| Evidência | Logs, payloads sanitizados, consultas, capturas e caminhos/IDs dos artefatos |
| Proveniência | real/simulado/sintético e atual/histórico/reexecutado; medido/derivado/calculado/default/indisponível |
| Desvios/limites | Falhas, perdas, alterações do plano, dados ausentes e validade do resultado |
| Decisão | Pesquisador, data e justificativa |

Todos os registros permanecem `NOT_EXECUTED` até execução presencial autorizada. Nenhum resultado ou evidência é criado por esta especificação.
