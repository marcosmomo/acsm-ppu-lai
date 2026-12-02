# DEMO TEMP — CPS-LAI-01 — ACSM PPU

Fluxo temporário, independente e descartável para produzir screenshots do funcionamento geral do protótipo. Toda telemetria, OEE e Health gerados são **sintéticos** e não constituem evidência de validação física dos CLPs do LAI.

Arquivo importável: `flows/cps-lai-01-demo-temporary.json`.

## Segurança e isolamento

- Regra de compatibilidade: o fluxo DEMO deve adaptar seus próprios payloads aos contratos vigentes. É proibido alterar `CPSContext`, Analytics, APIs ACSM, persistência, serviço cognitivo ou qualquer outro consumidor para aceitar uma incompatibilidade introduzida pela demonstração. Quando a compatibilidade não puder ser obtida apenas no fluxo, a diferença será registrada como limitação e o consumidor permanecerá inalterado.
- A aba é importada com `disabled=true`.
- Habilitar a aba e fazer Deploy não inicia publicação: o relógio tem `once=false` e o construtor rejeita ticks enquanto `START PUBLICATION` não tiver sido acionado manualmente.
- Há um único relógio, com período de 2000 ms. Uma troca de cenário enquanto a publicação está ativa produz um snapshot imediato adicional para atualizar a interface.
- O fluxo usa apenas contexto local com prefixo `cpslai1_demo_temp_`; não usa contexto global nem variáveis de outra aba.
- Todos os IDs começam por `cpslai1_demo_temp_` e não coincidem com os IDs do emulador operacional.
- Não existem nós OPC UA, MQTT In, HTTP Request, escrita em CLP, chamadas de API, comandos PPU ou máquina de estados PPU.
- Os quatro Debug estão desabilitados. Os MQTT Out usam QoS 1 e `retain=false`.
- O broker existente `127.0.0.1:1883` é referenciado sem credenciais. Nenhum broker ou armazenamento adicional é criado.

## Auditoria dos contratos MQTT

A auditoria comparou o emulador operacional, o validador de persistência e o normalizador cognitivo existentes. O fluxo preserva:

O fluxo **reutiliza os contratos existentes**; não introduz schema, versão de API, namespace MQTT, identificador de CPS ou modelo de estado paralelo. As autoridades usadas são o validador `services/cps-lai-01-persistence/src/contracts.js`, o normalizador `services/cps-lai-01-cognitive/contracts.js`, o consumo real do `CPSContext`, a apresentação do Analytics e a semântica do emulador/adapter existentes. A suíte importa diretamente os dois módulos de contrato e valida os snapshots gerados, evitando uma cópia independente das regras no teste.

Esses consumidores são tratados como interfaces imutáveis para esta entrega. Nenhuma flexibilização de validação, alias novo, exceção para DEMO ou mudança de comportamento foi introduzida neles.

Os campos adicionais `producerComponent`, `evidenceOrigin`, `scenario`, `sequence` e `note` são metadados compatíveis acrescentados ao mesmo envelope JSON. Eles não substituem nem renomeiam campos obrigatórios e não criam um contrato demonstrativo separado.

| Tópico | Estrutura usada |
| --- | --- |
| `cpslai1/data` | `schemaVersion`, `cpsId=cpslai1`, `timestamp`, `source=OPC_UA`, `data`, `evidence`; a origem real é explicitada por `producerComponent` e `evidenceOrigin`. `source=OPC_UA` é mantido por compatibilidade com o contrato de ingestão, não como alegação de leitura física. |
| `cpslai1/status` | `operationMode`, `operationalState`, evidências separadas, `integrationState`, `availability` e comunicação. Não contém `lifecyclePhase`. |
| `cpslai1/oee` | `calculationState`, bloco `oee` normalizado, `time`, `production`, `reference`, política de Performance e política de Quality. |
| `cpslai1/health` | `health`, `current`, `score` na escala 0–100, `healthState`, `healthType=OPERATIONAL_HEALTH`, `communication` e `evidence`. |

Todos incluem `producerComponent=CPS_LAI_01_TEMP_DEMO` e `evidenceOrigin=DEMONSTRATION_SYNTHETIC`. O contrato atual de persistência preserva o payload integral; consumidores que projetem apenas um subconjunto de campos podem descartar a marcação de origem. Essa limitação não foi corrigida porque isso exigiria modificar a implementação principal.

### Contratos de operação, estados e identificação do CPS

A identificação foi conferida na configuração ACSM, no AAS revisado, nos validadores de persistência e no consumidor de contexto:

- Identificador runtime canônico: `cpslai1`. É o `defaultCpsId` da ACSM, pertence a `managedCpsIds` e corresponde ao `runtimeId`/`baseTopic` do AAS. A forma humana `CPS-LAI-01` é normalizada pela aplicação para `cpslai1`.
- Nome técnico: `DistributionConveyorStationLAI`. Nome de apresentação: `CPS-LAI-01 – Distribution/Conveyor Station`.
- Todos os quatro payloads usam obrigatoriamente `cpsId: "cpslai1"`; não foi criado um CPS demonstrativo paralelo.
- O contrato físico de `operationMode` aceita `INIT`, `MANUAL`, `STEP_BY_STEP`, `AUTOMATIC` e `UNKNOWN`. A demonstração usa somente `AUTOMATIC`, `STEP_BY_STEP` e `MANUAL`.
- O consumidor de `cpslai1/status` lê `operationalState` separadamente e normaliza `RUNNING`, `STOPPED` e `MAINTENANCE` para os estados internos `running`, `stopped` e `maintenance`.
- `operationModeEvidence` e `operationalStateEvidence` permanecem separados e marcados como seleção demonstrativa, sem alegar evidência física validada.
- Para CPS-LAI-01, o consumidor de status deliberadamente não aceita `lifecyclePhase` como autoridade de ciclo PPU. O fluxo reforça essa separação omitindo `lifecyclePhase` em todos os payloads.
- `MANUAL/STOPPED` e `AUTOMATIC/STOPPED` continuam estados operacionais; não são convertidos em `unplugged`. `STEP_BY_STEP/MAINTENANCE` não dispara nem confirma a fase PPU Maintenance.

Há uma diferença intencional em relação à derivação física: a rotina física só infere RUNNING/STOPPED a partir de AUTOMATIC + atividade de sensores e trata MANUAL sem evidência produtiva como desconhecido. Neste fluxo, os pares solicitados são cenários explícitos selecionados pelo operador, identificados como demonstração sintética. Por isso `MANUAL/STOPPED` é publicado explicitamente e nunca apresentado como inferência física.

### Campos necessários para exibição no Analytics

O caminho auditado foi `cpslai1/oee` → normalização local do `CPSContext` → registro do CPS → `CPSAnalyticsFromContext`/`CPSDashboard`. Os campos efetivamente necessários ou consumidos são:

| Área visual | Campos publicados/consumidos |
| --- | --- |
| Identificação e roteamento | `cpsId`, `cpsName`, tópico MQTT e `timestamp`. O timestamp deve ser válido e estritamente mais novo que o snapshot já aceito. |
| Cards principais | `oee.current`, `oee.availability`, `oee.performance`, `oee.quality`, todos na escala 0–1 quando o cálculo está disponível. O normalizador também cria os aliases internos `oee.oee` e `oee.value`. |
| Aceitação do OEE CPS-LAI-01 | `calculationState=OPERATIONAL_OEE_PROXY`, `cpsId=cpslai1`, timestamp válido, quatro indicadores finitos/normalizados e CPS pertencente à fase PPU Play. |
| Condição operacional | `operationalState`, `operationMode`, sensores de `data` e `production.totalCount`, `completedCycles`, `incompleteCycles`, `lastCycleTimeMs`, `averageCycleTimeMs`. O fluxo fornece os campos produtivos no envelope OEE, que o contexto copia para `cps.production`. |
| Evidência do cálculo | `time`, `reference`, `performance`, `quality`, `evidenceStatus` e `note`. São preservados no envelope operacional, mesmo quando não viram cards independentes. |
| Health | `score` (ou `health`), `healthState` (ou `state`), `healthType`, `timestamp` e `communication`. O contexto os projeta em `cps.health.score`, `label`, `lastUpdate` e comunicação para o painel Health. |
| Proveniência | `producerComponent` e `evidenceOrigin`; permanecem no payload/envelope, embora não sejam apresentados como cards padrão do Analytics. |

O fluxo fornece ainda `goodCount`, `rejectCount`, `plannedProductionTimeMs`, `runTimeMs`, `stoppedTimeMs`/`stopTimeMs` e `maintenanceTimeMs`. Esses campos sustentam coerência e auditoria, mas a tela atual não cria cards dedicados para todos eles.

#### Limitação constatada sem alteração da aplicação principal

O filtro atual do `CPSContext` só atualiza os cards OEE do CPS-LAI-01 para `OPERATIONAL_OEE_PROXY` completo e enquanto a ACSM considera o CPS na fase Play. Por isso:

- o cenário STEP_BY_STEP/MAINTENANCE publica corretamente `calculationState=PARTIAL` e APQ/OEE nulos, mas esse snapshot não substitui os cards OEE no Analytics;
- fora de Play, snapshots OEE operacionais também não atualizam o Analytics;
- um valor OEE previamente aceito pode permanecer na tela enquanto status e Health já mostram Maintenance.

Modificar esse filtro exigiria alterar `CPSContext`, o que está fora do escopo e não foi feito. Para screenshots sem ambiguidade, fotografe OEE/APQ em AUTOMATIC/RUNNING ou AUTOMATIC/STOPPED durante Play. Para STEP_BY_STEP/MAINTENANCE, enquadre estado operacional e Health, e identifique qualquer OEE ainda visível como último valor operacional aceito, não como uma nova medição em manutenção.

### Forma como a ACSM representa lifecyclePhase, operationMode e operationalState

Os três conceitos têm fontes, domínios e capitalização diferentes:

| Conceito | Representação ACSM | Local principal | Autoridade |
| --- | --- | --- | --- |
| `lifecyclePhase` | Canônico em minúsculas: `plug`, `play`, `unplug`. É espelhado em `cps.lifecyclePhase`, `cps.lifecycle.phase` e `cps.lifecycle.currentPhase`. | Registro/ciclo PPU e tópico `acsm/cpslai1/lifecycle`. | ACSM, governança e controles PPU. |
| `operationMode` | Modo físico em maiúsculas: `INIT`, `MANUAL`, `STEP_BY_STEP`, `AUTOMATIC`, `UNKNOWN`. É armazenado em `cps.operationalData.operationMode`. | Evidência operacional recebida em `cpslai1/status`. | Adapter/emulador operacional; nesta demonstração, seleção manual explicitamente sintética. |
| `operationalState` | Payload aceita estados explícitos como `RUNNING`, `STOPPED`, `MAINTENANCE`; o contexto os normaliza para `running`, `stopped`, `maintenance`, `unplugged`, `returning` etc. | `cps.operationalState` e `cps.globalState.state/status`. | Estado operacional confirmado pelo status e, nas ações PPU, projeção controlada pela ACSM. |

Na apresentação, os estados internos recebem rótulos como `Running`, `Stopped`, `Maintenance`, `Unplugged` e `Returning`; o status legado pode aparecer como `Rodando` ou `Parado`. O cartão de Operation Mode mantém `AUTOMATIC`, `MANUAL`, `STEP_BY_STEP`, `INIT` ou `UNKNOWN`.

Regras de separação auditadas:

- **Plug:** `lifecyclePhase=plug`; a governança pode permanecer pendente. Isso não determina automaticamente o modo físico.
- **Play:** `lifecyclePhase=play`. Ao entrar em Play, a ACSM inicialmente projeta `operationalState=running`, mas mensagens posteriores de `cpslai1/status` são a fonte operacional corrente.
- **Stop:** permanece `lifecyclePhase=play` e passa a `operationalState=stopped`. Stop não é uma fase canônica separada.
- **Maintenance:** não possui fachada/fase lifecycle consolidada. A ACSM registra evidência `MAINTENANCE_ENTERED` e representa a condição corrente por `operationalState=maintenance`; `STEP_BY_STEP` pode ser apresentado como Maintenance quando a evidência física é validada.
- **Return:** é operação transitória que devolve diretamente a Play; não é aceito como valor canônico no tópico lifecycle do CPS-LAI-01.
- **Unplug:** `lifecyclePhase=unplug` e `operationalState=unplugged` após a transição confirmada pela ACSM.
- O valor interno `registered` pode existir antes do Plug explícito, mas não pertence ao contrato MQTT canônico `acsm/cpslai1/lifecycle`.

O fluxo temporário segue essa modelagem: publica `operationMode` e `operationalState` em maiúsculas no contrato operacional, para posterior normalização pela ACSM, e não publica `lifecyclePhase`. Assim, não concorre com a autoridade PPU.

### APIs e mecanismos existentes para gerenciamento PPU

A auditoria confirmou que o gerenciamento PPU não está concentrado em uma única API. A ACSM combina controles React, contexto, rotas Next.js, governança, MQTT e persistência:

| Operação/mecanismo | Interface existente | Comportamento observado |
| --- | --- | --- |
| Consultar Plug | `GET /api/acsm/plug` | Retorna o snapshot do registro Plug, ativos, AAS, interfaces e governança. Não executa transição. |
| Plug explícito | `POST /api/acsm/plug` com `lifecycleTransition.phase=plug`, `cpsId`, timestamp, `plugEventId` e ativo/AAS | Cria um novo ciclo de governança `PENDING_APPROVAL`, transiciona o snapshot para Plug e prepara evento PPU `PLUG/REQUESTED` no outbox. A UI chama isso por `plugCPS`. |
| Consultar governança | `GET /api/governance/cps/{cpsId}` | Retorna perfil e estado de governança do CPS. |
| Aprovar/rejeitar ciclo | `POST /api/governance/cps/{cpsId}/approve` ou `/reject` | Registra decisão humana explícita. Também existem endpoints por `actionId` para ações governáveis. |
| Gate de Play | `POST /api/governance/cps/{cpsId}/play-gate` | Verifica perfil, ciclo Plug e aprovação antes de permitir Play. Falha fechada quando a governança não autoriza ou está indisponível. |
| Consultar Play | `GET /api/acsm/play` | Fachada somente de leitura do snapshot Play/Analytics. |
| Atualizar snapshot Play | `POST /api/acsm/play` | Atualiza o snapshot agregado Play; não é o comando de partida do CPS. |
| Play operacional | Controle `startCPSById` no `CPSContext` | Passa pelo Play gate e depois publica `action=play` em `cpslai1/cmd`, QoS 1, sem retain; atualiza a projeção ACSM para Play/running. |
| Stop operacional | Controle `stopCPSById` | Publica `action=stop` em `cpslai1/cmd`, QoS 1, sem retain; mantém `lifecyclePhase=play` e projeta `operationalState=stopped`. Não há fachada HTTP Stop dedicada. |
| Maintenance | Evidência operacional e eventos | Não há fachada HTTP Maintenance consolidada. `operationalState=maintenance` gera `MAINTENANCE_ENTERED`. O mecanismo também reconhece `acsm1/lifecycle/unplug_request` com motivo de manutenção e acompanha retorno por `acsm1/lifecycle/update_functions`. |
| Return | `acsm1/lifecycle/update_functions` e rotina interna de restauração | Finaliza manutenção, registra `maintenance_completed` e restaura Play/running. Return não possui fachada HTTP dedicada nem fase canônica própria. |
| Unplug explícito | `POST /api/acsm/plug` com `lifecycleTransition.phase=unplug` | Executa a transição, fecha o ciclo de governança e retorna `operationalState=unplugged`. A UI também envia, quando MQTT está disponível, uma notificação em `acsm1/lifecycle/unplug_request`. |
| Estado lifecycle canônico | `acsm/cpslai1/lifecycle` | Publicado pela ACSM com QoS 1 e retain=true, contendo apenas Plug, Play ou Unplug. É diferente dos quatro tópicos operacionais da demonstração. |
| Comandos ao CPS | `cpslai1/cmd` | Envelope `type=lifecycle_command`, ação, identidade, timestamp e `source=ACSM-PPU-LAI`; QoS 1 e sem retain. |
| Eventos PPU auditáveis | `cpslai1/ppu/events` via outbox de governança | Envelope validado com operação, resultado, correlação, ator, decisão humana e evidências. Plug e decisões de governança usam o outbox existente para persistência/publicação confiável. |
| Logs/evidências | `/api/plug-log`, histórico do registro, eventos de sistema e HCM quando aplicável | Persistem o ciclo e as evidências produzidas legitimamente pelas operações manuais. |

Observações importantes da auditoria:

- A fachada `POST /api/acsm/play` não deve ser usada como substituto de `startCPSById`; ela atualiza snapshots, não conduz a sequência governada de Play.
- Play e Stop publicam comandos MQTT e atualizam a projeção local da ACSM. O fluxo temporário não deve fabricar ACK nem interpretar essa projeção como validação física.
- Maintenance e Return são mecanismos distribuídos, sem endpoints dedicados equivalentes a Plug/Unplug.
- A confirmação válida para screenshots deve vir das telas, perfis, eventos e estados produzidos pela própria ACSM após o comando manual, nunca de uma mensagem criada no fluxo DEMO.
- O JSON temporário contém somente quatro MQTT Out operacionais. Não contém HTTP Request, `cpslai1/cmd`, `cpslai1/ack`, `cpslai1/ppu/events`, `acsm/cpslai1/lifecycle` ou os tópicos `acsm1/lifecycle/*`.

Sequência manual recomendada para as imagens PPU: Plug pela tela → decisão humana na Governança quando exigida → Play pela tela → Stop pela tela → Maintenance conforme o mecanismo real disponível → Return após evidência de conclusão → Unplug pela tela. Aguarde cada confirmação/registro da ACSM antes da captura seguinte.

## Cenários

