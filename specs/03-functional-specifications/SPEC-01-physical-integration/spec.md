# SPEC-01 — Infraestrutura e integração física dos CPS no LAI

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Etapa:** SDD-03.1 — Functional Specifications  
**Data:** 2026-12-15  
**Escopo:** preparação documental da validação presencial; nenhuma operação autorizada por este documento

## 1. Objetivo e fontes

Especificar a infraestrutura e os mecanismos necessários para integrar, em modo somente leitura, os ativos físicos `CPS-LAI-01`, `CPS-LAI-02` e `CPS-LAI-03` aos respectivos CPS e à ACSM no LAI/UFSC. O resultado esperado é tornar observável o percurso do dado físico, sua transformação, publicação, recepção e persistência aplicável, preservando identidade, proveniência e separação de responsabilidades.

Fontes normativas: requisitos aprovados em `specs/02-requirements/requirements.md`, versão 1.0. Fontes de restrição e contexto: README, Constitution, Prototype Baseline, fundamentos científicos e rastreabilidade aprovados. Foram consultados focalmente as AAS oficiais ativas, mappings, flows Node-RED OPC UA/MQTT, contratos de persistência, read model ACSM, exemplos não sensíveis de configuração e documentação de deployment. A existência desses artefatos não é evidência de funcionamento atual.

## 2. Rastreabilidade normativa

| Requisito aprovado | Aplicação nesta especificação |
| --- | --- |
| REQ-ARC-001 | Separar CPS, ACSM e infraestrutura; observar isolamento na entrada/retirada de CPS. |
| REQ-ARC-002 | Integração modular, desacoplada e incremental de um, dois e três CPS, sem alegação de escalabilidade industrial. |
| REQ-INT-001 | Encapsular heterogeneidade física por wrapper/adapter do CPS. |
| REQ-INT-002 | Distinguir estado físico do CLP, estado lógico do CPS e projeção da ACSM. |
| REQ-AAS-001 | Resolver identidade e AAS oficial autorizada de cada CPS. |
| REQ-SEM-001 | Preservar escopo e evidência das referências semânticas verificadas. |
| REQ-SEM-002 | Não tratar descrição de capacidade como binding ou disponibilidade física. |
| REQ-SEM-003 | Validar sintaxe, estrutura, tipos, campos e versões dos contratos trocados. |
| REQ-GOV-001 | Manter decisões e bloqueios governados; esta SPEC não autoriza ação física. |
| REQ-GOV-002 | Separar Play lógico de autorização física e preservar `READ_ONLY`. |
| REQ-MON-001 | Coletar e contextualizar estado/condições locais com timestamps, qualidade e proveniência. |
| REQ-MON-002 | Receber na ACSM informações por CPS sem apagar a proveniência local. |
| REQ-PER-001 | Persistir histórico quando o serviço aplicável fizer parte do perfil aprovado. |
| REQ-PER-002 | Distinguir origem real/simulada/sintética e temporalidade atual/histórica/reexecutada. |
| REQ-QOS-001 | Tornar observáveis atraso, perda, indisponibilidade, conflito e ausência de atualização. |

## 3. Arquitetura de integração

```text
Ativo físico → CLP Siemens S7-1500 → servidor OPC UA (READ_ONLY)
             → adapter/wrapper CPS (principalmente Node-RED)
             → contratos OperationalData/Status/Health/OEE
             → MQTT/Mosquitto → ingestão/read model ACSM → interface ACSM
                              ↘ persistência histórica aplicável
```

### 3.1 Responsabilidades

