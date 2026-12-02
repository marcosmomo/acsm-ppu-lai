# DEMO TEMP — CPS-LAI-03 — SORTING

Fluxo temporário e descartável para screenshots de CPS-LAI-03 — Sorting Station. Todos os dados são `DEMONSTRATION_SYNTHETIC` e não constituem validação física do CLP.

Arquivo: `flows/cps-lai-03-demo-temporary.json`.

## Auditoria e contratos reutilizados

A auditoria usou integralmente o fluxo DEMO de CPS-LAI-01 como referência estrutural, a definição AAS `cps-defs/cps-lai-03-aas-acsm-compatible-revised.json`, os fluxos OPC UA/sintéticos existentes, `CPSContext`, `PlayFase`, o catálogo ACSM e os normalizadores atuais. Nenhum consumidor foi modificado.

AAS e catálogo confirmam:

- `cpsId=cpslai3`, `assetName=SortingStationLAI` e display `CPS-LAI-03 — Sorting Station`;
- broker `localhost:1883` (o fluxo usa `127.0.0.1:1883`);
- base topic `cpslai3`;
- tópicos AAS `data`, `status`, `oee` e `health`;
- CPS gerenciado por `acsm1` e reconhecido na Play Phase.

### Incompatibilidades documentadas antes da implementação

1. O AAS declara `cpslai3/oee` e `cpslai3/health`, mas a Play Phase atual escolhe exclusivamente `cpslai3/synthetic-oee` e `cpslai3/synthetic-health` para os cards de APQ/OEE e Health. O consumidor sintético exige `indicatorClass=SYNTHETIC`, estados específicos e escala 0–100. O fluxo publica os quatro tópicos AAS solicitados em escala 0–1 para APQ/OEE e publica também os dois contratos sintéticos existentes, em 0–100, derivados do mesmo snapshot. Não é um schema novo nem uma bridge.
2. A ACSM não aceita `operationMode` de Status como autoridade física para CPS-LAI-03. O card é derivado apenas de marcadores OPC UA validados em `data`. Este DEMO publica o modo selecionado como evidência demonstrativa em Status, mas não fabrica `sys_man`, `sys_sup`, `sys_man2`, NodeIds, qualidade OPC UA ou status físico. Consequentemente, o card Operation Mode pode continuar `INIT`/`UNKNOWN` na interface atual. Resolver isso exigiria alterar o consumidor ou falsificar evidência física; nenhuma das opções foi aplicada.
3. `cpslai3/health` é ignorado pelo handler direto de Health de CPS-LAI-02/03; o card usa o contrato sintético acima. A mensagem operacional permanece disponível no tópico AAS.

### Causa raiz comprovada e correção

O texto `MODE_UNKNOWN_OR_INVALID_TELEMETRY` é gerado por `cps-lai-03-synthetic-oee-health.json`, não pelo normalizador dos indicadores diretos do DEMO. Esse fluxo assina `cpslai3/data`, exige `GCT_0`, `sys_man`, `sys_sup`, `sys_man2`, NodeIds, datatype/acquisition e semântica `PHYSICALLY_VALIDATED`, e publica `NOT_COMPUTED` quando recebe corretamente um envelope DEMO sem evidência física. A aba desse fluxo está inclusive com `disabled=false` no JSON físico atual. Se permanecer ativa, torna-se um segundo produtor de `cpslai3/synthetic-oee` e `synthetic-health` e sobrescreve o snapshot demonstrativo.

A correção mantém o DEMO sem tags físicas e completa somente campos legítimos dos contratos já existentes: aliases `ts`, `publishedAt`, `state` e `status` no Status; `currentMode`, `sourceTopics`, `physicalValidation=false` e nota explícita nos indicadores sintéticos. Antes da ativação, é obrigatório desabilitar o fluxo sintético evidence-gated, além do adapter físico. Não há forma legítima de fazer o card físico Operation Mode aceitar a seleção DEMO: o validador exige evidência física e permanece inalterado.

