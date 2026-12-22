# CPS-LAI-02/03 — Migração operacional final — 2026-12-22

## Resultado e estado de validação

- **Implementado e ativo:** abas `CPS-LAI-02 | Operational Adapter` e `CPS-LAI-03 | Operational Adapter` no runtime `C:\Users\marco\.node-red\flows.json`.
- **Validado fisicamente com as máquinas paradas:** leitura OPC UA read-only contínua; 19/19 tags Good no CPS-LAI-02 a 1000 ms e 17/17 tags Good no CPS-LAI-03 a 500 ms; timestamps de aquisição avançando; modo AUTOMATIC observado nos marcadores físicos.
- **Validado operacionalmente:** publicação MQTT canônica, persistência dos quatro contratos, consulta pelas APIs existentes e apresentação via contratos canônicos da Play/Analytics.
- **Validado por testes/replay:** motor, retenção, contratos, migração, persistência, APIs e replays históricos.
- **Pendente de operação física:** confirmação prospectiva de novas sequências, OEE e Health durante movimentação real autorizada. Nenhum atuador foi acionado.

## Fluxos Node-RED

O CPS-LAI-01 (`c1a4b733ad3484b6`, `CPS-01-AdapterV2`) permaneceu ativo e com 85 nós. Cada novo adaptador possui 34 nós e estado próprio: inicialização automática, scheduler, `readmultiple` protegido por uma requisição em voo, normalização, watchdog, motor físico v2, quatro publicadores MQTT e sete endpoints HTTP read-only.

Foram removidas do runtime as versões ativas e cópias desativadas de:

- `CPS-LAI-02 | Operational Physical V1`;
- `CPS-LAI-03 | Operational Physical V1`;
- `CPS-LAI-02/03 | Physical OEE and Health V1`;
- as abas duplicadas `CPS-02-AdapterV2` e `CPS-03-AdapterV2`.

Não existe fluxo central de OEE/Health e não existe publicador ativo em `cpslai2|3/physical/*`.

## Tags incorporadas

### CPS-LAI-02 — 19 tags

`G2BG1`, `G2BG2`, `G2BG3`, `G2BG4`, `G3BG1`, `G3BG3`, `G1BG1`, `G1BG2`, `G1BG3`, `G1BP1`, `G1BG4`, `G2BG4_A`, `GCT_0`, `sys_man`, `sys_man2`, `sys_sup`, `sys_menu`, `man_step_0`, `man_step_1`.

### CPS-LAI-03 — 17 tags

`G1BG1`, `G1BG2`, `G1BG3`, `G1BG4`, `B1BG1`, `B1BG2`, `B1BG3`, `iResultValue`, `G1KF1_A1`, `G1MB1`, `G1MB2`, `G1MB3`, `xSlideFull`, `GCT_0`, `sys_man`, `sys_sup`, `sys_man2`.

Todas usam os NodeIds validados `ns=3;s="<tag>"`; valores, status, timestamp OPC UA, timestamp de aquisição, endereço PLC e significado documentado permanecem no contrato de evidência. Os relógios históricos dos CLPs foram preservados, mas `acquiredAt` local é a autoridade operacional.

## Motor e contratos

O runtime carrega `cpslai-physical-oee-health-v2` 2.0.0. Seu `index.js` tem SHA-256 `28B9E33F26C988263FB498C4D6F97BE834B90D7F355DF8EFE5E530783590EAE2`, idêntico ao fonte `node-red/lai/functions/cpslai-physical-oee-health-v1.js`. Foram reutilizados `emptyState`, `processMessage`, `buildOperationalOee`, `resolveOperationalOee`, `evaluateOperationalHealth` e `resolveOperationalHealth`, incluindo referências 4173 ms/4088 ms, retenção, nulidade e estados de comunicação/aquisição.

## MQTT e persistência