- **Ativo/CLP:** autoridade sobre sinais e estado físico; expõe nós OPC UA. A SPEC não altera lógica, parâmetros ou tags.
- **CPS/adapter:** conecta ao endpoint próprio, lê somente bindings confirmados, valida tipo/qualidade, encapsula peculiaridades do ativo, constrói contratos com identidade e timestamps e publica em tópicos exclusivos.
- **Node-RED:** adapter principal documentado para os CPS físicos; flows `cps-lai-0*-opcua-mqtt.json`. Flows temporários, sintéticos e cognitivos não comprovam integração física.
- **MQTT/Mosquitto:** transporte desacoplado de dados/status; identidade do CPS deve permanecer no tópico e payload.
- **ACSM:** consome e projeta informações; não controla o CLP, não converte estado lógico em estado físico e rejeita/qualifica mensagens inválidas ou antigas conforme contrato.
- **Persistência:** registra mensagem e projeção com proveniência quando incluída no perfil; falha de persistência não pode ser apresentada como ausência de falha de aquisição.
- **REST:** disponibiliza consulta read-only (`3101`–`3103` quando habilitadas) e, no adapter de referência CPS-LAI-01, descrição/AAS/dados/health. REST não é caminho de comando físico nesta SPEC.

### 3.2 Separação de fluxos

| Fluxo | Conteúdo | Regra desta SPEC |
| --- | --- | --- |
| Operacional | OPC UA read → dados/status/health/OEE → MQTT → ACSM/persistência | Permitido somente após confirmação presencial do perfil e do binding. |
| Comando | MQTT `*/cmd` → guard → eventual OPC UA write | Fora de escopo; `ALLOW_OPCUA_WRITES=false`; nenhuma escrita ou movimento. |
| Lógico ACSM | ciclo/Play/read model | Não comprova mudança física. |
| Evidência | logs, capturas, manifests, registros históricos | Deve declarar origem e não ser misturada ao dado operacional. |

### 3.3 Níveis complementares de integração física

Os níveis abaixo são classificações operacionais desta SPEC para registrar progresso e cobertura; não constituem novas propriedades científicas da tese nem substituem os requisitos aprovados.

| Nível | Resultado observável | Cobertura a registrar |
| --- | --- | --- |
| Nível 1 — Conectividade OPC UA | Sessão read-only e leitura bem-sucedida de nó esperado com qualidade válida para o cenário | Endpoints/nós efetivamente alcançados por CPS; não comprova aquisição operacional completa |
| Nível 2 — Aquisição de dados físicos | Campos físicos do cenário são adquiridos por bindings confirmados e mantêm tipo, unidade, qualidade e timestamps | Matriz de campos confirmados, pendentes e indisponíveis; percentual/razão apenas se o denominador tiver sido previamente definido |
| Nível 3 — Integração físico-digital | Dados físicos confirmados percorrem contrato CPS, MQTT e ACSM com identidade e proveniência preservadas | Campos observados ponta a ponta, tópicos e projeções por CPS |
| Nível 4 — Monitoramento operacional | O conjunto de dados é suficiente para os indicadores e serviços explicitamente previstos no cenário | Entradas disponíveis por indicador/serviço, fórmulas/regras, ausências e limitações |

O nível atingido deve ser registrado individualmente por CPS. Um CPS pode atingir nível diferente dos demais. Nível inferior ou cobertura parcial deve ser descrito como integração parcial, nunca como validação completa do CPS ou do modelo.

### 3.4 Confirmação de novos bindings

O processo obrigatório é:

```text
descoberta OPC UA READ_ONLY
→ confirmação física supervisionada
→ proposta de mapping
→ aprovação do pesquisador
→ alteração controlada posterior
→ registro da nova configuração experimental
→ execução dos critérios de aceitação
```

- **Sessão de descoberta:** identifica candidatos e registra NodeId, BrowseName, tipo, qualidade e timestamps, sem atribuir significado físico não observado.
- **Preparação técnica:** correlaciona a observação supervisionada, propõe o mapping e submete-o à aprovação; não produz `PASS` de validação.
- **Sessão de validação:** utiliza somente AAS, mapping, flow e configuração previamente aprovados e congelados para a sessão.

Não se modifica mapping ou AAS durante execução experimental para obter `PASS`. Novo binding exige mudança controlada fora da sessão, aprovação do pesquisador, versionamento/registro da configuração e nova execução dos critérios aplicáveis. Nenhuma dessas alterações é realizada nesta etapa documental.

## 4. Perfil experimental de deployment

### 4.1 Inventário e classificação

