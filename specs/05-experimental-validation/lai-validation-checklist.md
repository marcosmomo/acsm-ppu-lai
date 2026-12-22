# Roteiro de validação presencial — LAI/UFSC

**Base:** oito SPEC aprovadas (v1.0) e `specs/04-gap-consolidation/action-plan.md`  
**Estratégia:** priorizar os três CPS físicos; implementar/validar computacionalmente lacunas somente após evidência de campo e decisão do pesquisador.  
**Execução:** roteiro futuro; nenhum serviço ou experimento foi iniciado nesta etapa.

## Regras de campo

- Obter autorização do laboratório e do pesquisador; registrar responsável, janela, versão, perfil, AAS/mapping carregados e condição inicial.
- Preservar OPC UA `READ_ONLY`, `ALLOW_OPCUA_WRITES=false` e intertravamentos do CLP. Manter os executores de ações físicas inativos; não chamar endpoints de execução governada.
- Interromper o CPS afetado diante de identidade, endpoint, binding, autorização ou estado ambíguo. Registrar `BLOCKED` e prosseguir com atividades independentes.
- Não alterar AAS, mappings, flows, políticas ou dados durante uma execução para obter `PASS`. Mudança necessária segue controle/aprovação e exige nova execução.
- Testes de falha/mutação que exijam isolamento computacional não são executados no ambiente de campo; registrar impedimento para avaliação posterior isolada.
- Estados dos critérios/experimentos permanecem os definidos nas SPEC: `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`. Evidência histórica fica separada e só é reaproveitada por decisão do pesquisador.

## A — Preparação

### Autorização, segurança e preservação

- [ ] Confirmar autorização, responsável pelo CLP, regras de segurança e janela aprovada.
- [ ] Confirmar leitura OPC UA; escrita desabilitada no adapter, política/configuração e permissões do servidor. Se não for possível comprovar, bloquear a sessão.
- [ ] Confirmar que executor governado está inativo/isolado; o vínculo legado `ADJUST_TRANSPORT_SPEED → cps7` impede execução governada. Não testar ações físicas.
- [ ] Registrar versão/commit do protótipo, Node.js/Node-RED, flows, adapters, AAS/revisões, mappings, perfil de deployment e relógios. Não registrar segredos.
- [ ] Preservar stores JSON e, se aplicável, realizar backup autorizado das bases antes de operações mutáveis. Identificar destino e responsável pelo backup; não usar banco operacional como fixture descartável.
- [ ] Confirmar rede, hosts, serviços já ativos, ausência de instâncias concorrentes e alcance necessário. Não inicializar serviços sem identificar perfil e proprietário.

### Serviços e portas a confirmar

| Componente | Endereço/porta documentado | Ação de campo |
|---|---|---|
| CLPs OPC UA | CPS-01 `opc.tcp://192.168.1.10:4840`; CPS-02 `.20:4840`; CPS-03 `.30:4840` | Confirmar presencialmente; conexão apenas pelo procedimento READ_ONLY aprovado. |
| Node-RED | `1881`; browse isolado `1882` apenas se autorizado | Confirmar runtime/flow e mapping ativos no host LAI. |
| Mosquitto | Compose `1883/9001` **ou** Windows LAI `1885/9003` | Pesquisador escolhe e registra um perfil; não misturar nem iniciar broker duplicado. |
| ACSM | `127.0.0.1:3000` | Confirmar aplicação e broker efetivamente usados. |
| MongoDB | `127.0.0.1:27017` | Confirmar apenas se o perfil exigir persistência. |
| Persistência CPS-01 | `3011`; query APIs CPS `3101–3103` | Opcionais conforme cenário aprovado; confirmar configuração e autenticação. |

Consulta de estado antes de qualquer inicialização (PowerShell):

```powershell
Get-Service MongoDB, mosquitto
Get-NetTCPConnection -State Listen -LocalPort 27017,1881,1882,1883,1885,3000,3011,3101,3102,3103,4840,9001,9003 -ErrorAction SilentlyContinue
```

Comandos documentados para inicialização futura, somente por responsável autorizado, se o perfil escolhido e as dependências estiverem confirmados:

```powershell
# Host ACSM, na raiz do repositório
npm run dev

# Host do LAI; usar runtime existente e flow aprovado
Set-Location node-red/lai
npx node-red --userDir .node-red-lai

# Persistência CPS-01, apenas quando incluída no perfil; variáveis/segredos via ambiente protegido
npm start --prefix services/cps-lai-01-persistence

# Query APIs somente quando necessárias e configuradas
npm run start:query-api --prefix services/cps-lai-01-mongodb
npm run start:query-api --prefix services/cps-lai-02-mongodb
npm run start:query-api --prefix services/cps-lai-03-mongodb
```

Não iniciar cognição, Data Space, Sidecar, Cloudflare, MES ou Compose completo para integração física básica. Não habilitar ingestão de CPS-02/03 antes do comissionamento correspondente. A lista de comandos não substitui confirmação de variáveis, credenciais, dependências ou autorização.

## B — Integração física individual

Executar e registrar cada CPS separadamente; uma pendência não bloqueia os demais. Para cada campo, preservar origem, transformação, timestamp, qualidade e evidência física observada. Dados sintéticos/default ou históricos não contam como amostra física atual.

