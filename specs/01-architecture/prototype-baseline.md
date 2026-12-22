# Baseline AS-IS do protótipo ACSM-PPU-LAI

**Status:** APPROVED — Researcher Approved  
**Versão documental:** 1.0  
**Data do levantamento:** 2026-12-15  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade de aprovação:** RESEARCHER  
**Método:** inspeção focal e exclusivamente de leitura; nenhum serviço, teste ou build foi executado

**Histórico:** SDD-01 e SDD-01.1 concluídas. A versão 1.0 foi formalmente aprovada pelo pesquisador em 2026-12-15 como baseline documental inicial. A aprovação preserva todas as lacunas, limitações, evidências históricas e pendências registradas e não constitui validação experimental das funcionalidades.

## 1. Identificação da baseline

| Campo | Valor observado |
| --- | --- |
| Projeto | ACSM-PPU-LAI; pacote raiz `acsmia` |
| Versão declarada | `0.1.0` em `package.json`; componentes possuem versões próprias, por exemplo CPS-LAI-01 `1.0.0` e MES-LAI-01 `0.1.0` |
| Branch Git | `main` |
| Commit | `fab160ffd33156a4ace54e2bd99e31bc898ec6a6` |
| Alterações locais | Sim: `services/mes-lai-01/src/handler.js` modificado e `services/mes-lai-01/public/` não rastreado no momento da leitura |
| Escopo | Frontend e APIs ACSM; contextos, PPU e governança; AAS oficiais; três CPS físicos; persistência, cognição, HCM e analytics; Data Space/Sidecar; MES-LAI-01; infraestrutura e documentação diretamente relacionada |

Esta é uma descrição do repositório no instante indicado. Não houve consulta ao estado vivo de processos, CLPs, bancos, broker, Sidecar, Data Space ou túneis públicos. A presença de código, arquivo de teste ou registro histórico não comprova execução atual ou validação física.

## 2. Arquitetura geral

| Componente/fronteira | Responsabilidade AS-IS | Dependências e limites |
| --- | --- | --- |
| Frontend ACSM | Aplicação Next.js/React em `app/`, `components/` e `context/CPSContext.js`; apresenta Plug, Play, CPS dashboards, governança, HCM, analytics e Data Space | Consome rotas server-side e MQTT por gateway/SSE; estado exibido pode combinar projeções e persistência |
| APIs ACSM | Rotas em `app/api`; fachadas read-only de Plug e Play, PPU events, governança, HCM, analytics, MQTT e Data Space | `Stop`, `Maintenance`, `Return` e `Unplug` não possuem todas uma fachada consolidada própria |
| Contextos e gerenciamento | `CPSContext.js`, `lib/acsm/*` e `lib/governance/*` agregam catálogo, ciclo, eventos, read models e políticas | A ACSM gerencia estado sistêmico; não equivale ao estado físico do CLP |
| Serviços CPS | Runtimes legados/sintéticos `cps1`, `cps5`, `cps7`; adapter de referência CPS-LAI-01; adapters Node-RED e serviços dos CPS físicos | O README de CPS-LAI-01 declara o runtime Node.js como alternativa inativa; integração principal indicada é Node-RED |
| Persistência | MongoDB por CPS, persistência CPS-LAI-01, stores JSON de governança/HCM/Evolution e persistência opcional de analytics | MongoDB local `27017`; APIs CPS read-only `3101`–`3103`; coexistem mecanismos JSON e MongoDB |
| Serviços cognitivos | Serviços comuns e específicos para CPS-LAI-01/02/03; consumer ACSM e interpretação generativa | Ativação é opt-in; consumer backend é desabilitado por padrão e exige ownership coerente |
| HCM | Memória hierárquica, episódios, conhecimento, decisões, contribuições humanas, recuperação de experiências e recomendações | Mantém proveniência; recomendações requerem avaliação humana; há persistência JSON/MongoDB conforme componente |
| Governança | Perfis por capability, limites autônomos/humanos, aprovação/rejeição, gates de Play e ciclo transacional Plug/Unplug | Estado de perfil inclui `PENDING_APPROVAL`, `APPROVED`, `DENIED` e `REVOKED`; ações não contornam autorização |
| Data Space | Publicação seletiva, consumer registration, discovery, offer, contract e consume em `lib/acsm` e rotas `/api/data-space` | Plano de controle é distinto do acesso aos dados; depende de serviços externos e configuração protegida |
| Sidecar | PEP/proxy local documentado, registra equipamentos/recursos e aplica token negociado ao acesso | Implementação principal não está neste repositório; contrato documentado aponta porta `3100` e upstreams locais |
| MES-LAI-01 | Serviço independente com papel `federated-provider-consumer` declarado, UI e API read-only de production orders na porta `3104` | Dataset determinístico sintético; Bearer Token próprio; Provider local implementado, mas comportamento Consumer não identificado e consumo federado não demonstrado |
| Comunicação | MQTT/Mosquitto, MQTT WebSocket, REST/HTTP, OPC UA e SSE | Ambientes documentam portas alternativas (`1883/9001` em Compose; `1885/9003` no arranjo Windows LAI) |