| Serviço/dependência | Porta/endereço observado | Diretório/entrada | Classificação na SPEC-01 | Situação da configuração |
| --- | --- | --- | --- | --- |
| CLP/OPC UA CPS-LAI-01 | `opc.tcp://192.168.1.10:4840` | AAS/mapping | Indispensável | Documentado; confirmar endpoint, namespace, segurança e licença no LAI. |
| CLP/OPC UA CPS-LAI-02 | `opc.tcp://192.168.1.20:4840` | AAS/mapping | Indispensável | Documentado; confirmar presencialmente. |
| CLP/OPC UA CPS-LAI-03 | `opc.tcp://192.168.1.30:4840` | AAS/mapping | Indispensável | Documentado; confirmação técnica parcial histórica. |
| Node-RED | `1881`; `1882` sugerido para browse isolado | `node-red/`, `node-red/lai/flows` | Indispensável para o adapter principal documentado | Portas documentadas; instância/flows ativos devem ser confirmados. |
| Mosquitto Compose | MQTT `1883`, WS `9001` | `docker-compose.yml`, `mosquitto/` | Indispensável se este perfil for escolhido | Confirmado em configuração de Compose; não selecionar automaticamente. |
| Mosquitto Windows LAI | MQTT `1885`, WS `9003` | configuração externa/documentação LAI | Indispensável se este perfil for escolhido | Documentado e histórico; estado presencial pendente. |
| ACSM Next.js/backend MQTT | `127.0.0.1:3000` | `app/`, `lib/acsm/backendMqttClient.mjs` | Indispensável para recepção/visualização ACSM | Código/documentação; instância e broker efetivos pendentes. |
| MongoDB | `127.0.0.1:27017` | serviço externo | Necessário para persistência MongoDB | Documentado; serviço/base/retention devem ser confirmados. |
| Persistência CPS-LAI-01 | `3011` | `services/cps-lai-01-persistence` | Necessário quando persistência integrar o cenário | Código/documentação; não iniciado/verificado nesta etapa. |
| Query APIs CPS | `3101`, `3102`, `3103` | `services/cps-lai-0*-mongodb` | Necessário para verificar consulta persistida quando aplicável | Read-only e desabilitadas por padrão até configuração. |
| Adapter Node.js CPS-LAI-01 | `3010` | `services/cps-lai-01` | Opcional/alternativo | Código associa `3010` ao adapter; documentação declara alternativa inativa; nomenclatura contratual pendente. |
| Serviços cognitivos/analytics | variável | `services/cps-lai-*-cognitive`, `services/acsm-*` | Opcional; fora da integração física básica | Opt-in; não ativar nesta SPEC. |
| Data Space/Sidecar/Cloudflare/MES | várias/externas | artefatos próprios | Experimentos posteriores | Não necessários nem permitidos nesta validação básica. |

Scripts e instruções existentes podem apoiar futura inicialização (`docs/ACSM-PPU-LAI-NATIVE-WINDOWS.md` e scripts do repositório), mas esta SPEC não os executa nem os declara perfil oficial. Antes do experimento, o pesquisador deve escolher e registrar um único perfil coerente, sem iniciar segunda instância de broker, MongoDB ou adapter.

### 4.2 Confirmações presenciais obrigatórias

Rede/IPs e alcançabilidade; endpoints e políticas OPC UA; namespace real; instância e versão dos flows Node-RED; perfil MQTT (`1883/9001` ou `1885/9003`); credenciais injetadas sem registro; broker consumido pela ACSM; bases MongoDB; serviços efetivamente necessários; porta/natureza do serviço `3010`; relógios; AAS ativa/hash; mappings carregados; e autoridade de segurança do laboratório.

## 5. Especificação individual dos CPS

Estados documentais usados: `CONFIRMED_HISTORICAL` exige evidência histórica declarada na AAS/Baseline, ainda sujeita à recuperação/qualificação; `DOCUMENTED_NOT_VERIFIED` indica valor presente em artefato, não observado agora; `FIELD_CONFIRMATION_REQUIRED` impede uso como binding; `NOT_APPLICABLE` indica ausência legítima do atributo.

### 5.1 CPS-LAI-01 — Distribution/Conveyor

