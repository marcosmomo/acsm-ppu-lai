# SPEC-05 — Procedimento de validação

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Decisões registradas:** DEC-SPEC05-001 a DEC-SPEC05-007.  
**Estado de todos os experimentos:** NOT_EXECUTED.  
**Segurança:** nenhum procedimento autoriza ativar serviço, executar análise offline, inserir episódio/conhecimento, transicionar PPU, acessar executor operacional ou realizar operação federada.

A aprovação documental não constitui validação experimental, autorização de execução ou confirmação de hipóteses. Próxima especificação: **SPEC-06 — Unplug e reintegração** (não iniciada).

## Regras de execução e registro

Estes procedimentos são planos, não resultados. Cenários mutáveis exigem autorização específica e isolamento comprovado. Evidências históricas só podem ser reutilizadas se qualificadas por origem, versão, contexto, aplicabilidade e integridade. Fixtures podem exercitar mecanismo existente, mas não substituir capacidade ausente por resultado fabricado. Marcar `BLOCKED` se faltar pré-condição/mecanismo. Preservar READ_ONLY, gates da SPEC-03 e escopo federado da SPEC-07.

Em execução futura registrar ID, critérios, CPS/nível, ambiente/versão, ciclo/governança, fontes e qualificação dos dados, estado das memórias antes/depois, entradas/saídas, episódios, conhecimento recuperado/usado, ator/decisão/autorização, execução efetiva (quando houver), feedback, evidências, timestamps, desvios, limitações e decisão do pesquisador. Estados: `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`.

## A — Preparação

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-05-001 | Registrar versões, ambiente autorizado/isolado, CPS, ciclos, perfis, serviços configurados sem iniciá-los, fontes e estado inicial HCM. | AC-05-001/002/010/030 | NOT_EXECUTED |
| EXP-05-002 | Verificar documentalmente owner `frontend`/`backend`, rotas e persistências; avaliar risco de ingestão duplicada sem alterar configuração. | AC-05-011/012/021 | NOT_EXECUTED |

## B — Análise cognitiva local

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-05-003 | Localizar/qualificar, se acessível, artefato original relacionado ao relato histórico de 11.109 registros (7.734 completos, 3.375 parciais; 12–14/10/2026); registrar separadamente números relatados e evidência recuperada. Não atribuir PASS nem executar `offlineExperiment.mjs`. | AC-05-002/003/004/006/007 | NOT_EXECUTED |
| EXP-05-004 | Em futura execução autorizada, avaliar análise temporal CPS-LAI-01 com dados qualificados; observar saídas e evidências, distinguindo geração de predição da avaliação de sua qualidade. Serviço permanece desativado. | AC-05-003/004/006/007/008 | NOT_EXECUTED |
| EXP-05-005 | Distinguir regra, indicador, análise estatística, detecção de padrão, aprendizagem (aquisição/atualização de conhecimento) e raciocínio; avaliar predição contra referência qualificada, sem generalizar a CPS-LAI-02/03. | AC-05-004/005/006/007 | NOT_EXECUTED |

## C — HCM local por CPS

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-05-006 | Verificar individualmente no CPS-LAI-01 autoridade, persistência, recuperação contextual local, reutilização e compartilhamento seletivo; registrar evidência por dimensão. | AC-05-013 | NOT_EXECUTED |
| EXP-05-007 | Verificar individualmente no CPS-LAI-02 autoridade, persistência, recuperação contextual local, reutilização e compartilhamento seletivo; registrar evidência por dimensão. | AC-05-013 | NOT_EXECUTED |
| EXP-05-008 | Verificar individualmente no CPS-LAI-03 autoridade, persistência, recuperação contextual local, reutilização e compartilhamento seletivo; registrar evidência por dimensão. | AC-05-013 | NOT_EXECUTED |