## 3. CPS físicos do LAI

O catálogo ativo em `lib/evolution/officialAasCatalog.mjs` seleciona referências por identidade e SHA-256, mantendo candidatas e histórico fora da seleção operacional. As AAS oficiais ativas contêm classificações funcionais ECLASS BASIC 16.0 aprovadas no escopo restrito `EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY`. Essa aprovação não se estende a propriedades desconhecidas, tags, NodeIds, comandos ou bindings físicos pendentes.

### 3.1 CPS-LAI-01 — Distribution/Conveyor Station

- **Identidade:** `CPS-LAI-01`/`cpslai1`; Asset ID `urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor`; AAS ID `urn:ufsc:lai:ppu:cps-lai-01:aas`.
- **AAS oficial ativa:** `cpslai1-official-eclass-v1-r4`, versão 1, revisão 4, arquivo no `official-history` e hash fixado no catálogo.
- **Classificação funcional experimental aprovada:** AAS 1.4; ECLASS BASIC 16.0; código `36120401`; Class IRDI `0173-1#01-AKL503#020`; categoria `DISTRIBUTION_CONVEYOR`; escopo `EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY`.
- **Capabilities/Services:** `MaterialTransport`, transporte forward/reverse, separação e slide; serviços PPU, `getAAS`, `getStatus`, `getHealth`, `getOEE`, `transportMaterial`, `separatePiece`, `actuateSlide`.
- **Interfaces:** MQTT base `cpslai1`, tópicos `cmd`, `ack`, `status`, `health`, `data`, `sensordata`, `oee` e tópicos cognitivos; REST/Node-RED; OPC UA `opc.tcp://192.168.1.10:4840` descrito na representação.
- **Mapeamentos:** vários sensores e marcadores possuem NodeIds/endereços documentados com acesso `READ`; command bindings permanecem `FIELD_CONFIRMATION_REQUIRED`.
- **Serviços de dados:** persistência e query API MongoDB read-only na porta `3101`, além de `/description`, `/aas`, `/data`, `/health` no adapter de referência.
- **Governança:** template `DISTRIBUTION_CONVEYOR`; ação `ADJUST_TRANSPORT_SPEED`; perfil representado como `PENDING_APPROVAL` na AAS.
- **Indicadores:** `OperationalData`, `StatusAndHealth` e OEE; valores default ou calculados não são evidência física por si.
- **Integração física:** existem mapeamentos e documentação de integração, mas a baseline não consultou o equipamento. O runtime Node.js é declarado alternativa inativa; a documentação aponta Node-RED como adapter principal. Evidências históricas relatadas são qualificadas na seção 3.4; validação operacional atual requer confirmação do pesquisador.

### 3.2 CPS-LAI-02 — Joining Station

