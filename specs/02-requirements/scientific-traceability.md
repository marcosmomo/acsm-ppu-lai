# Rastreabilidade científica dos requisitos PPU

**Status:** APPROVED — Researcher Approved  
**Versão documental:** 1.0  
**Etapa:** SDD-02 — Requirements  
**Data:** 2026-12-15  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade de aprovação:** RESEARCHER  
**Histórico:** SDD-02 e SDD-02.1 concluídas. A versão 1.0 foi formalmente aprovada pelo pesquisador em 2026-12-15 como referência científica e técnica para as próximas etapas do SDD. A aprovação não comprova implementação, verificação, validação experimental ou confirmação das hipóteses.  
**Próxima etapa:** SDD-03 — Functional Specifications (não iniciada).

## 1. Critérios

As relações são muitos-para-muitos e indicam fundamentação, não confirmação de hipótese nem validação. Ausência de vínculo evita correspondência artificial. Nas matrizes, formas abreviadas como `ARC-001` significam `REQ-ARC-001`. `Análise`, `configuração`, `verificação`, `validação` e `possível implementação futura` qualificam lacunas; não são solicitações automáticas de mudança.

São mantidos três níveis independentes de cobertura:

1. **Associação documental:** existe relação fundamentada registrada entre fonte e requisito.
2. **Especificação verificável:** a relação foi expressa como comportamento ou qualidade observável, com método/evidência preliminar.
3. **Evidência experimental:** existe evidência qualificada de atendimento no cenário experimental; permanece `PENDING` salvo indicação explícita da Baseline.

Evidência de funcionamento não comprova, isoladamente, atendimento integral ao requisito; atendimento ao requisito não demonstra melhoria comparativa; e melhoria observada em um cenário não confirma hipótese sem desenho e análise adequados.

## A. Objetivos específicos → requisitos

| Objetivo | Requisitos relacionados | Situação de operacionalização |
| --- | --- | --- |
| OE-01 | ARC-001, ARC-003, PPU-001, PPU-003 | Associação e comportamentos especificados; evidência experimental pendente. |
| OE-02 | ARC-001, ARC-002, ARC-003, PPU-002, SRV-001, COG-002, COG-004, COG-005 | Associação e comportamentos especificados; conformidade integral das camadas e cognição sistêmica requer análise/validação. |
| OE-03 | ARC-001, ARC-002, ARC-003, INT-001, AAS-001, SEM-001, GOV-001, MON-001, COG-001, COG-004, COG-005 | Associação e comportamentos especificados; HCM/cognição local ainda não validadas. |
| OE-04 | INT-001, INT-002, AAS-001, AAS-002, SEM-002, PPU-001–005, SRV-002, GOV-001, GOV-002, MON-001, MON-002, PER-001 | Associação e comportamentos especificados; compatibilidade, Evolution e reintegração possuem lacunas de realização/validação. |
| OE-05 | COG-001–005, PER-001 | Associação e comportamentos especificados; fluxo bidirecional, reutilização e processamento cognitivo necessitam validação/possível implementação. |
| OE-06 | ARC-002, AAS-001, AAS-002, SEM-001–003, SRV-002, DS-003 | Interoperabilidade sintática, estrutural e semântica especificada; validação entre participantes pendente. |
| OE-07 | DS-001–003 | Associação e comportamentos especificados; operação federada ponta a ponta pendente. |
| OE-08 | ARC-001, PPU-001, COG-001, DS-001 | Associação documental aos quatro mecanismos centrais explicitamente marcados no catálogo; não há requisito único de “protótipo completo”, e implementação não é inferida. |
| OE-09 | INT-002, PER-001, PER-002, QOS-001, QOS-002 | Associação documental e verificabilidade preliminar; plano definitivo e evidências pendentes. |
| OE-10 | PER-002, QOS-001, QOS-003 | Associação documental e dimensões de avaliação preliminares; avaliação não executada. |
| OE-11 | PER-001, PER-002, QOS-001–003 | Associação documental; métricas, protocolo aprovado e evidências experimentais pendentes. |
| OE-12 | PER-002, QOS-002, QOS-003 | Associação documental; validação depende de atendimento demonstrado, resultados futuros e análise das hipóteses. |

## B. Propriedades do Quadro 4 → requisitos