- Broker efetivo: `localhost:1883`, configuração Node-RED `acsm_mqtt_broker` (`ACSM Mosquitto localhost`), o mesmo do CPS-LAI-01.
- Tópicos: `cpslai2|3/data`, `/status`, `/oee`, `/health`.
- QoS preservado do CPS-LAI-01: Data/Status/OEE QoS 0; Health QoS 1; sem retenção.
- Consumidores existentes: `services/cps-lai-02-mongodb` e `services/cps-lai-03-mongodb`.
- Bancos: `cpslai2_db`, `cpslai3_db`; coleção operacional `operational_records`; históricos experimentais preservados em `physical_validation_records`.
- Coleções confirmadas em ambos: `cognitive_knowledge`, `hcm_episodes`, `hcm_knowledge`, `operational_records`, `physical_validation_records`, `ppu_events`.
- APIs read-only: `127.0.0.1:3102` e `127.0.0.1:3103`; adicionado índice não exclusivo `{cpsId, sourceTimestamp desc, recordId desc}` para consulta cronológica.
- Evidência final: registros atuais dos quatro tópicos; Data com `PHYSICAL_OPCUA`, 19/19 e 17/17, `snapshotComplete=true`, `connected=true`, `acquisitionState=GOOD`.

O consumidor foi corrigido para ingerir QoS 0 pelo evento MQTT normal e QoS 1 pelo ack explícito. Os tópicos derivados `/physical/data|status|oee|health` foram retirados do contrato operacional para impedir dupla persistência. `/physical/batch` permanece somente como contrato experimental, sem publicador operacional ativo.

## Play Phase e Analytics

`context/CPSContext.js` agora direciona os tópicos canônicos de CPS-LAI-02/03 ao contrato físico qualificado; `/physical/*` é aceito apenas para replay histórico. A Play usa o mesmo card parametrizado dos três CPS e a Analytics mantém `CPSAnalyticsFromContext`/`CPSDashboard` comuns. Não há cálculo de OEE/Health no frontend.

## Testes e evidências

- Motor: 83/83.
- Contratos físicos: 12/12.
- Nova integração de adaptadores: 8/8.
- Persistência CPS-LAI-02/03: 2/2.
- API de consulta: 6/6.
- Execução final consolidada: **111/111**.
- Replay de modo/comunicação também aprovado; intervalos históricos de 2000 ms (CPS-LAI-02) e 1000 ms (CPS-LAI-03) permanecem cobertos pelo motor.
- ACSM local iniciada sem build em `http://127.0.0.1:3000` e respondeu HTTP 200.
- CPS-LAI-01 respondeu com timestamp avançando e `dataFresh=true` após a migração.

## Arquivos alterados

- `scripts/migrate-cpslai-operational-adapters.mjs`
- `node-red/lai/flows/cpslai-operational-runtime-candidate.json`
- `context/CPSContext.js`
- `services/cps-lai-mongodb-common/index.js`
- `services/cps-lai-mongodb-common/consumer.js`
- `services/cps-lai-02-mongodb/src/index.js`
- `services/cps-lai-02-mongodb/src/consumer.js`
- `services/cps-lai-02-mongodb/.env.local`
- `services/cps-lai-03-mongodb/src/index.js`
- `services/cps-lai-03-mongodb/.env.local`
- `test/cpslai-operational-adapters-final.test.mjs`
- `test/physical-indicator-contracts.test.mjs`

## Backup e rollback

Backup integral: `backups/cpslai-operational-migration-20261222-155106/`, com runtime, credenciais, settings, módulos locais, arquivos do projeto e hashes SHA-256.

Rollback controlado:

1. Parar somente os consumidores operacionais CPS-LAI-02/03.
2. Fazer POST do arquivo `node-red-runtime/flows.json` do backup em `http://127.0.0.1:1881/flows` com `Node-RED-Deployment-Type: nodes`.
3. Se necessário, restaurar `flows_cred.json`, módulos locais e `.env.local` correspondentes do backup.
4. Reiniciar somente os consumidores afetados e conferir CPS-LAI-01, MQTT e APIs.

O rollback não remove registros MongoDB já persistidos. Nenhum histórico foi apagado durante a migração.
