# SPEC-08 — Procedimento de validação científica e técnica

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Estado inicial dos novos experimentos:** NOT_EXECUTED.

Este documento especifica roteiro futuro. Nenhum EXP foi executado. Os 133 experimentos de SPEC-01 a SPEC-07 e seus estados permanecem inalterados. Não iniciar serviços, conectar a bancos/brokers/CLPs, consultar Data Space ou alterar/inserir/excluir registros.

## A — Preparação

Para cada execução futura registrar protocolo aprovado, ID/versão, ambiente, data, CPS, store/domínio, AAS, dependências, dados/fontes, configuração sanitizada, relógios, política/governança, janela, unidade experimental, critérios AC/REQ/H, denominadores e evidências. Verificar autorização e backups/isolamento adequados definidos pelo pesquisador; dados operacionais reais não são fixtures descartáveis. **EXP-08-001** inventaria versões, stores, serviços/configurações e fronteiras de autoridade, sem conexão. AC-08-001/002/023/028. **NOT_EXECUTED**.

## B — Persistência e integridade

| EXP | Procedimento futuro (não executar agora) | Critérios / hipótese | Estado |
|---|---|---|---|
| EXP-08-002 | Em evidências aprovadas, identificar owner e autoridade de registros por domínio CPS/ACSM, sem assumir fonte única. | AC-08-001/002; PER-001/002 | NOT_EXECUTED |
| EXP-08-003 | Recuperar histórico autorizado por API/store; reconstruir uma trilha de ciclo/consulta e reportar lacunas sem inferência. | AC-08-003/020; H2/H4/H7 quando aplicável | NOT_EXECUTED |
| EXP-08-004 | Comparar identidade AAS, versões/revisões, integridade/hash e escopo comparado; distinguir igualdade integral de funcional. | AC-08-004; H2/H4 | NOT_EXECUTED |
| EXP-08-005 | Correlacionar CPS/ativo, ciclo, evento, perfil, episódio e ator, verificando ligação cruzada indevida. | AC-08-005/020/026; H1/H2/H4/H7 | NOT_EXECUTED |
| EXP-08-006 | Comparar registro primário, outbox/spool, projeção e réplicas em cenário autorizado; classificar divergência e autoridade antes de tratamento. | AC-08-002/006/009 | NOT_EXECUTED |
| EXP-08-007 | Em base/fixture isolada aprovada, examinar retry idempotente e conflito de mesmo ID/payload divergente; registrar resultado por domínio. | AC-08-007; H2 | NOT_EXECUTED |
| EXP-08-008 | Em isolamento, ordenar mensagens duplicadas, atrasadas e fora de ordem; verificar projeção, detecção e registro, sem afetar store real. | AC-08-008/017; H2/H5 | NOT_EXECUTED |
| EXP-08-009 | Simular falha parcial apenas em mecanismo de teste; distinguir detecção, registro, tratamento e recuperação confirmada/reconciliação. | AC-08-006/009/025; H2 | NOT_EXECUTED |

## C — Qualidade, temporalidade e indicadores

| EXP | Procedimento futuro | Critérios / hipótese | Estado |
|---|---|---|---|
| EXP-08-010 | Classificar amostra qualificada em origem física/simulada/sintética/default, transformação medida/derivada/calculada e condição temporal; preservar dimensões separadas. | AC-08-010/027; H2/H5 | NOT_EXECUTED |
| EXP-08-011 | Separar completude (somente campos obrigatórios aplicáveis), validade, registros recebidos/rejeitados, dados ausentes e universo/denominadores; denominador zero não estimável. | AC-08-011/025; H2/H5 | NOT_EXECUTED |
| EXP-08-012 | Definir freshness prospectivamente por fonte/campo/tópico/cenário; avaliar idade e proporção obsoleta separadas da ausência e disponibilidade. | AC-08-012/016/017; H2/H5 | NOT_EXECUTED |
| EXP-08-013 | Para CPS com cobertura, separar evidência/cobertura do indicador, validade da fórmula e exatidão apenas se houver referência; qualificar OperationalData, OperationalState, Health e OEE, defaults e derivações. | AC-08-013; H5 | NOT_EXECUTED |
| EXP-08-014 | Qualificar semântica de cada relógio/timestamp, fuso, resolução, offset, deriva, incerteza e pares utilizáveis; monotônico para duração local, sincronizado qualificado entre sistemas. | AC-08-014/015; H3/H4/H5 | NOT_EXECUTED |

## D — Disponibilidade, desempenho e ciclo PPU