| Propriedade | Requisitos relacionados | Observação |
| --- | --- | --- |
| PROP-01 | AAS-002, PPU-001–005, PER-001, QOS-002 | Ciclo completo coberto; reintegração indefinida na Baseline. |
| PROP-02 | ARC-001, GOV-001, MON-001, COG-001, COG-003–005 | Cognição operacional local e sistêmica requer validação. |
| PROP-03 | ARC-002, ARC-003, AAS-001, SEM-001, SEM-003 | Coberta por padrões, contratos e referências abertas verificadas. |
| PROP-04 | INT-001, PPU-001, PPU-002, SRV-002, SEM-003, DS-001, DS-002 | Integração entre participantes/federada real pendente. |
| PROP-05 | ARC-001, INT-002, AAS-002, PPU-002, PPU-003, GOV-001, GOV-002, MON-001, MON-002, COG-001–003, COG-005, QOS-001, QOS-003 | Distribuição e cognição efetivas ainda precisam validação. |
| PROP-06 | SEM-001–003, SRV-002 | Sintaxe/estrutura são pré-condições distintas; não implica semântica universal. |
| PROP-07 | PPU-001, SRV-002, DS-002 | Descoberta funcional não equivale a compatibilidade/autorização. |
| PROP-08 | AAS-002, PPU-004, PPU-005, COG-003 | Evolution/reconfiguração carece de validação. |
| PROP-09 | ARC-001, ARC-003, INT-001, GOV-001, GOV-002 | Bottom-up sem hierarquia central de controle. |
| PROP-10 | ARC-002, INT-001, SEM-003, SRV-001, DS-003 | Contratos, estruturas e eventos cobertos por especificação. |
| PROP-11 | ARC-002, SRV-001, COG-004 | Modularidade coberta arquiteturalmente. |
| PROP-12 | ARC-002, SRV-001, SRV-002, COG-004 | Serviços distintos das capacidades cognitivas. |
| PROP-13 | DS-001, DS-002 | Ecossistema federado depende de validação externa. |
| PROP-14 | COG-002, DS-001–003 | Compartilhamento distribuído/Sidecar pendente ponta a ponta. |
| PROP-15 | AAS-001, AAS-002, SEM-001–003, PPU-001, PER-001 | AAS oficial coberta; validação estrutural entre participantes pendente. |
| PROP-16 | INT-002, AAS-002, PPU-002, PPU-004, PPU-005, MON-002, PER-001, PER-002, COG-002, QOS-001–003 | Reconciliação de históricos ainda não demonstrada. |
| PROP-17 | INT-002, PPU-003, MON-001, MON-002, COG-005, QOS-001 | Cobertura física e uso cognitivo desigual por CPS. |
| PROP-18 | PPU-005, PER-001, PER-002, COG-001, COG-004 | Histórico operacional não se confunde com HCM. |
| PROP-19 | PPU-003, MON-001, MON-002, QOS-001–003 | “Tempo real” necessita métricas/contexto experimental. |
| PROP-20 | MON-001, COG-001–005, QOS-003 | Analytics/cognição existem na Baseline, opt-in e não validados integralmente. |
| PROP-21 | ARC-003, INT-001, MON-002, DS-001, DS-003 | Integração horizontal/vertical ponta a ponta pendente. |

## C. Propriedades gerais do Quadro 10 → requisitos

| Propriedade | Requisitos relacionados | Observação |
| --- | --- | --- |
| PG-01 | ARC-001, SRV-001, COG-001 | Autocontenção preserva responsabilidade local. |
| PG-02 | ARC-002, AAS-002, PPU-001, PPU-004, PPU-005, QOS-002 | Plug and Play não elimina governança. |
| PG-03 | ARC-002, SEM-003, SRV-001, SRV-002, COG-004 | Cobertura explícita por serviços e contratos. |
| PG-04 | ARC-002, ARC-003, INT-001, AAS-001, SEM-001–003, PPU-001, SRV-002, DS-003 | Sintaxe/estrutura especificadas; semântica limitada a referências e escopo verificados. |
| PG-05 | ARC-001, ARC-003, AAS-002, PPU-002–005, GOV-001, GOV-002, MON-001, MON-002, COG-001–003, COG-005, QOS-001–003 | Distribuição e cognição efetivas requerem validação. |
| PG-06 | SEM-002, PPU-001, PPU-002, PPU-003, GOV-001, GOV-002, PER-002, COG-003, DS-002, QOS-003 | Cobertura explícita de políticas e decisão humana. |
| PG-07 | COG-002, DS-001–003 | Operação federada permanece pendente. |
| PG-08 | INT-001, INT-002, GOV-002 | Bindings físicos incompletos em parte dos CPS. |
| PG-09 | PER-001, PER-002, COG-001–005, QOS-003 | HCM local, fluxo bidirecional e processamento cognitivo integrado são lacunas centrais. |