## D — HCM sistêmica e contribuição humana

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-05-009 | Consultar episódio sistêmico e verificar identidade, contexto, estado, proveniência, campos ausentes e consistência. | AC-05-011/012/014 | NOT_EXECUTED |
| EXP-05-010 | Definir previamente contexto, critérios de pertinência e evidências esperadas; então avaliar recuperação e registrar decisão de pertinência, referências e proveniência. | AC-05-015/016/028 | NOT_EXECUTED |
| EXP-05-011 | Em isolamento, verificar deduplicação preservando ocorrências, identidades, referências e proveniência aplicáveis; confrontar histórico antes/depois sem apagar origem distinta. | AC-05-017 | NOT_EXECUTED |
| EXP-05-012 | Distinguir autoria/origem de conhecimento, observação, recomendação, aprovação, decisão e feedback humanos; testar recuperação e uso separadamente, sem contar toda contribuição como intervenção operacional. | AC-05-019/020/027 | NOT_EXECUTED |

## E — Reutilização de experiência

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-05-013 | Definir dois episódios qualificados; estabelecer pertinência prévia e verificar experiência produzida/recuperada no segundo contexto, distinguindo apresentação de reutilização. | AC-05-015/018 | NOT_EXECUTED |
| EXP-05-014 | Demonstrar contribuição observável da experiência recuperada no segundo episódio (fundamentar, reforçar, alterar, reduzir incerteza ou descartar alternativa), rastreando-a à análise/raciocínio/decisão governada; não exigir mudança da decisão. | AC-05-009/010/018/027 | NOT_EXECUTED |
| EXP-05-015 | Em isolamento, avaliar conhecimento inaplicável, obsoleto, conflitante ou insuficiente; verificar que não influencia silenciosamente recomendação. | AC-05-028/029 | NOT_EXECUTED |

## F — Compartilhamento bidirecional

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-05-016 | Verificar CPS→ACSM e registrar separadamente seleção/disponibilização, transferência, recepção, recuperação e uso, com identidade, episódio, autorização e proveniência. | AC-05-021/023 | NOT_EXECUTED |
| EXP-05-017 | Verificar ACSM→CPS distinguindo disponibilização, transferência, recepção, recuperação local e utilização pelo destino, se houver mecanismo autorizado. | AC-05-022/023 | NOT_EXECUTED |
| EXP-05-018 | Avaliar correlação sistêmica e contribuição cognitiva identificável de pelo menos dois CPS, além da agregação de telemetria; registrar cada fonte e sua influência analítica. | AC-05-016/024 | NOT_EXECUTED |

## G — Cognição governada, Evolution e falhas

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-05-019 | Em fixture/isolamento sem executor físico, acompanhar análise→recomendação→decisão→autorização e bloqueio de recomendação não autorizada. | AC-05-008/009/010/029 | NOT_EXECUTED |
| EXP-05-020 | Em cenário alinhado à SPEC-04, avaliar uso de experiência na interpretação/impacto/recomendação de mudança; não executar Evolution. | AC-05-025/026 | NOT_EXECUTED |
| EXP-05-021 | Em isolamento, examinar recuperação/persistência falha, conflito, duplicidade e feedback ausente; distinguir detecção, registro, tratamento e recuperação demonstrada; consolidar os resultados e limitações do conjunto experimental. | AC-05-012/017/027/028/030 | NOT_EXECUTED |

## Consolidação e níveis auxiliares

EXP-05-003/004 dependem de dados históricos qualificados e, para execução, habilitação autorizada; EXP-05-006 a 008 dependem de mecanismos independentes de HCM local ainda não demonstrados; EXP-05-017 depende do fluxo ACSM→CPS. Não atribuir resultado pela existência de código. A SPEC-08 definirá protocolo transversal, métricas, denominadores, comparação equivalente, sincronização temporal e tratamento estatístico.

Ao final, consolidar resultados por experimento, critério, CPS e nível auxiliar, relacionando evidências, falhas, dados incompletos, limitações e decisão do pesquisador. Avaliar separadamente os níveis: (1) análise/reconhecimento de padrões; (2) aprendizagem/raciocínio fundamentados; (3) memória/reutilização; (4) autogerenciamento cognitivo distribuído e governado. Nível superior não decorre de inferior. Registrar limitações sem substituir mecanismo ausente por intervenção manual ou fixture apresentada como autonomia.