- **Identidade:** `CPS-LAI-02`/`cpslai2`; Asset ID `urn:ufsc:lai:asset:cps-lai-02:joining-station`; AAS ID `urn:ufsc:lai:ppu:cps-lai-02:aas`.
- **AAS oficial ativa:** `cpslai2-official-eclass-v1-r3`, versão 1, revisão 3.
- **Classificação funcional experimental aprovada:** AAS 1.3; ECLASS BASIC 16.0; código `36650290`; Class IRDI `0173-1#01-ACK224#019`; categoria `JOINING`; escopo `EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY`.
- **Capabilities/Services:** Joining Station e serviços de discovery/representation; `PhysicalControl` está `DISABLED_PENDING_FIELD_CONFIRMATION`.
- **Interfaces:** OPC UA `opc.tcp://192.168.1.20:4840`, explicitamente `READ_ONLY`, escrita `false`; MQTT `cpslai2/*` e tópicos cognitivos.
- **Mapeamentos:** raízes estruturais OPC UA e marcadores de modo foram identificados; campos operacionais, contadores, alarmes e comandos permanecem com confirmação de NodeId pendente. A AAS registra `MappingStatus=PARTIALLY_PHYSICALLY_VALIDATED`.
- **Serviços de dados:** MongoDB `cpslai2_db` e API read-only padrão `3102`, desabilitada por padrão até configuração.
- **Governança:** template `JOINING`, ação `ADJUST_JOINING_FORCE`, execução e escrita OPC UA desabilitadas.
- **Indicadores:** modo de operação derivado de marcadores confirmados; `OperationalData`, Health e OEE restantes têm lacunas/ausência de dados físicos.
- **Integração física:** integração lógica indicada como pronta, mas adapter físico e bindings operacionais constam pendentes. Não é possível afirmar validação operacional completa.

### 3.3 CPS-LAI-03 — Sorting Station

- **Identidade:** `CPS-LAI-03`/`cpslai3`; Asset ID `urn:ufsc:lai:asset:cps-lai-03:sorting`; AAS ID `urn:ufsc:lai:ppu:cps-lai-03:aas`.
- **AAS oficial ativa:** `cpslai3-official-eclass-v1-r3`, versão 1, revisão 3.
- **Classificação funcional experimental aprovada:** AAS 1.3; ECLASS BASIC 16.0; código `36190990`; Class IRDI `0173-1#01-AKL719#020`; categoria `SORTING`; escopo `EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY`.
- **Capabilities/Services:** Sorting, detecção, classificação, roteamento e monitoramento; serviços PPU e de processo correspondentes.
- **Interfaces:** OPC UA `opc.tcp://192.168.1.30:4840`, `READ_ONLY`, escrita `false`; MQTT `cpslai3/*`, REST ainda `FIELD_CONFIRMATION_REQUIRED` na AAS.
- **Mapeamentos:** raízes estruturais foram catalogadas e `OperatingMode` possui NodeId; tags de aplicação e demais bindings estão pendentes. O módulo browse-only limita-se a `Browse/BrowseNext` e sua verificação é offline.
- **Serviços de dados:** MongoDB `cpslai3_db` e API read-only padrão `3103`, desabilitada por padrão até configuração.
- **Governança:** template `SORTING`, ação `ADJUST_SORTING_THRESHOLD`, execução física desabilitada.
- **Indicadores:** OperationalData/Health/OEE representados, em grande parte não inicializados ou sem binding confirmado.
- **Integração física:** há confirmação estrutural parcial, mas não confirmação das tags de aplicação; não está operacionalmente validado como conjunto.

### 3.4 Evidências históricas relatadas — CPS-LAI-01

O pesquisador relata resultados experimentais anteriores à adoção do SDD relativos a: comunicação OPC UA; integração Node-RED/MQTT; aquisição de dados físicos; cálculo de OEE; persistência histórica; e análise cognitiva offline. Nesta revisão, esses itens são registrados como **evidências históricas relatadas pelo pesquisador**, não como resultados novamente observados.