## D. Requisitos → responsabilidades arquiteturais

| Grupo | CPS | ACSM | Data Space |
| --- | --- | --- | --- |
| ARC | ARC-001–003 | ARC-001–003 | ARC-001, ARC-003 |
| INT | INT-001, INT-002 | INT-002 | — |
| AAS | AAS-001, AAS-002 | Resolver, validar e projetar AAS-001/002 | — |
| SEM | Fornecer estruturas e semântica em SEM-001–003 | Validar/interpretar SEM-001–003 | Consumidor aplicável em SEM-001/003 |
| PPU | Participar de PPU-001–005 | Coordenar PPU-001–005 e MS Federation | — |
| SRV | SRV-001, SRV-002 | SRV-001, SRV-002 | — |
| GOV | Decidir/atuar dentro de GOV-001/002 | Aplicar/registrar GOV-001/002 | — |
| MON | MON-001; fornecer dados a MON-002 | MON-002 | — |
| PER | Registros locais de PER-001/002 | Registros sistêmicos de PER-001/002 | Qualificar evidência federada quando aplicável |
| COG | COG-001, COG-003–005 | COG-002–005 | Transporte governado, quando aplicável |
| DS | Publicador/consumidor em DS-001/002 | Publicador/consumidor em DS-001/002 | Infraestrutura principal DS-001–003 |
| QOS | Produzir marcas e evidências QOS-001–003 | Correlacionar/medir QOS-001–003 | Evidenciar disponibilidade/acesso federado quando aplicável |

## E. Requisitos → hipóteses relacionadas

| Hipótese | Requisitos que fornecem condições/evidências possíveis |
| --- | --- |
| H1 | ARC-001–003, INT-001, AAS-001, SEM-001–003, PPU-001–003, SRV-001/002, GOV-001, COG-001/002/005, DS-001–003, QOS-003 |
| H2 | INT-002, AAS-001/002, PPU-002/004/005, MON-001/002, PER-001, QOS-001 |
| H3 | AAS-002, PPU-003, MON-001/002, QOS-002 |
| H4 | INT-001, SEM-002, PPU-001/002/004/005, SRV-002, PER-001, QOS-002 |
| H5 | INT-002, AAS-002, PPU-003, MON-001/002, QOS-001/003 |
| H6 | ARC-001, PPU-003, GOV-001/002, COG-003/005, QOS-003 |
| H7 | PER-001/002, COG-001–005, QOS-003 |

## F. Requisitos → mecanismos existentes identificados na Baseline

