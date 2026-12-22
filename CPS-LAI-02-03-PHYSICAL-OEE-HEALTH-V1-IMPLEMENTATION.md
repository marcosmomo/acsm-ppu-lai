# CPS-LAI-02/03 — Physical OEE and Physical Health V1

## Escopo e segurança

Implementação experimental local para Joining (CPS-LAI-02) e Sorting (CPS-LAI-03), sem alterar o comportamento do CPS-LAI-01. Os coletores físicos preexistentes continuam desabilitados por padrão; a nova aba de processamento também começa desabilitada. O adaptador consome somente lotes periódicos publicados pelos coletores já existentes, portanto não cria clientes OPC UA nem conexões adicionais. Não há nodes OPC UA Write/Call, MQTT de comando ou atuação. `ALLOW_OPCUA_WRITES=false` permanece obrigatório.

Os tópicos experimentais ficam isolados em `cpslai2/physical/...` e `cpslai3/physical/...`. O adaptador emite `data`, `status`, `oee` e `health` nesses namespaces. Não foi alterado binding, perfil, AAS, governança, serviço ACSM, persistência histórica nem apresentação: até existir integração explícita, os novos payloads não devem ser tratados como consumidos/persistidos pelo ACSM. A publicação MQTT é habilitada somente quando os flows forem importados e ativados manualmente.

## Componentes de referência e especializações

Foi preservado como referência o flow CPS-LAI-01 `node-red/lai/flows/cps-lai-01-adapter-v2-runtime-export-2026-12-16.json`: normalização/derivação, envelope OEE, tópicos separados e Health calculado pela escala `UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1`. O módulo novo reutiliza o envelope e declara origem `PHYSICAL_OPCUA`, preserva proveniência e aplica estados `PARTIAL` quando os parâmetros não existem.

Especializações: CPS-LAI-02 inicia observação na transição de `G2BG2` e qualifica excursão/retorno observável do conjunto do deslizador e vácuo; CPS-LAI-03 separa detecção, espera pré-transporte, transporte e pausas, encerrando somente após snapshots periódicos explicitamente em motor parado. A ausência de notificações não é interpretada como evento físico. Deduplicação usa `batchId`; qualidade exige `available`, valor não nulo e `statusCode Good`. `collectedAt` é a referência experimental e os timestamps OPC UA da amostra permanecem no payload de origem.

## Evidências de entrada

- CPS-LAI-02: `node-red/lai/diagnostics/cpslai2-physical-sensor-validation-v2.jsonl`, experimento `cpslai2-sensors-v2-joining-002`: 251 lotes, 3.012 leituras, 12 sinais, sem indisponibilidade, 10 operações físicas confirmadas e 10 sequências reconstruídas. Duração empírica informada: média 8.996,4 ms. A incerteza de fronteira configurada é ±1.000 ms por fronteira (até ±2.000 ms na diferença), não uma precisão de relógio.
- CPS-LAI-03: `node-red/lai/diagnostics/cpslai3-physical-sensor-validation-v1.jsonl`: Sorting 003 contou seis operações e seis sequências candidatas; a média empírica consolidada fornecida é 4.976,8 ms. Os ensaios Silver/Red/Black registraram nove destinos físicos corretos confirmados presencialmente. A incerteza configurada é ±500 ms por fronteira (até ±1.000 ms na diferença).
- Referência de classificação congelada, sem reestimação: `node-red/lai/diagnostics/sorting-classification-candidate-v1.json`. B1BG2+B1BG3 = SILVER; B1BG2 sem ativação amostrada de B1BG3 = RED; nenhuma ativação amostrada dos dois = BLACK. iResultValue não participa. Ausência de ativação amostrada não exclui pulsos menores que o período de 500 ms.

## Validação prospectiva — Mixed 005

Seleção exclusiva por `experimentId=cpslai3-sorting-mixed-005` no JSONL original acima. SHA-256 do arquivo integral: `B99253C9A25F5F7308946390DDCC11D9BC605FE4241C795BBFD4FD803C1B9761`. Foram encontrados 481 `BATCH_SNAPSHOT` e sete registros auxiliares, todos os 481 lotes completos a 500 ms, 6.253 leituras Good, zero indisponibilidades. Janela de lotes: 2026-12-21T22:23:14.831Z–2026-12-21T22:27:22.375Z; maior intervalo entre `collectedAt`: 535 ms; maior duração de leitura observada: 39 ms. `iResultValue` permaneceu 0 em todos os lotes. Valores brutos de B1BG2/B1BG3 foram inspecionados: quatro lotes com B1BG2 ativo e dois com B1BG3 ativo; cada ativação de B1BG3 coincidiu com B1BG2. O restante sem ativação é apenas ausência amostrada.