| CPS / necessidade | Verificações de campo | Referências principais |
|---|---|---|
| **CPS-LAI-01 — Distribution/Conveyor** | Identidade/AAS v1 r4; endpoint; NodeIds, tipos e semântica dos bindings; leituras válidas; contrato OperationalData/State, Health e OEE; publicação/recepção MQTT; persistência se incluída. OEE só com dados e fórmula qualificados. | SPEC-01 AC-01-001–021; EXP-01-001–005, 010–014. |
| **CPS-LAI-02 — Joining** | Identidade/AAS v1 r3; descoberta somente leitura se necessária; bindings físicos supervisionados; dados/Health/OEE aplicáveis; isolamento de identidade/tópicos e recepção ACSM. | SPEC-01 AC-01-001–021; EXP-01-006–007, 010–014. |
| **CPS-LAI-03 — Sorting** | Identidade/AAS v1 r3; descoberta somente leitura se necessária; bindings físicos supervisionados; dados/Health/OEE aplicáveis; isolamento de identidade/tópicos e recepção ACSM. | SPEC-01 AC-01-001–021; EXP-01-008–014. |

Por CPS: confirmar CLP/endpoint e qualidade OPC UA; bindings; flow/adaptador e perfil MQTT; contrato e consumidor ACSM; origem e atualidade dos dados; persistência condicional. Aumentar para integração de 2 e 3 CPS só após registros independentes e autorização. Não generalizar a três CPS como escalabilidade industrial.

## C — Gerenciamento integrado

Avançar após integração física suficiente e preservar os gates existentes. Qualquer operação que altere ciclos, governança, AAS ou HCM requer backup, autorização específica e controle de estado; não usar executores físicos.

| Tema | Roteiro e referências |
|---|---|
| AAS/ECLASS, Plug e compatibilidade | Resolver identidade e AAS oficial; validar sintaxe/estrutura e reconhecimento ECLASS; comparar necessidades aprovadas com evidência disponível. Compatibilidade documental não prova operação nem autoriza Play. SPEC-02 AC-02-001–025; EXP-02-001–016. |
| Governança e Play | Conferir CPS/ciclo/perfil/gate, PENDING_APPROVAL e decisão; avaliar Play apenas lógico, sem execução de ações físicas. ALLOW/HUMAN_APPROVAL/DENY só conforme política e ambiente autorizados. SPEC-03 AC-03-001–028; EXP-03-001–020. |
| Monitoramento e Evolution | Separar estados físicos/lógicos, freshness e mudanças relevantes; comparar AAS ativa/candidata sem promover candidata. Autorreconfiguração só é demonstrada com efeito efetivo, governança e autorização isolada. SPEC-04 AC-04-001–030; EXP-04-001–021. |
| Cognição e HCM | Qualificar origem/proveniência, memória local/sistêmica, recuperação e reutilização; manter serviço cognitivo desativado salvo aprovação própria. Consulta/apresentação não prova aprendizagem ou reutilização. SPEC-05 AC-05-001–030; EXP-05-001–021. |
| Unplug, substituição e reintegração | Distinguir manutenção/Return de Unplug e perda de comunicação; exigir correlação, autorização, fechamento e preservação histórica. Novo Plug/ciclo/governança para reintegração; sem herdar autorização. Se a operação mutável não puder ser isolada/autorizada, registrar `BLOCKED`. SPEC-06 AC-06-001–030; EXP-06-001–020. |

## D — Data Space

Somente sessão manual do pesquisador, após autorizações e dependências externas confirmadas. Não automatizar publicação/discovery/negociação/consumo, não registrar participantes por este roteiro e nunca expor segredos. Distinguir plano de controle do plano de acesso, recurso descoberto de autorizado e acesso de utilização efetiva.

- [ ] Sidecar/identidade/endpoint e disponibilidade: SPEC-07 AC-07-001–005, 029; EXP-07-001–003, 020.
- [ ] Seleção/publicação por proprietário, metadados e catálogo: AC-07-006–011; EXP-07-004–008.
- [ ] Discovery, negociação, contrato, autorização e acesso permitido/negado: AC-07-009–020; EXP-07-009–015.
- [ ] Consumo ACSM em Play, provider/consumer MES e HCM: AC-07-021–026; EXP-07-016–019.
- [ ] Efeitos de Evolution/Unplug, métricas e consolidação: AC-07-027–030; EXP-07-020–021.

MES permanece serviço experimental de ordens sintéticas/read-only; consulta externa em seu nome não comprova que o MES seja consumidor. Se rede, autorização ou contrato não estiverem disponíveis, registrar impedimento e continuar etapas independentes.

## E — Registro de resultados e evidências

Preencher uma linha por critério/experimento aplicável; referenciar o documento original, sem alterar seu estado ou redefinir seu conteúdo.

| CPS/tema | AC ou EXP | Resultado esperado | Resultado observado | Evidência (ID/local sanitizado) | Pendência/impedimento |
|---|---|---|---|---|---|
|  |  |  |  |  |  |

Registrar data/hora, operador, ambiente, versão, AAS/mapping, configuração sanitizada, pré-condições, origem dos dados e resultado. Manter logs, capturas e respostas sem credenciais/tokens; distinguir evidência histórica de atual. Métricas, eventos, denominadores, freshness, relógios e comparação devem ser definidos e aprovados antes da coleta correspondente (SPEC-08 AC-08-001–031; EXP-08-001–024; MET-08-01–19). Não contar evidência compartilhada como repetição independente.

### Consolidação

- [ ] Registrar `PASS`, `FAIL`, `BLOCKED` ou `NOT_APPLICABLE` somente com justificativa/evidência pertinente; manter `NOT_EXECUTED` antes da execução.
- [ ] Documentar desvios, perdas, timeouts, dados ausentes e tentativas incompletas; não inferir conclusão nem preencher valores ausentes.
- [ ] Prosseguir com atividades independentes quando uma função estiver bloqueada; encaminhar lacunas observadas para decisão do pesquisador antes de qualquer implementação complementar.
- [ ] Consolidar resultados técnicos separadamente de avaliação de requisitos, propriedades científicas e hipóteses. Nenhuma hipótese é confirmada por este roteiro.