| Requisitos | Mecanismo AS-IS | Estado conservador / lacuna |
| --- | --- | --- |
| ARC-001/002, SRV-001 | `app/api`, `lib/acsm`, `lib/governance`, adapters CPS, REST/MQTT/OPC UA/SSE | Implementado em partes; integração e classificação arquitetural completas requerem análise. |
| ARC-003 | Componentes CPS/ACSM/Data Space e documentação | Mapeamento RAMI e fronteira com MES requerem análise documental. |
| INT-001/002 | Node-RED/adapters, mappings OPC UA, read models | CPS-LAI-01 parcial; CPS-LAI-02/03 com bindings/tags pendentes; validação física necessária. |
| AAS-001 | `officialAasCatalog.mjs`, `cps-defs/official-history` | Catálogo verificado documentalmente; operação atual não validada. |
| AAS-002, PPU-004 | catálogo/histórico e `lib/evolution` | Evolution experimental; atualização ponta a ponta precisa verificação/validação. |
| SEM-001/002, SRV-002 | `cpsSemanticIdentification.mjs`, `aasFunctionality.mjs`, ECLASS BASIC 16.0 | Implementado para formatos suportados; compatibilidade funcional não comprovada. |
| SEM-003 | REST/MQTT/OPC UA, AAS, contratos e extractors | Mecanismos identificados; interoperabilidade sintática/estrutural entre todos os participantes não validada. |
| PPU-001 | Plug e extração semântica | Avaliação de compatibilidade funcional é lacuna; possível implementação futura após definição. |
| PPU-002/003 | `plugService`, ciclos/outbox, perfis, `playGateService`, read model | Implementado/parcialmente verificado; distribuição efetiva e ambiente vivo pendentes. |
| PPU-005 | `unplugLifecycle`, orquestração transacional | Unplug existe; reintegração e correlação histórica não demonstradas. |
| GOV-001/002 | perfis, policies, approval/rejection, gates; OPC UA read-only | Implementado/parcialmente verificado; estados vivos e gates físicos precisam validação. |
| MON-001/002 | MQTT, MongoDB, OperationalData/State, Health/OEE, analytics | Cobertura física desigual; analytics opt-in; validação pendente. |
| PER-001/002 | ciclos/logs, stores JSON, MongoDB, proveniência | Múltiplas persistências; reconciliação e retenção não demonstradas. |
| COG-001 | serviços `cps-lai-*-cognitive` | HCM local, soberania e recuperação local não consolidadas; análise/possível implementação. |
| COG-002 | `lib/hcm`, `app/api/hcm`, consumer ACSM | Implementado/parcialmente verificado; correlação local–sistêmica não validada. |
| COG-003 | recuperação, eficácia e recomendações HCM | Fluxo bidirecional/reutilização nos CPS não demonstrados; validação/possível implementação. |
| COG-004 | módulos de cognição, HCM, analytics e serviços | Separação conceitual precisa análise arquitetural. |
| COG-005 | serviços cognitivos CPS, consumer cognitivo ACSM e System Analytics | Implementados em partes/opt-in; aprendizagem e raciocínio locais e sistêmicos integrados não validados. |
| DS-001–003 | `lib/acsm/dataSpace*`, `/api/data-space`, contratos Sidecar, agentes | Controle local implementado; Sidecar externo parcial e fluxo ponta a ponta pendente. Experimentos manuais. |
| QOS-001–003 | timestamps/eventos, read models, HCM, analytics e logs | Métricas experimentais, relógios, referência e dataset consolidado ainda indefinidos. |

## G. Hipóteses → dimensões, métricas e possíveis cenários

| Hipótese | Dimensões e métricas candidatas | Possível cenário / referência necessária |
| --- | --- | --- |
| H1 | Cobertura integrada dos requisitos; fases concluídas; entidades participantes; políticas aplicadas; falhas e rastreabilidade | Cenário PPU completo multi-CPS. Não requer comparação única, mas exige critérios aprovados e integração observável. |
| H2 | Taxa/contagem de registros inconsistentes, desatualizados, conflitantes ou sem proveniência; tempo em inconsistência | Mesmo conjunto de eventos no modelo PPU e em processo convencional de referência. |
| H3 | Latência evento local → registro CPS → visão ACSM; distribuição, variabilidade e perdas | Execução distribuída versus procedimento centralizado/manual equivalente; relógios sincronizados/qualificados. |
| H4 | Duração e etapas de Plug, Unplug, substituição e novo Plug; retrabalho/intervenções | PPU versus procedimento convencional, com ativos e pré-condições equivalentes. |
| H5 | Disponibilidade temporal das informações, freshness, completude, taxa de atualização e janelas sem dados | Monitoramento PPU versus referência comparável, sob carga/falhas controladas. |
| H6 | Proporção de decisões CPS/ACSM/humanas; número e duração das intervenções; ações bloqueadas por governança | Cenários com políticas equivalentes e diferentes impactos local/sistêmico; referência manual/centralizada. |
| H7 | Cobertura da trilha cognitiva; recuperação bem-sucedida; reutilização observada; correlação local–sistêmica; feedback/efetividade | Situação recorrente com e sem recuperação da experiência, preservando contexto; comparação necessária para alegar aumento. |

Nenhum limiar, tamanho amostral, teste estatístico, significância ou critério quantitativo definitivo é estabelecido nesta etapa. H2–H7 contêm afirmações comparativas ou de aumento/redução e, portanto, requerem cenário de referência adequado; H1 requer avaliação integrada. Nenhuma hipótese está confirmada.

## 2. Lacunas científicas e arquiteturais preliminares