Aplicando sem ajuste as assinaturas anteriores a seis agrupamentos candidatos delimitados pela atividade de G1KF1_A1, a sequência de classes é RED, BLACK, RED, SILVER, BLACK, BLACK — 6/6 contra a ordem física declarada pelo pesquisador. Isso é uma correspondência preliminar de assinatura, não comprovação autônoma de qualidade ou destino. Em particular, a segunda janela não contém subida observada de nenhum dos sinais de presença candidatos; embora tenha assinatura amostrada BLACK, sua associação inequívoca a uma peça fica **INSUFFICIENT_EVIDENCE** pela regra de sequência identificada. Assim, a evidência é 6/6 no nível de agrupamentos candidatos, mas no máximo 5/6 com fronteira de presença digital observada. Não houve confirmação humana explícita de destino para Mixed 005; nenhum destino efetivo é afirmado.

Uma decomposição exploratória pelas transições do motor (grupo separado após intervalo superior a 3 s sem atividade) produziu durações de 4.658, 5.159, 5.745, 4.188, 5.220 e 3.071 ms; média 4.673,5 ms, mediana 4.908,5 ms, mínimo 3.071 e máximo 5.745 ms. São durações candidatas desse algoritmo de fronteira, não substituem a média consolidada do Sorting 003 nem constituem ciclo ideal. Para as duas janelas com presença anterior ao motor, essa espera foi excluída do tempo de transporte; tais esperas foram 11.456 e 8.259 ms na decomposição. A incerteza do início/fim continua limitada pela amostragem de 500 ms por fronteira, sem resolver pulsos subamostrados.

## Máquina observacional e contratos

Estados disponíveis: `IDLE`, `WAITING`, `PROCESSING`, `COMPLETED`, `INCOMPLETE_SEQUENCE`, `INDETERMINATE_SEQUENCE`, com comunicação e aquisição em campos independentes. `COMMUNICATION_LOST` é estado de comunicação/aquisição, não evento de parada física. Lacuna superior a `max(1000 ms, 2 × intervalo configurado)` invalida a cobertura e não é contada como downtime. Para Sorting, espera antes do primeiro motor não entra na duração; períodos de motor explicitamente parado são registrados como pausas, e 3 s de snapshots explícitos parados formam apenas encerramento candidato. Novos ensaios devem confirmar essa fronteira.

Health reutiliza a escala de razão não ponderada do CPS-LAI-01, restrita a integridade de aquisição, conformidade observacional de sequência e referência temporal empírica. Não mede saúde mecânica. Valores ausentes reduzem evidência; sinais ruins não viram zeros. A publicação inclui `communication`, `acquisition`, estado operacional, contagens de sequência e disponibilidade mecânica explicitamente falsa.

OEE não é declarado integralmente válido com os dados atuais. Availability permanece indisponível até fornecer janela planejada, cobertura explicitamente confirmada e tratamento de repousos/espera/lacunas. Performance oficial requer `idealCycleTimeMs` e fonte declarados; média experimental aparece apenas como proxy identificada. Joining Quality só pode ser configurada como proxy de conformidade de sequência (`SEQUENCE_CONFORMANCE_PROXY`), nunca qualidade da montagem. Sorting conserva classificação, mas Quality fica nula sem confirmação independente por peça de destino/aceitação. Não são inventados contadores de rejeição. Por isso `calculationState=PARTIAL` até componentes sustentáveis estarem configurados.

## Execução manual controlada

1. Confirmar `ALLOW_OPCUA_WRITES=false`; não ativar flows operacionais.
2. Importar `node-red/lai/flows/cps-lai-02-03-physical-oee-health-v1.json` e manter a aba desabilitada durante a revisão.
3. Importar, apenas para o CPS desejado, o flow de coleta existente: `node-red/lai/flows/cps-lai-02-physical-sensor-validation-v2.json` ou `node-red/lai/flows/cps-lai-03-physical-sensor-validation-v1.json`. Revisar o identificador/arquivo JSONL exclusivo, endpoint somente leitura e aba desabilitada.
4. Em janela aprovada, habilitar manualmente o coletor escolhido e a aba `CPS-LAI-02/03 | Physical OEE and Health V1`; os lotes completos chegam pela publicação física MQTT do próprio coletor. Não iniciar outro cliente OPC UA.
5. Manter OEE `PARTIAL` até parâmetros explicitamente aprovados. Os nodes manuais de configuração não têm repetição automática. Planejamento, ciclo ideal e proxy de Joining devem ser definidos conforme a política experimental local, não preenchidos com as médias fornecidas.
6. Conferir os tópicos físicos `cpslaiN/physical/data`, `/status`, `/oee`, `/health`, a proveniência, os IDs deduplicados, comunicação, lacunas e estado. Encerrar desabilitando o coletor e o adaptador; preservar JSONL original.

Não iniciar/reiniciar serviços: nenhum serviço foi iniciado nesta implementação. As duas abas experimentais existentes de aquisição e a nova aba adaptadora permanecem desabilitadas no arquivo; a ativação é manual. Nenhum serviço cognitivo foi habilitado.