Quando os registros originais ainda não estiverem disponíveis, permanecem pendentes sua recuperação, identificação, contextualização e vinculação a configurações, procedimentos e resultados. O relato não promove automaticamente o CPS-LAI-01 para `VALIDATED` e não permite inferir validação integral do ciclo PPU a partir de validações pontuais de comunicação, aquisição, cálculo, persistência ou análise.

## 4. Gerenciamento do ciclo de vida

O fluxo gerenciado é PPU. `Stop`, `Maintenance` e `Return` aparecem como operações relacionadas a Play; não são uma fase Evolution adicional.

| Passo/estado | Mecanismo observado | Persistência/governança |
| --- | --- | --- |
| Plug | `/api/acsm/plug`, `plugService`, reserva de ciclo, evento/outbox e registro do CPS/AAS | Cria ciclo correlacionado e perfil; stores/repositório preservam identidade e evidência |
| `PENDING_APPROVAL` | Estado inicial de perfil governável | Bloqueia Play até decisão humana válida |
| Aprovação humana | Rotas `/api/governance/cps/[cpsId]/approve` e action approval/rejection | Registra `approvedBy`, `approvedAt`, perfil/ciclo/evento correlacionados |
| `APPROVED` | Perfil autorizado, não comando físico | Gate de Play também exige ciclo `ACTIVE` e identidade consistente |
| Play | `/api/acsm/play`, `playGateService` e autorização confirmada | Projeção somente promove fase lógica quando autorização e correlações coincidem |
| Stop | Estado operacional dentro de Play segundo o catálogo de APIs | Não possui fachada de fase consolidada; não encerra automaticamente o ciclo PPU |
| Maintenance | Evidência distribuída, sem fachada consolidada | Requer governança e evidência; implementação não prova sequência física |
| Return | Transição de retorno direto a Play | Sem fachada consolidada própria |
| Unplug | `unplugLifecycle`, notificação MQTT e orquestração transacional | Valida ciclo ativo, transiciona para `unplug`, fecha perfil/ciclo e registra evidência |

Estados ACSM são projeções lógicas (`plug`, `play`, `unplug`, perfil e ciclo). Estados do CLP, sensores, modos físicos e `OperationalState` possuem outra autoridade e proveniência. A ACSM não deve inferir que uma transição lógica executou uma transição física sem confirmação correspondente.

## 5. AAS e interoperabilidade semântica

- O catálogo oficial mantém referências `ACTIVE`, `HISTORICAL` e `CANDIDATE`; a promoção é explícita e a resolução oficial verifica ID, Asset ID e hash.
- Versões/revisões ativas são CPS-LAI-01 v1/r4, CPS-LAI-02 v1/r3 e CPS-LAI-03 v1/r3. Arquivos históricos e candidatos permanecem separados.
- A aprovação humana e o catálogo autorizado impedem seleção automática por timestamp ou número de revisão.
- ECLASS BASIC 16.0 aparece nas referências oficiais. Placeholders como `FIELD_CONFIRMATION_REQUIRED` não são referências semânticas válidas.
- O reconhecimento funcional implementa diretamente o mapeamento Class IRDI → categoria: `0173-1#01-AKL503#020` → `DISTRIBUTION_CONVEYOR`; `0173-1#01-ACK224#019` → `JOINING`; `0173-1#01-AKL719#020` → `SORTING`. A categoria reconhecida é obtida pelo Class IRDI, independentemente do `cpsId` usado para localizar a regra operacional de comparação.
- Na fase Plug, `cpsSemanticIdentification`, `officialAasSemanticMetadata`, `aasFunctionality` e extractors obtêm identidade, capabilities, services e interfaces para projeção informativa na ACSM. Esse reconhecimento não interfere na decisão transacional do Plug, não altera a governança, não autoriza automaticamente Play e, isoladamente, não comprova compatibilidade funcional.
- A resolução da AAS oficial continua baseada na identidade e no catálogo autorizado, com verificação da referência/hash; o Class IRDI não substitui esse mecanismo.
- O reconhecimento atual depende dos elementos e formatos suportados; elementos ausentes, estruturas não suportadas ou bindings pendentes geram lacunas. Não há base para alegar compreensão semântica universal.
- Identidade coincidente (mesmos AAS/Asset IDs) não comprova integridade documental. A integridade exige a referência autorizada e o hash esperado.
- Nenhum enriquecimento semântico adicional é proposto nesta etapa.