| Item | Especificação conhecida |
| --- | --- |
| Identidade | `CPS-LAI-01` / runtime `cpslai1` |
| Asset ID | `urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor` |
| AAS oficial | `cpslai1-official-eclass-v1-r4`, AAS v1/r4; `urn:ufsc:lai:ppu:cps-lai-01:aas` |
| Ativo/CLP | Distribution/Conveyor Station; Siemens SIMATIC S7-1500 CPU 1512C-1 PN documentado |
| OPC UA | `opc.tcp://192.168.1.10:4840` |
| Adapter/flow | Node-RED principal: `node-red/lai/flows/cps-lai-01-opcua-mqtt.json`; runtime Node.js `services/cps-lai-01` é alternativa documentada como inativa |
| MQTT | `cpslai1/data`, `sensordata`, `status`, `health`, `oee`; `cmd`/`ack` existem, mas comandos ficam fora de escopo |
| Persistência | `services/cps-lai-01-persistence` (`3011`) e Mongo/query API `3101`, conforme perfil aprovado |
| Lacunas | Revalidar runtime dos mappings, recuperar evidências históricas, confirmar semântica de sinais adicionais, perfil do broker, adapter ativo e origem física de Health/OEE. |

#### Bindings CPS-LAI-01

| Campo lógico | Tag ou BrowseName | NodeId | Tipo de dado | Unidade | Modo | Destino no contrato | Fonte | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PieceAtEntry | `G1BG1` | `ns=3;s="G1BG1"` | Boolean (AAS) | N/A | READ | OperationalData.PieceAtEntry | AAS v1/r4 | DOCUMENTED_NOT_VERIFIED |
| PieceAtMiddle | `G1BG2` | `ns=3;s="G1BG2"` | Boolean | N/A | READ | OperationalData.PieceAtMiddle | AAS v1/r4 | DOCUMENTED_NOT_VERIFIED |
| PieceAtExit | `G1BG3` | `ns=3;s="G1BG3"` | Boolean; lógica reversa documentada | N/A | READ | OperationalData.PieceAtExit | AAS v1/r4 | DOCUMENTED_NOT_VERIFIED |
| SlideRetracted | `C2BG1` | `ns=3;s="C2BG1"` | Boolean | N/A | READ | OperationalData.SlideRetracted | AAS v1/r4 | DOCUMENTED_NOT_VERIFIED |
| SlideExtended | `C2BG2` | `ns=3;s="C2BG2"` | Boolean | N/A | READ | OperationalData.SlideExtended | AAS v1/r4 | DOCUMENTED_NOT_VERIFIED |
| MagazineFeedSensor | `C2BG3` | `ns=3;s="C2BG3"` | Boolean | N/A | READ | OperationalData.MagazineFeedSensor | AAS v1/r4; semântica pendente | FIELD_CONFIRMATION_REQUIRED |
| EmergencyStopInput | `SF5` | `ns=3;s="SF5"` | Não declarado no binding | N/A | READ | Health/segurança, relação a confirmar | AAS v1/r4 | FIELD_CONFIRMATION_REQUIRED |
| AutoEnabled | `xMEnAuto` | `ns=3;s="xMEnAuto"` | Não declarado no binding | N/A | READ | Status/OperationMode, relação a confirmar | AAS v1/r4 | FIELD_CONFIRMATION_REQUIRED |
| StartProcess | `xMStartProcess` | `ns=3;s="xMStartProcess"` | Não declarado no binding | N/A | READ | OperationalData, significado a confirmar | AAS v1/r4 | FIELD_CONFIRMATION_REQUIRED |
| ProcessBusy | `xMProcessBusy` | `ns=3;s="xMProcessBusy"` | Não declarado no binding | N/A | READ | Status, significado a confirmar | AAS v1/r4 | FIELD_CONFIRMATION_REQUIRED |
| AlarmSignal | `ALARMS` | `ns=3;s="ALARMS"` | Não declarado no binding | N/A | READ | Health/Status, transformação a confirmar | AAS v1/r4 | DOCUMENTED_NOT_VERIFIED |
| GoodPieceCount | endereço `%MW14` | Não documentado | UInt16 no mapping-exemplo | count | READ pretendido | OperationalData.GoodPieceCount/OEE derivado | AAS + mapping-exemplo | FIELD_CONFIRMATION_REQUIRED |
| BadPieceCount | endereço `%MW16` | Não documentado | UInt16 no mapping-exemplo | count | READ pretendido | OperationalData.BadPieceCount/OEE derivado | AAS + mapping-exemplo | FIELD_CONFIRMATION_REQUIRED |
| TotalPieceCount | endereço `%MW50` | Não documentado | UInt16 no mapping-exemplo | count | READ pretendido | OperationalData.TotalPieceCount/OEE derivado | AAS + mapping-exemplo | FIELD_CONFIRMATION_REQUIRED |
| ProcessingTimeMs | endereço `%MD20` | Não documentado | UInt32 no mapping-exemplo | ms | READ pretendido | OperationalData.ProcessingTimeMs/OEE derivado | AAS + mapping-exemplo | FIELD_CONFIRMATION_REQUIRED |
| Comandos Play/Stop/Reset/etc. | Não confirmado | `FIELD_CONFIRMATION_REQUIRED` | Não confirmado | N/A | WRITE desabilitado | Nenhum nesta SPEC | AAS/flow | FIELD_CONFIRMATION_REQUIRED |