| EXP | Procedimento futuro | Critérios / hipótese | Estado |
|---|---|---|---|
| EXP-08-015 | Medir separadamente disponibilidade temporal por janela e proporção de consultas bem-sucedidas por camada; probes esparsos não demonstram disponibilidade contínua. | AC-08-016/025; H5 | NOT_EXECUTED |
| EXP-08-016 | Separar evento perdido após prazo de evento tardio; medir latências origem→recepção, origem→projeção e origem→conclusão, além de latência de acesso/controle federado quando aplicável. | AC-08-014–017/022/023; H3/H5 | NOT_EXECUTED |
| EXP-08-017 | Nesta etapa definir os eventos início/conclusão funcional por operação (Plug, aprovação/Play quando pertinente, retirada, substituição, reintegração); obtenção dos tempos depende de execução futura das SPEC-02/03/06. | AC-08-018/025; H4 | NOT_EXECUTED |
| EXP-08-018 | Normalizar intervenções por tarefa/ciclo/oportunidade e classificar obrigatória, segurança, evitável, contribuição de conhecimento ou ação de protocolo; registrar responsabilidade e conclusão/sucesso da tarefa. | AC-08-019; H6 | NOT_EXECUTED |

## E — HCM, Data Space e comparação

| EXP | Procedimento futuro | Critérios / hipótese | Estado |
|---|---|---|---|
| EXP-08-019 | Separar recuperação pertinente, contribuição rastreável em novo episódio, feedback disponível, avaliação realizada e efetividade; decisão não precisa mudar para que contribuição seja demonstrada. | AC-08-020/021; H7/H6 quando pertinente | NOT_EXECUTED |
| EXP-08-020 | Em cenário federado autorizado e executado manualmente pelo pesquisador, distinguir control plane discovery/negociação/autorização de access plane/Sidecar/transferência e uso. Não realizar agora. | AC-08-022/029; H1/H5/H7 conforme uso | NOT_EXECUTED |
| EXP-08-021 | Caracterizar individualmente referências H2–H7: tarefa, referência/modelo proposto, unidade, respostas, controles/equivalência, conclusão, repetições a definir, confundidores e limites; classificar implementada, a construir ou inviável. | AC-08-024; H2–H7 | NOT_EXECUTED |
| EXP-08-022 | Revisar 19 famílias/submétricas, fórmulas, universos/denominadores, falhas/ausências, relógios e plano estatístico prospectivo; para H3 definir unidade independente e evitar pseudorreplicação sem fixar teste/N/significância nesta etapa. | AC-08-023/025/031; H2–H7 | NOT_EXECUTED |

## F — Avaliação integrada, evidências e consolidação

| EXP | Procedimento futuro | Critérios / hipótese | Estado |
|---|---|---|---|
| EXP-08-023 | Relacionar evidência técnica existente das SPEC-01–07 às dimensões de H1–H7; para H1 avaliar integração observada em cenário, não calcular média de PASS. Não reclassificar resultados sem artefato. | AC-08-026/030; H1–H7 | NOT_EXECUTED |
| EXP-08-024 | Qualificar artefatos e IDs distintos de EXP, execução/tentativa e artefato; preservar original, checksum quando disponível, contexto, versão, sanitização, exclusões, falhas e ameaças; avaliar reprodução efetiva separada do protocolo documentado. | AC-08-027–030; OE-09–12, H1–H7 | NOT_EXECUTED |

### Natureza predominante dos experimentos

| EXP | Natureza | EXP | Natureza |
|---|---|---|---|
| EXP-08-001 | Inspeção documental/metodológica | EXP-08-013 | Verificação técnica |
| EXP-08-002 | Inspeção documental/metodológica | EXP-08-014 | Verificação técnica |
| EXP-08-003 | Verificação técnica | EXP-08-015 | Medição experimental |
| EXP-08-004 | Verificação técnica | EXP-08-016 | Medição experimental |
| EXP-08-005 | Verificação técnica | EXP-08-017 | Medição experimental |
| EXP-08-006 | Verificação técnica | EXP-08-018 | Avaliação integrada |
| EXP-08-007 | Verificação técnica | EXP-08-019 | Avaliação integrada |
| EXP-08-008 | Verificação técnica | EXP-08-020 | Medição experimental |
| EXP-08-009 | Verificação técnica | EXP-08-021 | Inspeção documental/metodológica |
| EXP-08-010 | Verificação técnica | EXP-08-022 | Inspeção documental/metodológica |
| EXP-08-011 | Verificação técnica | EXP-08-023 | Avaliação integrada |
| EXP-08-012 | Medição experimental | EXP-08-024 | Inspeção documental/metodológica |

Natureza predominante organiza a consolidação, não elimina atividades secundárias. Medições dos EXP-08-012/015/016 dependem de protocolo/fonte instrumentável; EXP-08-017 apenas define eventos nesta etapa, e tempos só serão medidos em execução futura das SPEC pertinentes. Evidência pode ser reutilizada entre EXP somente se versão, cenário, contexto, procedimento e condição forem equivalentes; jamais contar o mesmo artefato como repetição independente.