## 6. Monitoramento e conhecimento

| Área | Estado AS-IS e cautela |
| --- | --- |
| `OperationalData` | Estruturado nas AAS e ingerível por MQTT/MongoDB; cobertura física varia por CPS e binding |
| `OperationalState` | Read model ACSM consolida eventos, mas mantém proveniência; não confundir com estado do CLP |
| OEE | Cálculo/projeção local e sistêmica implementados; valores default, sintéticos ou sem dados elegíveis não validam produção real |
| Health | Tópicos e modelos implementados; validade depende de fonte, freshness e integração ativa |
| Cognição | Serviços por CPS e consumer ACSM implementados; ativação por configuração, com consumer backend desabilitado por padrão |
| Analytics | Core e serviço existem; serviço é opt-in e pode persistir em JSON ou MongoDB selecionado explicitamente |
| HCM | Episódios, memória, conhecimento sistêmico, decisões, recuperação, eficácia e recomendações estão implementados em módulos e APIs |
| Contribuição humana | Observações, feedback, decisão e curadoria possuem contratos e proveniência; avaliação humana continua requerida |
| Histórico | Stores JSON, MongoDB por CPS, `acsm_db`/analytics e logs de ciclo coexistem; reconciliação total não foi demonstrada nesta leitura |

Classificação conservadora: módulos e contratos são ativos quando integrados à aplicação; serviços opt-in são **implementados, mas desativados por padrão**; fluxos Evolution e alguns agentes são **experimentais**; o estado vivo de consumers, analytics, Node-RED e persistências é **não verificado** nesta baseline.

## 7. Data Space e Sidecar

- A ACSM implementa papéis de Provider e Consumer, publicação seletiva de recursos, consumer registration, discovery, offer, negotiation/contract e acesso federado.
- `Discovery Data` e contratos pertencem ao plano de controle. O acesso a Operational/Cognitive/PPU/HCM ou production orders ocorre pelo Sidecar/proxy, mediante token e recurso autorizado.
- APIs locais CPS (`3101`–`3103`), ACSM e MES (`3104`) são read-only e aplicam projeções/sanitização; a publicação não torna os dados automaticamente públicos.
- Identidades, Asset IDs, participant IDs, recursos e ofertas são reconciliados para reduzir duplicidade. Resultado de registro deve ser verificado no catálogo e no Sidecar.
- Acesso externo depende de endpoint público alcançável e configuração de rede/túnel. URLs loopback não são acessíveis pela nuvem.
- O repositório contém contratos, templates e lógica de sincronização, mas não confirma o estado atual dos registros federados nem do armazenamento local do Sidecar.
- Relatos sobre Cloudflare, troca de túnel ou inconsistência de armazenamento presentes em documentos são **registros históricos**. Sem consulta ao ambiente vivo, não descrevem o estado atual confirmado.
- Conforme a orientação experimental, publicação, descoberta, negociação, contratação e consumo destinados à tese devem ser executados manualmente pelo pesquisador.

## 8. MES-LAI-01