1. **AUTOMATIC / RUNNING**: acumula tempo planejado e de execução. Um ciclo sintético é concluído a cada 4000 ms; a cada vigésima unidade há uma rejeição sintética determinística.
2. **AUTOMATIC / STOPPED**: não aumenta contagens; acumula tempo planejado e parado. Comunicação continua saudável e Health informa parada operacional automática.
3. **STEP_BY_STEP / MAINTENANCE**: não aumenta contagens. O intervalo fica fora do tempo de produção planejado e acumula `maintenanceTimeMs`. OEE/APQ são `null` com `calculationState=PARTIAL`. Isso é apenas estado operacional; não solicita a fase PPU Maintenance.
4. **MANUAL / STOPPED**: não aumenta contagens; acumula tempo planejado e parado. Não equivale a Unplug.

`operationMode`, `operationalState` e ciclo de vida PPU são conceitos separados. O fluxo não publica nem deduz `lifecyclePhase`; a ACSM continua sendo a autoridade das fases PPU.

## Política OEE demonstrativa

`RESET STATE` restaura uma janela acumulada explícita: 600000 ms planejados, 570000 ms em execução, 30000 ms parados, 270 unidades, 267 boas e 3 rejeitadas. Essa semente evita indicadores vazios no primeiro screenshot e é identificada como sintética.

- `Availability = runTimeMs / plannedProductionTimeMs`
- `Performance = min(1, 2000 ms × totalCount / runTimeMs)`
- `Quality = goodCount / totalCount`
- `OEE = Availability × Performance × Quality`

Todos os indicadores normalizados permanecem entre 0 e 1. Em RUNNING a janela evolui com ciclos de 4000 ms. Em STOPPED só aumentam o tempo planejado e o tempo parado. Em MAINTENANCE o período é excluído da janela planejada e não se publica um novo OEE operacional: APQ e OEE ficam nulos. `goodCount` e `rejectCount` são suposições sintéticas, nunca qualidade validada fisicamente.

## Política Health

Health não é OEE. Enquanto o fluxo publica, a comunicação é `CONNECTED`/fresh em todos os cenários:

| Cenário | Score | Health state |
| --- | ---: | --- |
| AUTOMATIC / RUNNING | 100 | `HEALTHY` |
| AUTOMATIC / STOPPED | 70 | `DEGRADED` |
| STEP_BY_STEP / MAINTENANCE | 60 | `MAINTENANCE` |
| MANUAL / STOPPED | 70 | `DEGRADED` |

Os scores seguem exatamente a derivação operacional existente da ACSM para evitar divergência visual quando o próprio `CPSContext` deriva Health a partir de Status. O modo AUTOMATIC ou MANUAL continua distinguível em `health.evidence.operationMode` e no Status. Esses valores representam saúde operacional, não diagnóstico de máquina nem validação física.

### Formato e comportamento auditados de OEE e Health

#### OEE — `cpslai1/oee`

O formato operacional aceito é um objeto JSON com `cpsId`, `timestamp`, `calculationState`, bloco `oee`, metadados temporais/produtivos e evidências:

```json
{
  "cpsId": "cpslai1",
  "calculationState": "OPERATIONAL_OEE_PROXY",
  "oee": {
    "current": 0.0,
    "availability": 0.0,
    "performance": 0.0,
    "quality": 0.0
  },
  "time": {
    "plannedProductionTimeMs": 0,
    "runTimeMs": 0,
    "stoppedTimeMs": 0,
    "maintenanceTimeMs": 0
  },
  "production": {
    "totalCount": 0,
    "completedCycles": 0,
    "goodCount": 0,
    "rejectCount": 0
  }
}
```

- APQ e `current` usam frações 0–1; a UI converte para percentual.
- O normalizador cognitivo aceita `PARTIAL` e então permite indicadores nulos.
- O Analytics corrente do CPS-LAI-01 é mais restritivo: só incorpora `OPERATIONAL_OEE_PROXY` completo, timestamp válido/novo, identidade correta e owner em Play.
- O contexto cria aliases internos `oee.current`, `oee.oee` e `oee.value`, preservando `time`, `production`, `reference`, evidências e nota.
- RUNNING aumenta tempo planejado, run time e contagem conforme ciclos. STOPPED aumenta tempo planejado/parado sem produção. MAINTENANCE aumenta apenas manutenção, exclui o período da janela planejada e publica `PARTIAL` nulo.
- OEE é independente de Health e de lifecycle. Um CPS pode ter comunicação saudável e Health operacional degradado enquanto o OEE cai por parada.

#### Health — `cpslai1/health`

O contrato operacional usa escala 0–100 e aliases equivalentes:

```json
{
  "cpsId": "cpslai1",
  "health": 100,
  "current": 100,
  "score": 100,
  "healthState": "HEALTHY",
  "state": "HEALTHY",
  "healthType": "OPERATIONAL_HEALTH",
  "communication": { "dataFresh": true, "dataAgeMs": 0 },
  "evidence": { "operationalState": "RUNNING" }
}
```