## Matriz curta de rastreabilidade Requisito → SPEC → AC → EXP

Esta matriz relaciona todos os 34 requisitos aprovados. A coluna `SPEC/AC/EXP fonte` aponta a especificação funcional primária; AC-08/EXP-08 indicam apenas a contribuição transversal de persistência, qualidade ou avaliação, não atendimento integral do requisito. A associação documental não afirma implementação ou PASS.

| Requisito | SPEC fonte e cobertura direta | Contribuição SPEC-08 (AC / EXP) | Limite conhecido |
|---|---|---|---|
| REQ-ARC-001 | SPEC-03, direta; SPEC-04/05/06 complementares | AC-08-030 / EXP-08-023 | Avaliação integrada ainda pendente. |
| REQ-ARC-002 | SPEC-01/02, direta | AC-08-023/026 / EXP-08-001/023 | Documentar interfaces não prova interoperabilidade operacional. |
| REQ-ARC-003 | SPEC-01/07, direta | AC-08-026 / EXP-08-023 | Integração horizontal/vertical requer cenário demonstrado. |
| REQ-INT-001 | SPEC-01, direta | AC-08-001/002 / EXP-08-001/002 | Deployment físico atual depende de confirmação LAI. |
| REQ-INT-002 | SPEC-01/04, direta | AC-08-010/013/017 / EXP-08-010/013/016 | Cobertura e natureza dos dados variam por CPS. |
| REQ-AAS-001 | SPEC-02, direta | AC-08-004 / EXP-08-004 | Igualdade/integridade é escopo-específica. |
| REQ-AAS-002 | SPEC-02/04, direta | AC-08-004/006/026 / EXP-08-004/006 | Atualização de instância não implica alteração oficial. |
| REQ-SEM-001 | SPEC-02, direta | AC-08-026 / EXP-08-023 | Matriz não substitui teste de interpretação semântica. |
| REQ-SEM-002 | SPEC-02, direta | AC-08-026 / EXP-08-023 | ECLASS validado no escopo declarado, sem generalização. |
| REQ-SEM-003 | SPEC-02/07, direta | AC-08-022/026 / EXP-08-020/023 | Descoberta e interoperabilidade federada dependem da execução própria. |
| REQ-PPU-001 | SPEC-02, direta | AC-08-005/018 / EXP-08-005/017 | Compatibilidade e Plug não se inferem do tempo. |
| REQ-PPU-002 | SPEC-03/06, direta | AC-08-005/009/018 / EXP-08-005/009/017 | Recuperação/consistência requer evidência final. |
| REQ-PPU-003 | SPEC-03, direta | AC-08-018/019 / EXP-08-017/018 | Governança e conclusão funcional dependem da SPEC-03. |
| REQ-PPU-004 | SPEC-04, direta | AC-08-006/009/018 / EXP-08-006/009/017 | Detecção não prova Evolution/reconfiguração. |
| REQ-PPU-005 | SPEC-06, direta | AC-08-005/018 / EXP-08-003/017 | Retirada/reintegração não demonstradas nesta etapa. |
| REQ-SRV-001 | SPEC-02, direta | AC-08-023/026 / EXP-08-001 | Serviço documentado não prova disponibilidade. |
| REQ-SRV-002 | SPEC-02/07, direta | AC-08-022/026 / EXP-08-020 | Descoberta não é acesso nem utilização. |
| REQ-GOV-001 | SPEC-03, direta | AC-08-019/030 / EXP-08-018/023 | Política não prova execução/autonomia. |
| REQ-GOV-002 | SPEC-03, direta | AC-08-019/025/029 / EXP-08-018/024 | Segurança e evidência dependem do cenário autorizado. |
| REQ-MON-001 | SPEC-01/04, direta | AC-08-010/012/013/016/017 / EXP-08-010–016 | Freshness/disponibilidade precisam limites prospectivos. |
| REQ-MON-002 | SPEC-01/04, direta | AC-08-014/016/017 / EXP-08-014–016 | Timestamp/recepção não implicam atualização correta. |
| REQ-PER-001 | SPEC-01–07, cobertura direta por domínio | AC-08-001–009/020 / EXP-08-001–009/019 | Sem autoridade universal única; recuperação varia por store. |
| REQ-PER-002 | SPEC-01–08, cobertura transversal | AC-08-010/011/020/026–029 / EXP-08-010/011/019/024 | Proveniência metodológica separada da funcional. |
| REQ-COG-001 | SPEC-05, direta | AC-08-020/021 / EXP-08-019 | Registro não prova cognição. |
| REQ-COG-002 | SPEC-05/07, direta | AC-08-020/021/022 / EXP-08-019/020 | Compartilhamento federado apenas se cenário o incluir. |
| REQ-COG-003 | SPEC-05, direta | AC-08-019/021 / EXP-08-018/019 | Reutilização requer contribuição rastreável. |
| REQ-COG-004 | SPEC-05, direta | AC-08-020/021 / EXP-08-019 | Interface/serviço não comprova aprendizagem. |
| REQ-COG-005 | SPEC-05, direta | AC-08-021/030 / EXP-08-019/023 | Raciocínio/autogerenciamento exige evidência integrada. |
| REQ-DS-001 | SPEC-07, direta | AC-08-022/029 / EXP-08-020 | Publicação/acesso federado manual e pendente de execução. |
| REQ-DS-002 | SPEC-07, direta | AC-08-022/024 / EXP-08-020/021 | Negociação/contrato requer evidência própria. |
| REQ-DS-003 | SPEC-07, direta | AC-08-022/029 / EXP-08-020/024 | Consumo/utilização não se inferem de catálogo. |
| REQ-QOS-001 | SPEC-01/04/07/08, direta | AC-08-006/009–017/023/025 / EXP-08-006–016/022 | Domínio, janela e denominador devem ser definidos. |
| REQ-QOS-002 | SPEC-01–06/08, direta por operação | AC-08-014/015/018/023–025/031 / EXP-08-014/017/021/022 | Tempos apenas com relógios/eventos qualificados. |
| REQ-QOS-003 | SPEC-03–08, direta por hipótese/cenário | AC-08-019–030 / EXP-08-018–024 | Indicadores não confirmam hipóteses automaticamente. |