### 5.2 CPS-LAI-02 — Joining

| Item | Especificação conhecida |
| --- | --- |
| Identidade | `CPS-LAI-02` / runtime `cpslai2` |
| Asset ID | `urn:ufsc:lai:asset:cps-lai-02:joining-station` |
| AAS oficial | `cpslai2-official-eclass-v1-r3`, AAS v1/r3; `urn:ufsc:lai:ppu:cps-lai-02:aas` |
| Ativo/CLP | Joining Station; Siemens CPU 1512C-1 PN documentado |
| OPC UA | `opc.tcp://192.168.1.20:4840`, `READ_ONLY`, write `false` |
| Adapter/flow | `node-red/lai/flows/cps-lai-02-opcua-mqtt.json`; mappings em `node-red/lai/config/cps-lai-02-field-mapping.json` |
| MQTT | Flow físico consultado publica `cpslai2/data`; demais tópicos declarados na AAS/documentação devem ser confirmados antes de uso |
| Persistência | Mongo `cpslai2_db`, query API `3102`, desabilitada por padrão até configuração |
| Lacunas | Todos os bindings operacionais além dos marcadores de modo; tipos/unidades/NodeIds; contratos de status/health/OEE; flow e tópicos efetivamente ativos. |

#### Bindings CPS-LAI-02

| Campo lógico | Tag/BrowseName | NodeId | Tipo | Unidade | Modo | Destino | Fonte | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| OperationMode: Manual | `sys_man` | `ns=3;s="sys_man"` | Boolean | N/A | READ | OperationalData.OperationMode (derivado) | AAS v1/r3 | CONFIRMED_HISTORICAL |
| OperationMode: Automatic | `sys_sup` | `ns=3;s="sys_sup"` | Boolean | N/A | READ | OperationalData.OperationMode (derivado) | AAS v1/r3 | CONFIRMED_HISTORICAL |
| OperationMode: Step-by-Step | `sys_man2` | `ns=3;s="sys_man2"` | Boolean | N/A | READ | OperationalData.OperationMode (derivado) | AAS v1/r3 | CONFIRMED_HISTORICAL |
| OperatingMode alternativo | `OperatingMode` | `ns=3;s=OperatingMode` | Int32 | N/A | READ | Não usar sem reconciliar com marcadores físicos | mapping Node-RED | DOCUMENTED_NOT_VERIFIED |
| PieceAtEntry | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData.PieceAtEntry | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| PiecePositioned | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData.PiecePositioned | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| PieceAtExit | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData.PieceAtExit | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| JoiningReady/Active/Completed/Error | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData homônimo | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| JoiningForce/JoiningPressure | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData homônimo | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| Good/Bad/TotalPieceCount | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData/OEE derivado | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| ProcessingTimeMs | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData/OEE derivado | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| Alarm/Fault | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | Health/Status | mapping | FIELD_CONFIRMATION_REQUIRED |
| Play/Stop/Reset | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | Nenhum nesta SPEC | mapping | FIELD_CONFIRMATION_REQUIRED |