- Identidade independente `mes-lai-01`/`MES-LAI-01`, papel declarado `federated-provider-consumer`.
- Serviço HTTP fixado na porta `3104`; Compose publica `3104:3104`.
- Interface gráfica estática contém as áreas Overview, Production Orders, Data Space e API Resources.
- `GET /api/status` descreve o serviço; `GET /api/v1/production-orders` expõe três ordens determinísticas e sintéticas.
- O dataset declara proveniência `deterministic-synthetic-dataset`; não representa produção real.
- A API é `READ ONLY`; métodos diferentes de GET recebem `405`. Production orders exigem Bearer Token forte e o Sidecar deve aplicar sua própria autorização por recurso.
- Provider está implementado no serviço local e há templates/fluxos ACSM para registro e acesso. O papel Consumer está apenas declarado; essa declaração não comprova a implementação do comportamento Consumer, e o consumo federado efetivo pelo MES não foi demonstrado.
- Os arquivos da UI e `handler.js` possuem alterações locais não commitadas; esta baseline não as modificou.

**Histórico relatado pelo pesquisador.** A API local e sua autenticação foram validadas; a interface gráfica foi inspecionada; um registro federado foi localizado; e a publicação de `production-orders` foi confirmada no catálogo. A última inspeção relatada do Sidecar indicou ausência de registros locais. Esses pontos são resultados históricos relatados, ainda distintos do estado operacional atual, que não foi verificado nesta revisão. A validação Provider ponta a ponta permanece pendente e o consumo federado pelo MES não foi demonstrado.

## 9. Infraestrutura experimental

| Serviço | Porta/endereço padrão observado | Diretório/entrada | Dependências/persistência |
| --- | --- | --- | --- |
| ACSM Next.js | `127.0.0.1:3000` | `app/`, `package.json` | APIs server-side, MQTT, stores e Mongo conforme configuração |
| Mosquitto Compose | `1883`, WebSocket `9001` | `mosquitto/`, `docker-compose.yml` | Rede `acsm-network` |
| Mosquitto LAI Windows | `1885`, WebSocket `9003` | documentação/configuração local | Credenciais/ACL externas ao Git |
| MongoDB | `127.0.0.1:27017` | serviço Windows; módulos `*-mongodb` | `cpslai1_db`, `cpslai2_db`, `cpslai3_db` e bases sistêmicas conforme config |
| API/adapter CPS-LAI-01; perfil contratual referido como Persistence API da ACSM | `3010` | `services/cps-lai-01` e contratos a confirmar | O código associa `3010` ao adapter/API CPS-LAI-01; a correspondência com a denominação contratual relatada requer confirmação |
| Persistência CPS-LAI-01 | `3011` | `services/cps-lai-01-persistence` | MQTT, MongoDB e spool |
| Query APIs CPS | `3101`, `3102`, `3103` | `services/cps-lai-0*-mongodb` e common | Bearer, MongoDB; desabilitadas por padrão |
| ACSM Data Space API | `3110` | `services/acsm-data-space-api` | Read-only, loopback, Bearer e `acsm_ppu_lai_db`; implementação desabilitada por padrão |
| Sidecar | `3100` no contrato | repositório externo; docs locais | catálogo/Data Space, tokens e upstreams |
| MES-LAI-01 | `3104` | `services/mes-lai-01` | Bearer e Sidecar |
| Node-RED | `1881` operacional; `1882` sugerido para browse isolado | `node-red/` | OPC UA e MQTT; stores/flows próprios |
| Analytics/consumer cognitivo | sem porta única; analytics possui HTTP configurável | `services/acsm-system-analytics`, `services/acsm-cognitive-consumer` | opt-in, MQTT, HCM, JSON ou MongoDB |

As alternativas `1883/9001` e `1885/9003`, assim como os diferentes serviços HTTP, podem representar perfis distintos de deployment, e não necessariamente conflito de configuração. Scripts em `scripts/` e instruções em `docs/ACSM-PPU-LAI-NATIVE-WINDOWS.md` apoiam inicialização e experimentos. `docker-compose.yml` também contém serviços históricos `cps1`, `cps5`, `cps7` e um serviço cognitivo. A correspondência entre perfis, inclusive a nomenclatura da porta `3010`, e a configuração efetivamente utilizada no LAI permanecem pendentes de confirmação. Nenhum script ou serviço foi iniciado neste levantamento.