A regra existente da ACSM é: RUNNING → 100/`HEALTHY`; STOPPED → 70/`DEGRADED`; MAINTENANCE → 60/`MAINTENANCE`; UNKNOWN → 40/`UNKNOWN_OPERATIONAL_STATE`; comunicação não fresca → 0/`COMMUNICATION_LOST`.

Ao receber `cpslai1/status`, a própria ACSM deriva e publica Health em `cpslai1/health` com QoS 1 e retained. O fluxo DEMO também precisa publicar o tópico Health a cada 2 s conforme o escopo, com QoS 1 e sem retain. Para neutralizar qualquer ordem de chegada entre o Health demonstrativo e o Health derivado pela ACSM, os scores/estados do fluxo foram alinhados exatamente à mesma tabela. O fluxo mantém `producerComponent`/`evidenceOrigin` e inclui `operationMode` na evidência; o Health derivado pela ACSM pode não preservar esses campos de proveniência.

Essa republicação é um comportamento existente da aplicação principal, não um segundo timer ou produtor criado pelo fluxo. Não foi alterada por estar fora do escopo.

## Conflitos com outros produtores MQTT

A exclusividade deve ser verificada operacionalmente antes de habilitar a aba. A auditoria estática encontrou estes produtores potenciais:

| Produtor | Tópicos conflitantes | Risco e ação obrigatória |
| --- | --- | --- |
| `CPS-LAI-01 — OPERATIONAL EMULATOR` | `data`, `status`, `oee`, `health` | Desabilitar a aba e fazer Deploy antes de habilitar o DEMO. Não basta acionar Stop se houver dúvida sobre o estado implantado. |
| `CPS-LAI-01 OPC UA ↔ MQTT Adapter` | `data`, `status`, `health` | Manter a aba desabilitada. O broker desse adapter também possui mensagens birth/close/will em `status`; portanto habilitá-lo pode publicar mesmo sem amostra OPC UA. |
| `CPS-LAI-01 MQTT Connectivity Smoke Test` | `data` | Não acionar `MANUAL: publish once`. A aba não tem timer automático, mas está declarada como habilitada no JSON existente. |
| Qualquer cliente/bridge externo | qualquer um dos quatro | Confirmar por observação do broker e pela configuração do ambiente. A auditoria do repositório não prova ausência de processos externos. |
| ACSM `CPSContext` | `health` | Ao consumir cada `cpslai1/status`, deriva e publica `cpslai1/health` com QoS 1 e retain=true. Esse comportamento ocorre na aplicação principal e não pode ser desligado pelo fluxo DEMO. |

### Verificação prévia sem publicar

Com o fluxo DEMO ainda desabilitado, observe separadamente os quatro tópicos por pelo menos 6 segundos usando um subscriber MQTT somente leitura. Verifique timestamps sucessivos, `producerComponent`, `evidenceOrigin` e `source`. Uma única mensagem retained recebida ao conectar não prova que há produtor ativo; mensagens com timestamps novos durante a janela provam atividade. Não limpe mensagens retained nem altere o Mosquitto.

Somente prossiga quando não houver mensagens novas do adapter, emulador, smoke test ou clientes externos. Depois de habilitar e fazer Deploy, selecione o cenário e use `START PUBLICATION`; os payloads diretos do DEMO serão reconhecidos por `CPS_LAI_01_TEMP_DEMO` e `DEMONSTRATION_SYNTHETIC`.

### Limitação conhecida em Health

Existe uma incompatibilidade entre “o fluxo deve publicar Health a cada 2 s” e “um único produtor por tópico” quando a interface ACSM está conectada: o DEMO publica Health sem retain e, em resposta ao Status DEMO, o `CPSContext` publica um segundo Health retained. Os valores foram alinhados à mesma tabela operacional para evitar alternância visual, mas continuam sendo duas publicações e dois produtores MQTT. Nenhum outro tópico é republicado dessa forma pela ACSM.

Eliminar estritamente a duplicidade exigiria uma destas alternativas, nenhuma aplicada automaticamente:

1. Para screenshots com a ACSM ativa, desconectar no editor Node-RED somente o MQTT Out `Publish cpslai1/health` do DEMO e usar o Health derivado pela ACSM como fonte única.
2. Para testar o fluxo isoladamente sem a ACSM conectada, manter o MQTT Out Health do DEMO.
3. Alterar o `CPSContext` para não republicar Health, o que modificaria a aplicação principal e está proibido por este escopo.

