# SPEC-06 — Procedimento de validação

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Decisões registradas:** DEC-SPEC06-001 a DEC-SPEC06-007.  
**Estado de todos os experimentos:** NOT_EXECUTED.  
**Segurança:** este roteiro não autoriza Unplug, Plug, Play, Stop, Maintenance, Return, desconexão física, alteração de persistência operacional ou operação federada. Execução futura depende de autorização específica, ambiente isolado e gates de segurança aprovados.

A aprovação documental não constitui validação experimental, autorização operacional ou confirmação de hipóteses. Próxima especificação: **SPEC-07 — Data Space, Sidecar e MES** (não iniciada).

## Regras e registro

Aplicar por CPS conforme cenário, sem extrapolar entre CPS-LAI-01/02/03. Cenários com mutação só em ambiente isolado autorizado; consultas read-only não exigem conectividade física se não pertinente. Não usar dados operacionais como ambiente descartável, nem remover ciclos/identidades para produzir resultado. Evidência histórica só é reaproveitada após qualificação. Se mecanismo obrigatório faltar, registrar `BLOCKED`, sem simular PASS.

Para cada experimento registrar: ID, critérios, CPS/ativo e identidade, ambiente/versões, AAS, ciclo/perfil/governança, estado MS/DS aplicável, projeções/HCM antes e depois, solicitante/ator, motivo/tipo, decisão, autorização, eventos/outbox/MQTT, confirmações/ACK existentes, timestamps, persistência, falhas, recuperação, evidências, limitações e decisão do pesquisador. Estados: `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`.

## A — Preparação

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-06-001 | Registrar versões, ambiente, CPS, ciclos/perfis, AAS, estados físicos e lógicos disponíveis, projeções, HCM e condições iniciais; confirmar consulta versus mutação e autorização. | AC-06-002/006/011/016/017/029 | NOT_EXECUTED |

## B — Distinção de operações

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-06-002 | Verificar especialmente a possível divergência no CPSContext entre motivo Maintenance e projeção de fase `unplug`; confrontar operação solicitada, transição confirmada, estado persistido e projeção. Distinguir Stop, Return e perda de comunicação. | AC-06-001/026/029 | NOT_EXECUTED |

## C — Retirada governada

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-06-003 | Em ambiente isolado, registrar solicitante original distinto do publicador técnico; verificar identidade/ciclo, autorização específica, decisão e avaliação de impacto sem executar a transição. | AC-06-002/003/004/005/006 | NOT_EXECUTED |
| EXP-06-004 | Em ambiente isolado, avaliar transição lógica confirmada por autoridade designada; registrar nível de confirmação e não confundir `BACKEND_ACCEPTED` com publicação ou confirmação física. | AC-06-007/008 | NOT_EXECUTED |
| EXP-06-005 | Verificar fechamento/transição final persistida do ciclo e efeitos sobre perfil/autorizações, distinguindo solicitação, transição e fechamento. | AC-06-009/010 | NOT_EXECUTED |

## D — Encerramento de ciclo e projeções

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-06-006 | Verificar evento/outbox criado e tentativa de publicação, sem equiparar resultado a fechamento persistido nem a entrega. | AC-06-009/012 | NOT_EXECUTED |
| EXP-06-007 | Verificar recepção/ACK de aplicação disponível, atualização sistêmica da projeção e estado final; registrar separadamente cada etapa e eventual ausência de confirmação. | AC-06-011/012/016 | NOT_EXECUTED |
| EXP-06-008 | Em ambiente controlado, após abertura de novo ciclo, enviar mensagem/snapshot atrasado e solicitação repetida do ciclo anterior; verificar que não reabre nem afeta o ciclo novo. | AC-06-011/025 | NOT_EXECUTED |
| EXP-06-009 | Verificar autorizações e ações pendentes, invalidação de autorização ligada ao ciclo encerrado e tratamento explícito, sem usar executor operacional. | AC-06-010/023/029 | NOT_EXECUTED |