## 10. Matriz de maturidade

Estados abaixo descrevem somente a evidência disponível. Existência de testes é evidência de implementação de verificação, não de sua execução; quando não há registro de execução recuperado, a limitação é explicitada. Indisponibilidade temporária, configuração pendente ou dependência externa não reduzem, por si, uma funcionalidade implementada para `PARTIALLY_IMPLEMENTED`. `VALIDATED` só é usado com evidência experimental suficientemente delimitada e avaliada; relatos históricos sem referência original recuperada permanecem separados e conservadores.

| Componente/funcionalidade | Evidência da implementação | Implementação | Verificação | Validação experimental | Limitações | Referência |
| --- | --- | --- | --- | --- | --- | --- |
| Frontend ACSM | Páginas, painéis e contexto | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Estado vivo não observado | `app/`, `components/`, `context/CPSContext.js` |
| APIs Plug/Play | Fachadas e testes existentes | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Stop/Maintenance/Return/Unplug sem fachadas equivalentes | `app/api/acsm`, `lib/acsm/apiCatalog.mjs` |
| Ciclo transacional Plug/Unplug | Orquestrador, autoridade, evidência e testes | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Não prova sequência física completa | `lib/governance/transactional*`, `test/transactional-*` |
| Governança e aprovação humana | Perfis, policies, routes e gates | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Estado atual dos perfis não consultado | `lib/governance`, `app/api/governance` |
| Catálogo AAS oficial | Catálogo hash-bound, histórico e candidatos inspecionados nesta revisão | IMPLEMENTED | VERIFIED | NOT_APPLICABLE | Verificação documental focal; testes existentes não foram executados nesta etapa | `lib/evolution/officialAasCatalog.mjs`, `cps-defs/official-history` |
| Reconhecimento semântico Plug | Extração de identidade/capabilities/services | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Limitado aos formatos suportados | `lib/acsm/cpsSemanticIdentification.mjs`, `aasFunctionality.mjs` |
| Classificação funcional ECLASS BASIC 16.0 | Três classificações e escopo de aprovação presentes nas AAS oficiais | IMPLEMENTED | VERIFIED | NOT_APPLICABLE | Aprovação restrita a `EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY`; não cobre bindings | `cps-defs/official-history`, `lib/acsm/cpsSemanticIdentification.mjs` |
| CPS-LAI-01 físico | AAS, mappings, adapter, persistência | PARTIALLY_IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Resultados históricos relatados para OPC UA, Node-RED/MQTT, dados físicos, OEE, persistência e cognição offline aguardam vinculação aos registros originais; não validam o PPU integral | `cps-defs/...01...`, `services/cps-lai-01`, `node-red/` |
| CPS-LAI-02 físico | AAS e estruturas/modo parcialmente confirmados | PARTIALLY_IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Bindings operacionais e escrita pendentes; confirmação física pontual não equivale à validação do CPS | `cps-defs/...02...`, `logger/cps2`, `test/validate-cps-lai-02-*` |
| CPS-LAI-03 físico | AAS e browse estrutural read-only | PARTIALLY_IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Tags de aplicação não identificadas; browse offline não valida operação | `cps-defs/...03...`, `docs/cps-lai-03-browse-only.md` |
| OPC UA READ ONLY | AAS, adapters e bloqueios de escrita | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Configuração viva dos adapters não inspecionada | AAS oficiais, `lib/opcua`, serviços CPS |
| MQTT e read model operacional | Gateway, topics, ingestão e store | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Broker/fluxos não consultados | `lib/acsm/backendMqttClient.mjs`, `operationalReadModel.mjs` |
| Persistência CPS MongoDB | Ingestão, modelos e query APIs | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Bancos e retenção reais não inspecionados | `services/cps-lai-*-mongodb` |
| OEE/Health | Modelos, topics e analytics | PARTIALLY_IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Cobertura física desigual; defaults não são evidência | AAS, `lib/acsm/systemAnalyticsCore.mjs` |
| Cognição dos CPS | Serviços comuns/específicos | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Opt-in; estado de execução não verificado | `services/cps-lai-*-cognitive` |
| HCM sistêmica | Episódios, conhecimento, decisões e histórico | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Qualificação experimental dos conhecimentos não consolidada | `lib/hcm`, `app/api/hcm` |
| System Analytics | Serviço, core e stores JSON/Mongo | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Desabilitado por padrão; resultados vivos não lidos | `services/acsm-system-analytics` |
| Data Space — controle na ACSM | Publicação, discovery, offers e contracts implementados | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Dependência externa e estado atual dos registros impedem verificação ponta a ponta, não a implementação local | `lib/acsm/dataSpace*`, `app/api/data-space` |
| Sidecar — acesso | Contrato proxy/PEP e templates | PARTIALLY_IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Código principal externo; armazenamento atual desconhecido | `docs/CONTRATO-REST-SIDECAR.md`, `docs/registration` |
| Consumo federado | Rotas e agente experimental | PARTIALLY_IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Fluxo real ponta a ponta não demonstrado nesta baseline | `lib/acsm/dataSpaceFederatedAccess.mjs`, `services/cps-lai-03-federated-agent` |
| MES-LAI-01 Provider | UI, status e production orders; histórico relatado de API/autenticação/UI e publicação em catálogo | IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Provider ponta a ponta pendente; registros originais do histórico ainda devem ser vinculados; estado atual não verificado | `services/mes-lai-01`, relato do pesquisador nesta revisão |
| MES-LAI-01 Consumer | Papel `federated-provider-consumer` declarado | NOT_IDENTIFIED | NOT_VERIFIED | PENDING | Declaração de papel não comprova implementação; consumo federado não demonstrado | `services/mes-lai-01`, `docs/registration` |
| Reprodutibilidade experimental | Manifests, reports e docs de experimentos | PARTIALLY_IMPLEMENTED | PARTIALLY_VERIFIED | PENDING | Cobertura e aprovação dos protocolos variam | `docs/experiments`, `scripts/experiments` |