A alternativa 1 é a menor adaptação operacional para exclusividade estrita, mas faz o Health depender da ACSM e diverge do JSON entregue. Por isso, o arquivo permanece fiel ao requisito de quatro publicações diretas e a duplicidade potencial fica expressamente registrada. Não opere o DEMO simultaneamente com emulador, adapter ou smoke test.

## Tratamento pela persistência e pelo serviço cognitivo

### Persistência

Os quatro tópicos passam pelo validador existente antes da gravação. Há uma restrição específica para OEE: `calculationState` e `evidenceStatus` não podem conter a palavra `SYNTHETIC`. Por isso, o fluxo usa os estados contratuais `OPERATIONAL_OEE_PROXY`/`PARTIAL` e `DEMONSTRATION_DERIVED_OPERATIONAL_OEE`, mantendo a classificação inequívoca no campo separado `evidenceOrigin=DEMONSTRATION_SYNTHETIC`, no `producerComponent` e nas evidências de qualidade. Isso é compatibilidade de ingestão, não uma alegação de validação física.

| Etapa | Tratamento dos dados DEMO |
| --- | --- |
| Inbox e deduplicação | O texto recebido e o payload JSON completo são preservados; a chave de deduplicação considera tópico, CPS e payload canônico. Assim, `evidenceOrigin` e `producerComponent` permanecem auditáveis no registro bruto. |
| OEE | O snapshot relacional guarda APQ/OEE e também o payload completo. As colunas projetadas de OEE não possuem campos dedicados para a origem demonstrativa, mas a marca permanece no JSON. |
| Health | Além do payload completo, a projeção possui coluna dedicada para `producerComponent`. |
| Status | Estado e evidência operacional são projetados; a proveniência completa permanece no payload da inbox. |
| Data/telemetria | O payload completo é persistido. A tabela normalizada de amostras só cria linhas para entradas de `evidence` ou `mode` que contenham `value`; a evidência agregada `demonstration` deste fluxo não tem esse formato. Portanto, os sinais sintéticos podem não aparecer como linhas individuais de telemetria, embora o envelope integral permaneça armazenado. |
| Eventos de produção | A persistência só deriva uma borda física de `PieceAtExit` quando a evidência é `FIELD_VALIDATED`, fresca e possui timestamps físicos válidos. A evidência DEMO é `SYNTHETIC_FOR_SCREENSHOT`, portanto não cria evento `PHYSICAL_RISING_EDGE`. As contagens demonstrativas continuam disponíveis apenas no snapshot OEE. |

Não foi criado banco, tabela, limpeza ou rotina de migração. Os registros gerados durante uma ativação manual podem ser conservados normalmente e não serão removidos ao descartar o fluxo.

### Serviço cognitivo

O serviço cognitivo assina `cpslai1/oee`, `cpslai1/status`, `cpslai1/data` e `cpslai1/intervention`; ele não consome `cpslai1/health`. Quando habilitado, não filtra automaticamente um OEE por `evidenceOrigin=DEMONSTRATION_SYNTHETIC`: os valores demonstrativos completos podem entrar nas janelas de Learning/Reasoning e produzir conhecimento ou recomendações consultivas. Esses resultados devem ser interpretados como derivados de uma execução sintética, nunca como validação física.

Para `PARTIAL`, usado no cenário de manutenção, o normalizador aceita APQ/OEE nulos. A análise temporal marca os indicadores como indisponíveis, interrompe a janela válida e inicia um novo segmento quando voltar a receber OEE completo; assim, não inventa uma medição durante manutenção nem une artificialmente os períodos anterior e posterior.

Há uma limitação de proveniência na implementação atual: o normalizador conserva `evidenceOrigin` e `producerComponent` dentro de `raw`, mas a projeção `provenance` enviada ao envelope cognitivo copia apenas campos selecionados, como `calculationState`, `evidenceStatus`, `source`, referências e evidências. Portanto, a marca superior DEMO é auditável no payload persistido, porém não é garantida em toda saída cognitiva derivada. Corrigir isso exigiria alterar o serviço cognitivo principal e ficou deliberadamente fora do escopo. Para screenshots, trate qualquer conhecimento gerado durante a sessão como sintético e correlacione-o pelo horário com os payloads DEMO persistidos.

## Mapa de nós