## E — Preservação AAS/HCM

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-06-010 | Após retirada lógica, verificar persistência e recuperação de identidade, referências/versionamento AAS, ciclos/eventos, decisões, proveniência e feedback; não excluir dados. | AC-06-015/016 | NOT_EXECUTED |
| EXP-06-011 | Verificar preservação/autoridade HCM local e compartilhamento seletivo com ACSM; distinguir retenção, referências autorizadas, projeção e cópia, sem exigir transferência integral. | AC-06-017/024 | NOT_EXECUTED |

## F — Impacto e substituição

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-06-012 | Avaliar retirada de cada CPS aplicável: capacidades/serviços/dependências e impactos; admitir conclusão fundamentada de ausência de impacto relevante. | AC-06-004/005 | NOT_EXECUTED |
| EXP-06-013 | Em ambiente isolado, comparar substituto com necessidade aprovada na SPEC-02; registrar nível da avaliação e `COMPATIBLE`, `INCOMPATIBLE` ou `INDETERMINATE`, sem inferir admissão/Play. | AC-06-018 | NOT_EXECUTED |
| EXP-06-014 | Avaliar sequência de retirada e novo Plug/admissão do substituto com identidade/ciclo/perfil próprios; distinguir compatibilidade, admissão e participação governada em Play. Não herdar autorização nem alegar participação sem gate. | AC-06-019/023/029 | NOT_EXECUTED |

## G — Reintegração do mesmo CPS

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-06-015 | Em ambiente isolado, resolver identidade/AAS do mesmo CPS, verificar alterações durante ausência e registrar novo Plug/ciclo distinto, mantendo vínculo ao ciclo anterior. | AC-06-020/021/022 | NOT_EXECUTED |
| EXP-06-016 | Verificar novo perfil/governança, aprovação e gate de Play separadamente; comprovar ausência de herança de autorização e distinguir conclusão do Plug de retorno à participação em Play. | AC-06-022/023 | NOT_EXECUTED |
| EXP-06-017 | Avaliar recuperação governada de experiência anterior para apoiar novo Plug/decisão e distinguir histórico de autorização. | AC-06-024 | NOT_EXECUTED |

## H — Falhas, MS/DS e reconciliação

| ID | Procedimento | Critérios | Estado |
|---|---|---|---|
| EXP-06-018 | Em ambiente isolado, simular falha antes de fechamento confirmado: confirmação ausente/tardia, perda de comunicação ou divergência; distinguir detecção, registro e tratamento sem inferir conclusão. | AC-06-002/026/027 | NOT_EXECUTED |
| EXP-06-019 | Avaliar falha após fechamento: publicação parcial, projeção divergente, retry e reconciliação; distinguir estado persistido, recepção e recuperação demonstrada sem alterar stores operacionais. | AC-06-009/011/012/016/025/027 | NOT_EXECUTED |
| EXP-06-020 | Verificar separadamente composição/retirada MS e referências DS (recursos publicados, contratos ou acessos) apenas por consulta/documentação; consolidar também rastreabilidade/métricas do conjunto conforme AC-06-030; nenhuma operação federada. | AC-06-028/030 | NOT_EXECUTED |

## I — Consolidação

Consolidar explicitamente os resultados de EXP-06-001 a EXP-06-020: cobertura de AC-06-030, critérios por CPS/cenário, estados antes/depois, tentativas falhas/incompletas, eventos de origem/conclusão, decisões/atores, tempos/denominadores candidatos, evidências qualificadas, limitações e decisão do pesquisador. Distinguir execução lógica, fechamento confirmado, publicação, recepção, atualização sistêmica e eventual confirmação física (não exigida para provar retirada lógica). Para H4, manter tempos de integração/Plug, retirada, substituição, reintegração e retorno governado a Play separados, com eventos equivalentes; comparação e protocolo ficam para SPEC-08. H1/H2/H3/H5/H6/H7 só se aplicam conforme pertinência científica; nenhuma hipótese está confirmada. Todos os 20 experimentos permanecem `NOT_EXECUTED` até execução futura aprovada.