### 5.3 CPS-LAI-03 — Sorting

| Item | Especificação conhecida |
| --- | --- |
| Identidade | `CPS-LAI-03` / runtime `cpslai3` |
| Asset ID | `urn:ufsc:lai:asset:cps-lai-03:sorting` |
| AAS oficial | `cpslai3-official-eclass-v1-r3`, AAS v1/r3; `urn:ufsc:lai:ppu:cps-lai-03:aas` |
| Ativo/CLP | Sorting Station; SIMATIC S7-1500 CPU 1512C-1 PN documentado |
| OPC UA | `opc.tcp://192.168.1.30:4840`, `READ_ONLY`, write `false` |
| Adapter/flow | `cps-lai-03-opcua-mqtt.json`; browse isolado/documentado e flow de descoberta read-only disponíveis |
| MQTT | Flow consultado contém `cpslai3/data`, `status`, `oee`, `lifecycle`, `experimental-metrics`; confirmar perfil físico e não usar valores sintéticos como físicos |
| Persistência | Mongo `cpslai3_db`, query API `3103`, desabilitada por padrão até configuração |
| Lacunas | Tags de aplicação não expostas pelo browse atual; semântica de `OperatingMode`; bindings, tipos e unidades dos campos de processo. |

#### Bindings CPS-LAI-03

| Campo lógico | Tag/BrowseName | NodeId | Tipo | Unidade | Modo | Destino | Fonte | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| OperatingModeRaw | `OperatingMode` | `ns=3;s=OperatingMode` | Int32 | N/A | READ | OperationalData.OperatingModeRaw | AAS/mapping | CONFIRMED_HISTORICAL |
| OperationMode interpretado | derivado de `OperatingMode` | mesmo acima | String derivada | N/A | derivado | OperationalData.OperationMode | AAS; semântica pendente | FIELD_CONFIRMATION_REQUIRED |
| PieceAtEntry/PieceAtExit | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData homônimo | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| PieceDetected/PieceClassified | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData homônimo | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| SortingReady/Active/Completed/Error | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData homônimo | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| ClassificationResult/Destination | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData homônimo | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| SortingThreshold | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData.SortingThreshold | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| Good/Rejected/TotalPieceCount | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData/OEE derivado | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| ProcessingTimeMs | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | OperationalData/OEE derivado | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| Alarm/Fault | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | Health/Status | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| Play/Stop/Reset | Não confirmado | Não confirmado | Não confirmado | Não confirmado | UNBOUND | Nenhum nesta SPEC | AAS/mapping | FIELD_CONFIRMATION_REQUIRED |
| Candidatas `B1BG1`, `B1BG3`, `G1BG3`, `G1MB1–3` | nomes candidatos de monitoramento | NodeIds homônimos preparados | A confirmar | N/A | READ supervisionado | Nenhum até validação semântica | flow de descoberta | FIELD_CONFIRMATION_REQUIRED |

## 6. Contratos de dados

| Contrato | Conteúdo mínimo observável | Natureza/origem permitida | Dependências/lacunas |
| --- | --- | --- | --- |
| OperationalState | `cpsId`, estado observado, timestamp, fonte/evidência | Informação derivada; não equivale ao estado lógico de ciclo nem à fase PPU | Regra de derivação e autoridade devem ser registradas. |
| OperationalData | campos físicos normalizados, tipo, unidade, qualidade, validade, `sourceTimestamp`, `serverTimestamp`, `receivedAt`, stale | Dado físico medido quando binding confirmado; caso contrário indisponível | CPS-LAI-02/03 majoritariamente pendentes. |
| Health | disponibilidade de comunicação, condição técnica, campos stale/invalid, timestamp | Informação derivada do canal e/ou sinais confirmados | `unknown` é aceitável; não inferir saúde física sem evidência. |
| OEE | availability/performance/quality, instante e estado da evidência | Valor calculado somente a partir de entradas qualificadas; sintético/default deve ser rotulado | Origem física e fórmulas precisam confirmação; defaults não são medições. |
| Status | identidade, integração, disponibilidade, estado observado, timestamp | Informação técnica derivada do adapter e mensagens | Ausência de mensagem não significa estado normal. |
| Eventos/timestamps | `cpsId`, evento/campo, timestamps de origem/servidor/publicação/recepção, qualidade/proveniência | Medido/derivado conforme campo | Relógios e ordem temporal devem ser qualificados. |