| Área | Nós | Função |
| --- | --- | --- |
| Seleção | quatro `SELECT` | Define cenário; não inicia publicação. Se já ativo, solicita snapshot imediato. |
| Operação | `START PUBLICATION`, `STOP PUBLICATION`, `RESET STATE` | Arma, interrompe e reinicializa o estado local. Reset também interrompe. |
| Temporização | `Single clock — 2000 ms` | Único produtor periódico; `once=false`. |
| Simulação | `Manual control + isolated state` e `Simulate metrics + build 4 contract snapshots` | Atualiza a janela, calcula indicadores e monta os quatro contratos. |
| Saída | quatro MQTT Out | Publicam nos tópicos operacionais existentes, sem retain. |
| Diagnóstico | quatro Debug | Desabilitados por padrão. |
| PPU | comentário `DEMO — PPU LIFECYCLE` | Lembra que todo o ciclo PPU é operado na ACSM; não possui fios ou comandos. |

## Ativação e screenshots operacionais

1. No editor Node-RED, desabilite a aba **CPS-LAI-01 — OPERATIONAL EMULATOR** e o adapter físico OPC UA do CPS-LAI-01.
2. Confirme também que não existe serviço, simulador ou outro fluxo produzindo `cpslai1/data`, `cpslai1/status`, `cpslai1/oee` ou `cpslai1/health`. Não prossiga se houver outro produtor.
3. Importe `flows/cps-lai-01-demo-temporary.json` em uma nova aba. Confirme que ela aparece desabilitada.
4. Habilite **DEMO TEMP — CPS-LAI-01 — ACSM PPU** e faça Deploy. Ainda não haverá publicação.
5. Acione um dos quatro `SELECT` e depois `START PUBLICATION`.
6. Aguarde pelo menos dois intervalos (aproximadamente 4 s), confira Dashboard/Analytics e fotografe estado, APQ/OEE e Health.
7. Para trocar de quadro, acione apenas outro `SELECT`; estando ativo, o primeiro snapshot do novo cenário é imediato.
8. Repita para AUTOMATIC/RUNNING, AUTOMATIC/STOPPED, STEP_BY_STEP/MAINTENANCE e MANUAL/STOPPED.

## Screenshots do ciclo PPU

O fluxo só mantém estados e indicadores operacionais para a fotografia. Execute as transições com os controles reais da ACSM, uma por vez e manualmente:

1. **Plug**: use Plug na ACSM e fotografe a solicitação/estado apresentado.
2. **Governança**: quando a política exigir, realize a decisão humana real e fotografe a tela antes/depois da aprovação. O fluxo não cria aprovação.
3. **Play**: use Play na ACSM; selecione AUTOMATIC/RUNNING e mantenha a publicação para o quadro operacional.
4. **Stop**: use Stop na ACSM; selecione AUTOMATIC/STOPPED (ou MANUAL/STOPPED, conforme a narrativa) e fotografe a confirmação real.
5. **Maintenance**: use o controle Maintenance da ACSM e cumpra a governança aplicável; depois selecione STEP_BY_STEP/MAINTENANCE para os indicadores. O cenário não confirma a transição PPU.
6. **Return**: use Return na ACSM e fotografe o evento/estado confirmado pela própria ACSM.
7. **Unplug**: use Unplug na ACSM e fotografe a confirmação real. STOPPED ou MANUAL nunca são usados pelo fluxo como confirmação de Unplug.

Não há POST automático, ACK fabricado, aprovação simulada, autorização humana simulada ou transição PPU ao iniciar Node-RED.

## Lista recomendada de screenshots

- AUTOMATIC/RUNNING
- AUTOMATIC/STOPPED
- STEP_BY_STEP/MAINTENANCE
- MANUAL/STOPPED
- OEE/APQ
- Health
- Plug
- Governança
- Play
- Stop
- Maintenance
- Return
- Unplug

## Interrupção, desativação e descarte

1. Acione `STOP PUBLICATION` e aguarde um pouco mais de 2 s para confirmar que não surgem novos snapshots.
2. Desabilite a aba e faça Deploy.
3. Para descarte, exclua somente a aba temporária e faça Deploy. Não exclua históricos.
4. Reative o produtor operacional ou adapter físico apenas conforme o procedimento normal do projeto e nunca em paralelo com este fluxo.

A persistência normal dos dados demonstrativos está autorizada. O fluxo não limpa, restaura nem apaga registros; removê-lo não remove os dados já persistidos.

## Testes isolados

Execute, sem broker e sem serviços:

```powershell
node --test test/cps-lai-01-demo-temporary.test.mjs
```

A suíte avalia os quatro cenários, período de 2000 ms, início manual, Stop, Reset, troca imediata, timer único, OEE normalizado e fórmula, coerência temporal, ausência de produção em parada/manutenção, Health, contratos atuais, proveniência, ausência de PPU automático, independência e IDs exclusivos. Ela interpreta localmente as funções do JSON; não envia MQTT real e não inicia ou reinicia serviços.