## 11. Confirmações necessárias do pesquisador

1. Quais integrações físicas foram efetivamente executadas e aceitas no LAI, com data, configuração e evidência, para cada CPS.
2. Se a AAS ativa e o catálogo hash-bound refletem a aprovação formal desejada para todas as versões/revisões listadas.
3. Qual adapter Node-RED e quais instâncias de broker/MongoDB constituem o ambiente experimental vigente.
4. Estado atual dos perfis de governança, ciclos PPU, bancos, consumers cognitivos e System Analytics.
5. Estado atual do Sidecar, endpoint público, registros federados, contratos e sincronização de recursos.
6. Se houve demonstração ponta a ponta de consumo federado por ACSM, CPS-LAI-03 ou MES-LAI-01 que ainda não esteja documentada no repositório.
7. Quais registros de experimentos existentes podem ser promovidos de evidência técnica para validação experimental aprovada.
8. Onde estão os registros originais das evidências históricas relatadas para CPS-LAI-01 e MES-LAI-01, para recuperação e vinculação.
9. Qual contrato denomina o serviço da porta `3010` como Persistence API da ACSM e como ele se relaciona com o adapter CPS-LAI-01 identificado no código.

## 12. Limitações do levantamento

O levantamento foi focal, baseado somente em código, configurações não sensíveis, manifestos, scripts, testes e documentação disponíveis. Não incluiu auditoria exaustiva, leitura de credenciais ou `.env.local`, execução de testes/builds, conexão a PLC/OPC UA/MQTT/MongoDB, inspeção do Sidecar externo, consulta ao Data Space ou verificação de túneis. Arquivos podem refletir fases históricas distintas e algumas documentações apresentam divergências de portas, deployment e maturidade. Portanto, estados operacionais atuais e resultados físicos exigem confirmação externa e aprovação do pesquisador.