Essa restrição também controla Operational State e a cor: a Play Phase deriva novamente o modo por `deriveCpsLai3PhysicalOperationMode` dentro de `getOperationalStateForPresentation`. Quando a evidência não é válida, retorna `unknown`; a classe visual torna-se `status-unknown`, independentemente do `operationalState` correto em Status.

Os snapshots físicos só seriam aceitos se o DEMO declarasse amostras atuais como `valid=true`, qualidade `Good`, NodeIds e datatype confirmados, `acquisitionSource=OPC_UA_READ_RESPONSE`, semântica `PHYSICALLY_VALIDATED` e timestamps válidos. Isso contradiz `physicalValidation=false`. Os logs históricos provam o formato real, mas não autorizam reutilizá-lo como aquisição atual.

Os nós deste arquivo usam exclusivamente `z=cpslai3_demo_temp_tab`; o broker/config node não pertence a aba e, corretamente, não possui `z`. Se uma exportação do editor mostrar o mesmo `z` para CPS-LAI-01/02/03, os nós foram colocados ou exportados como uma aba conjunta no Node-RED; isso não corresponde aos JSONs entregues.

## Controles e isolamento

A aba é importada com `disabled=true`. Os quatro `SELECT`, `START PUBLICATION`, `STOP PUBLICATION` e `RESET STATE` têm `repeat=""` e `once=false`. Existe um único relógio com `repeat="2"` e `once=false`.

Selecionar não inicia publicação. START produz um snapshot imediato e arma o relógio. Uma nova seleção, enquanto ativo, produz uma atualização imediata sem criar timer. STOP bloqueia todos os seis outputs. RESET também para e restaura somente variáveis `cpslai3_demo_temp_*`; não toca arquivos, banco ou históricos.

## Cenários

| Seleção | Estado | Evolução |
| --- | --- | --- |
| 1 | AUTOMATIC / RUNNING | Avança run time e uma peça demonstrativa a cada 5500 ms acumulados. |
| 2 | AUTOMATIC / STOPPED | Avança tempo planejado/parado; não aumenta produção. |
| 3 | STEP_BY_STEP / MAINTENANCE | Avança apenas manutenção; OEE operacional fica `PARTIAL` e o sintético `NOT_COMPUTED`. |
| 4 | MANUAL / STOPPED | Avança tempo planejado/parado; não aumenta produção. |

A janela começa com 600 s planejados, 570 s de execução e 30 s de parada. O ciclo ideal demonstrativo é 4500 ms e o ciclo observado é 5500 ms. Availability = run/planned, Performance = min(1, ideal × total/run), Quality = good/total e OEE = A × P × Q. Todos os contadores e tempos são sintéticos.

Os campos de processo são deliberadamente genéricos: `demonstrationProcess=sorting`, `demonstrationCycleActive`, `demonstrationCompletedPulse` e `demonstrationAlarm`. Eles não são apresentados como tags OPC UA ou capacidades físicas confirmadas.

Health operacional usa 92/HEALTHY em RUNNING, 72/DEGRADED nas paradas e 60/MAINTENANCE na manutenção, mantendo comunicação saudável. O espelho sintético usa os estados já aceitos pela Play Phase.

## Mapa de nós

| Grupo | Nós | Responsabilidade |
| --- | --- | --- |
| Seleção | quatro Inject `SELECT` | Alterar somente o cenário local; não iniciar publicação. |
| Controle | `START PUBLICATION`, `STOP PUBLICATION`, `RESET STATE` e `Manual control + isolated state` | Armar, interromper ou reinicializar o estado `cpslai3_demo_temp_*`. |
| Relógio | `Single clock — 2000 ms` | Único timer periódico da aba. |
| Snapshot | `Simulate metrics + build established contracts` | Evoluir contadores, calcular indicadores e construir seis mensagens a partir do mesmo instante. |
| Saída | seis MQTT Out | Quatro tópicos AAS e dois tópicos sintéticos já reconhecidos pela Play Phase. |
| Diagnóstico | quatro Debug desabilitados | Inspeção local opcional. |
| PPU | comentário sem fios | Orientar uso exclusivo dos controles reais da ACSM. |