Cobertura documental dos 34 IDs está mapeada; cobertura por comportamento verificável e evidência experimental permanece variável, com limitações explicitadas acima. Não se alteram relações das matrizes científicas aprovadas.

| Requisito/grupo aprovado | SPEC anteriores relacionadas | AC-08 candidatos | EXP-08 candidatos |
|---|---|---|---|
| REQ-PER-001/002 | SPEC-01–07; especialmente 01/04/05/06/07 | AC-08-001–012, 020, 026–029 | EXP-08-001–011, 019, 023/024 |
| REQ-QOS-001 | SPEC-01/04/07 | AC-08-006–017, 023/025 | EXP-08-006–016, 021/022 |
| REQ-QOS-002 | SPEC-01–06 | AC-08-014/015/018/023–025/031 | EXP-08-014/016/017/021/022 |
| REQ-QOS-003 | SPEC-02–07 | AC-08-016/017/019–030 | EXP-08-015/016/018–024 |
| REQ-COG-001–005 | SPEC-05/07 | AC-08-019–022/026/030 | EXP-08-018–020/023/024 |
| REQ-DS-001–003 | SPEC-07 | AC-08-022/023/026/029 | EXP-08-020–024 |
| REQ-PPU-001–005, REQ-GOV-001/002 | SPEC-02/03/04/06 | AC-08-005/018/019/026 | EXP-08-005/017/018/023 |

As associações são referências para planejamento e não ampliam cobertura aprovada. Relações individuais das 21 PROP e nove PG permanecem na matriz de `spec.md`, alinhadas a `scientific-traceability.md`; lacuna de vínculo deve permanecer explícita.

## Consolidação e estados

Cada execução futura deve registrar ambiente, versão, unidade, evento origem/conclusão, tentativa, falha, métrica, denominador, artefato, limitações e decisão do pesquisador. Aplicar `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED` ou `NOT_APPLICABLE`; este último exige justificativa de não aplicabilidade previamente aprovada. Os experimentos acima iniciam NOT_EXECUTED; os 133 de SPEC-01–07 mantêm estados documentados próprios. Análise técnica avalia funcionamento/REQ; análise científica interpreta comparação, propriedade e H, com evidência favorável, desfavorável, mista ou insuficiente. Nenhuma hipótese é confirmada nesta SPEC.

Para duração sem evento terminal observado, registrar tentativa incompleta/censurada e regra prospectiva de análise; não atribuir tempo de conclusão. Ausência, invalidez, obsolescência, inconsistência, indisponibilidade, atraso e perda permanecem classes distintas. Evidências compartilhadas entre EXP só podem ser reaproveitadas com equivalência explícita de versão, cenário, contexto, procedimento e condição; não contam como repetições independentes.

**Aprovação documental:** APPROVED — Researcher Approved · versão 1.0 · 2026-12-15 · autoridade RESEARCHER. Decisões DEC-SPEC08-001 a DEC-SPEC08-009 registradas em `spec.md`. Preservados os 24 experimentos, todos `NOT_EXECUTED`; aprovação não autoriza execução nem representa resultado experimental. A conclusão documental da SDD-03 foi registrada; SDD-04 é a próxima etapa, ainda não iniciada.