| Lacuna | Requisitos | Classificação preliminar | Decisão/ação documental necessária |
| --- | --- | --- | --- |
| Critérios de compatibilidade funcional no Plug não definidos/comprovados | PPU-001, SEM-002 | Análise; possível implementação futura | Pesquisador definir dimensões mínimas de compatibilidade e autoridade da decisão. |
| Autogerenciamento efetivamente distribuído não validado ponta a ponta | ARC-001, PPU-003, GOV-001, MON-001/002 | Validação | Definir cenário que separe decisão local, sistêmica e humana. |
| Evolution durante Play é experimental | AAS-002, PPU-004 | Verificação e validação; possível implementação futura | Definir mudanças representativas e dependências a atualizar. |
| Reintegração por novo Plug e correlação anterior não demonstradas | PPU-005, PER-001 | Verificação; possível implementação futura | Definir identidade/ciclo e regra de correlação após ausência. |
| HCM local dos CPS não consolidada | COG-001 | Análise; possível implementação futura | Definir armazenamento, API, soberania, retenção e modelo de episódio local. |
| HCM sistêmica sem validação experimental consolidada | COG-002 | Verificação e validação | Definir evento multi-CPS e evidência de correlação. |
| Fluxo bidirecional e reutilização de experiências não demonstrados | COG-003 | Validação; possível implementação futura | Definir como conhecimento retorna e influencia nova decisão sem autorizar ação. |
| Separação Cognitive/Data & Knowledge/Services requer confirmação | COG-004 | Análise arquitetural | Mapear módulos existentes às três responsabilidades. |
| Aprendizagem e raciocínio locais e sistêmicos não validados de forma integrada | COG-005 | Verificação e validação; possível implementação futura | Definir condições cognitivas locais e multi-CPS, entradas, modelos e saídas observáveis. |
| Interoperabilidade sintática e estrutural entre participantes não validada | SEM-003 | Verificação e validação | Aprovar contratos/versões e casos incompatíveis representativos. |
| Integração federada/Sidecar e consumo ponta a ponta pendentes | DS-001–003 | Configuração, verificação e validação | Confirmar ambiente, registros, endpoint e contrato; execução manual preservada. |
| Integração horizontal/vertical efetiva não demonstrada | DS-003, ARC-003 | Validação | Selecionar participantes e recurso representativos sem incluir scheduling no PPU. |
| Bindings físicos e cobertura operacional variam por CPS | INT-001/002, MON-001 | Configuração, verificação e validação | Confirmar tags/NodeIds e manter escrita bloqueada até aprovação. |
| Persistências coexistem sem reconciliação demonstrada | PER-001 | Análise e verificação | Definir fonte de verdade, correlação e retenção por tipo de registro. |
| Métricas para hipóteses não estão consolidadas | QOS-001–003 | Análise e validação | Aprovar definições operacionais, referência, relógios e protocolo futuro. |
| Evidências históricas ainda não vinculadas integralmente | PER-002 | Verificação documental | Recuperar registros originais e qualificá-los; não promover automaticamente a `VALIDATED`. |

## 3. Ambiguidades para decisão do pesquisador

1. Quais dimensões constituem compatibilidade mínima no Plug: função/capacidade, interface, segurança, versão, disponibilidade, política e/ou dependências.
2. Qual é o contrato canônico de episódio HCM local e quais partes podem ser referenciadas ou compartilhadas com a ACSM.
3. Qual persistência é fonte de verdade para ciclos, eventos operacionais, episódios e métricas quando JSON e MongoDB coexistem.
4. Como correlacionar identidade e participação anterior na reintegração após alterações de AAS, configuração ou ativo.
5. Quais mudanças devem compor o primeiro cenário de Evolution dentro de Play.
6. Quais processos convencionais/manual-centralizados serão as referências comparativas para H2–H7.
7. Quais CPS, versões de AAS, adapters, broker, bancos, Sidecar e endpoints formam o ambiente experimental vigente.
8. Quais registros históricos poderão ser qualificados pelo pesquisador e vinculados como evidência retrospectiva.
9. Como denominar e enquadrar definitivamente o serviço da porta `3010`, já apontado como ambíguo na Baseline.

## 4. Síntese de cobertura

- Objetivos específicos: **12/12 com associação documental**; a especificação verificável é parcial para OE-08–OE-12 por depender da instanciação, protocolos e critérios futuros; evidência experimental permanece pendente.
- Propriedades do Quadro 4: **21/21 com associação documental**; várias operacionalizações permanecem parciais, conforme observações das matrizes; evidência experimental não foi promovida.
- Propriedades gerais do Quadro 10: **9/9 com associação documental**; autogerenciamento, federação e HCM ainda possuem lacunas de verificação/validação.
- Hipóteses: **H1–H7** relacionadas, sem confirmação.
- Requisitos: **34**, todos com fonte, rastreabilidade, responsabilidade, observabilidade, verificação preliminar, cenário, evidências, limites e estado conhecido.