## Tópicos

| Tópico | Uso |
| --- | --- |
| `cpslai3/data` | Envelope demonstrativo e condição operacional; sem tags físicas inventadas. |
| `cpslai3/status` | `operationMode`, `operationalState`, comunicação e evidências DEMO. |
| `cpslai3/oee` | APQ/OEE 0–1, tempos e contagens. |
| `cpslai3/health` | Health operacional 0–100. |
| `cpslai3/synthetic-oee` | Contrato preexistente dos cards Play, APQ/OEE 0–100. |
| `cpslai3/synthetic-health` | Contrato preexistente do card Health. |

Todos usam QoS 1, `retain=false`, `producerComponent=CPS_LAI_03_TEMP_DEMO` e `evidenceOrigin=DEMONSTRATION_SYNTHETIC`.

## Ativação

1. Desabilite o adapter `cps-lai-03-opcua-mqtt.json`, o agregador experimental **e** a aba atualmente ativa `cps-lai-03-synthetic-oee-health.json`; faça Deploy e confirme ausência de outro produtor em `cpslai3/#`.
2. Importe o JSON. Confirme a aba desabilitada.
3. Habilite a aba e faça Deploy. Nada será publicado.
4. Acione um SELECT e depois START.
5. Aguarde cerca de 4 s e capture Status/Operational State e os cards sintéticos OEE/Health.
6. Para trocar cenário, use outro SELECT. Para encerrar, use STOP, desabilite a aba e faça Deploy.

Para atualizar uma importação anterior: acione STOP, desabilite e remova somente a aba DEMO antiga de CPS-LAI-03, faça Deploy, importe este JSON como nova aba, confirme o tab ID `cpslai3_demo_temp_tab` e faça Deploy novamente. Não importe sobre a aba de CPS-LAI-01 e não remova o adapter físico; apenas o mantenha desabilitado durante a demonstração.

Uma mensagem retained antiga recebida por um subscriber não prova produtor ativo; timestamps novos durante pelo menos 6 s indicam atividade. Não limpe retained messages.

## PPU, persistência e screenshots

Plug, governança, Play, Stop, Maintenance, Return e Unplug devem ser operados manualmente na ACSM. O fluxo não contém HTTP Request, comando/ACK MQTT, aprovação ou máquina PPU. `lifecyclePhase`, `operationMode` e `operationalState` permanecem distintos.

A persistência normal está autorizada. Não há banco novo, limpeza ou exclusão. Consumidores que não assinem os tópicos sintéticos ou não preservem campos adicionais podem descartar a marca de origem; essa limitação não foi corrigida alterando consumidores.

Screenshots sugeridos: quatro estados operacionais, APQ/OEE, Health, Plug, governança, Play, Stop, Maintenance, Return e Unplug. Para Operation Mode, registre a limitação `INIT/UNKNOWN` se a ACSM exigir evidência física.

## Execução simultânea e descarte

CPS-LAI-01, 02 e 03 podem operar simultaneamente porque IDs, contextos, client IDs e namespaces são distintos, desde que cada DEMO seja o único produtor do respectivo namespace. START/STOP/RESET de um CPS não alcançam os demais.

Ao terminar: STOP em cada aba, aguarde mais de 2 s, desabilite as abas e faça Deploy. Exclua somente as abas temporárias se desejar; não apague históricos.

## Testes

Execute sem broker ou serviços:

```powershell
node --test test/cps-lai-02-03-demo-temporary.test.mjs
```

A suíte interpreta localmente as funções dos JSONs e verifica controles, cenários, OEE, Health, tópicos, AAS, contratos sintéticos, independência, ausência de PPU e ausência de evidência física fabricada.