Categorias obrigatórias no registro: `PHYSICAL_MEASURED`, `DERIVED_INFORMATION`, `CALCULATED_VALUE`, `SYNTHETIC_OR_DEFAULT`, `UNAVAILABLE`. A categoria não substitui `current/historical/replayed`; ambas as dimensões devem ser registradas.

## 7. Comportamento esperado

1. O pesquisador aprova o perfil e confirma que escrita está desabilitada.
2. O adapter resolve apenas o endpoint e os bindings read-only confirmados do seu CPS.
3. Cada amostra preserva valor bruto/normalizado, tipo, unidade aplicável, qualidade e timestamps disponíveis.
4. O adapter rejeita ou qualifica amostra incompatível, inválida ou stale e não a converte em estado normal.
5. O CPS constrói contrato com `cpsId` e tópico exclusivos e publica no broker aprovado.
6. A ACSM recebe, valida identidade/estrutura/temporalidade e projeta sem apagar a proveniência nem confundir fase lógica e estado físico.
7. Quando incluída, a persistência registra mensagem/projeção e permite consulta read-only correlacionada.
8. A integração incremental não deve misturar identidades, tópicos, mappings ou estados; o impacto sobre os participantes já ativos deve ser registrado.

A heterogeneidade fica encapsulada no mapping/adapter de cada CPS; a ACSM recebe contratos comuns e não acessa diretamente os CLPs.

## 8. Falhas e exceções

| Condição | Comportamento esperado | Evidência |
| --- | --- | --- |
| CLP/endpoint indisponível | Adapter informa indisponibilidade/desconexão; não publica valor default como físico. | Estado da conexão e timestamps. |
| Falha OPC UA | Marcar canal degradado/erro; preservar último valor como histórico/stale, não atual. | StatusCode, erro e transição. |
| NodeId inexistente | Rejeitar binding/amostra e manter `FIELD_CONFIRMATION_REQUIRED`; não buscar substituto por semelhança. | NodeId solicitado e erro. |
| Dado/tipo/qualidade inválidos | Não alimentar projeção física válida; registrar motivo. | Valor, tipo, status e validação. |
| Broker indisponível | Sinalizar falha de publicação; não afirmar recepção pela ACSM. | Erro/reconexão e lacuna temporal. |
| Mensagem ausente/desatualizada | Detectar ausência/freshness; marcar stale/indisponível. | Último timestamp e momento de detecção. |
| Persistência indisponível | Identificar falha separadamente da aquisição/transporte; não afirmar histórico completo. | Erro e período afetado. |
| Perda/restabelecimento | Registrar início/fim, mensagens perdidas ou não determináveis e nova amostra; não presumir recuperação implementada. | Timeline de desconexão/reconexão. |
| Conflito de identidade/tópico | Rejeitar ou isolar mensagem; não sobrescrever outro CPS. | Payload/tópico sanitizados e decisão. |

## 9. Limites e segurança

- OPC UA `READ_ONLY` por padrão; `ALLOW_OPCUA_WRITES=false` quando aplicável.
- Nenhum comando, movimento, alteração de parâmetro, lógica, tag ou CLP é autorizado.
- A ACSM não inicia movimento físico e não acessa diretamente o CLP.
- Operação física, quando necessária para variar sinais, será executada somente pelo responsável autorizado do laboratório, sob procedimento de segurança aprovado e fora da autoridade do software desta SPEC.
- Play lógico não autoriza atuação física.
- Estados ACSM/CPS/CLP devem manter nomes, fontes e timestamps distintos.
- Credenciais não integram documentos/evidências; apenas nomes de variáveis e referências protegidas.
- Data Space, Sidecar, Cloudflare, MES e cognição estão fora da condição de sucesso desta integração básica.
- Resultados com até três CPS demonstram apenas o cenário delimitado; não sustentam generalização de escalabilidade industrial.
