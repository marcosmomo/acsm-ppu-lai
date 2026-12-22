# SPEC-06 — Unplug e reintegração

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Etapa:** SDD-03.6  
**Escopo:** especificação funcional; nenhuma operação PPU autorizada por este documento.

## Registro de aprovação

Decisões DEC-SPEC06-001 a DEC-SPEC06-007 aprovadas pelo pesquisador responsável. A aprovação documental não constitui validação experimental, autorização operacional ou confirmação de hipóteses. Próxima especificação: **SPEC-07 — Data Space, Sidecar e MES** (não iniciada).

## 1. Objetivo, fontes e rastreabilidade

Especificar retirada temporária/definitiva, encerramento do ciclo, substituição e reintegração dos CPS, com base no Capítulo 5 e nos requisitos aprovados. O requisito central é **REQ-PPU-005**: “O Unplug deve: registrar a retirada temporária ou definitiva; encerrar ou transicionar o ciclo aplicável; atualizar estado, representação e composição da MS Federation; coordenar impactos; e preservar o histórico. A reintegração do mesmo ativo deve ocorrer por novo Plug e nova verificação. A substituição por outro ativo deve ser tratada como retirada e integração de identidade distinta, ainda que desempenhe função equivalente.” A associação aprovada também estabelece que não se presume mecanismo de correlação com ciclos anteriores.

Relações diretas: REQ-PPU-005; REQ-PPU-002/003; REQ-GOV-001/002; REQ-PER-001/002; REQ-ARC-001/002; REQ-MON-002; REQ-QOS-001/002/003. REQ-AAS-001/002 e REQ-COG-001/002/003/004 são pertinentes à preservação e recuperação, parcialmente cobertas aqui; integração física e Data Space dependem das SPEC-01/07. Não alterar requisitos aprovados.

H4 é prioritária para tempos distintos de retirada, substituição e reintegração; H1 pode relacionar-se à coordenação/autogerenciamento, H2/H5 à consistência/disponibilidade, H6 à participação humana e H7 à preservação/recuperação de histórico. H3 somente se aplicável a latências de atualização de informação e com definição equivalente. Nenhuma hipótese está confirmada; comparações e protocolo são matéria transversal da SPEC-08.

SPEC-01 a SPEC-05 constam nos arquivos como `APPROVED — Researcher Approved`, versão 1.0, aprovadas por `RESEARCHER` em 2026-12-15. Permanecem válidas suas restrições e lacunas, em particular Plug/governança, Evolution, HCM e segurança física.

## 2. Conceitos e fronteiras

- **Stop**, **Maintenance** e **Return** são operações/estados dentro de Play, não fases PPU. Return após manutenção não é reintegração após Unplug.
- **Unplug** é retirada lógica temporária ou definitiva da composição do sistema de manufatura, com encerramento/transição do ciclo aplicável e preservação histórica. Não equivale a excluir AAS, apagar HCM, desconectar cabo, parar equipamento ou provar estado físico.
- **Substituição** combina retirada de um ativo e integração de outro com identidade própria; categoria funcional equivalente não basta para compatibilidade.
- **Reintegração** do mesmo ativo após Unplug ocorre por novo Plug e nova verificação, com novo ciclo correlacionável ao histórico anterior. Não reabre ciclo encerrado nem herda autorização.
- **Perda de comunicação** é condição de disponibilidade; não é, por si, solicitação, autorização ou confirmação de Unplug.

Não incluir planejamento, scheduling ou controle da produção.

## 3. Mecanismos existentes — AS-IS

### 3.1 Caminho ACSM e ciclo transacional

`app/api/acsm/plug/route.js` oferece GET de estado/projeção e POST que trata transições `unplug`/`unplugged` em `lifecycleTransition`. O caminho exige `cpsId`, `profileId`, `plugCycleId`, `plugEventId` e `unplugEventId`; valida a correlação de ciclo/perfil, chama `executeAcsmUnplug`, e prepara eventos `REQUESTED` e `COMPLETED`/`FAILED` no outbox PPU para publicação MQTT. A publicação usa publisher/outbox e pode falhar independentemente do resultado da operação; emitir evento não prova recepção por todos os participantes.

`lib/acsm/unplugLifecycle.mjs` confirma que o CPS está registrado, valida ciclo governável correlacionado, atualiza lifecycle lógico ACSM para `unplug` e chama fechamento correlacionado do ciclo/perfil, retornando estado `unplugged` e status de ciclo. É transação lógica em stores ACSM; não prova parada/desconexão física. `plugPostHandler` diferencia transição explícita de Unplug de atualização observacional de snapshot: somente a transição explícita fecha ciclo. Estado/caminho legado deve ser distinguido do orquestrador transacional isolado.

As evidências não são intercambiáveis: resultado `BACKEND_ACCEPTED` é confirmação lógica da autoridade/backend; fechamento persistido do ciclo/perfil é etapa distinta; publicação no MQTT, recepção por consumidor, atualização sistêmica da projeção e confirmação de aplicação também são fatos separados. QoS 1 não comprova consumo nem conclusão. A autoridade definitiva para encerrar o ciclo e a coordenação entre o caminho existente e o orquestrador são decisões arquiteturais futuras, sem integração nesta etapa.

`lib/governance/transactionalPlugUnplugOrchestrator.mjs` compõe adapters, autoridade de lifecycle e evidência persistida, exigindo identidade exata CPS/Plug event/cycle/profile e evidência validada `BACKEND_ACCEPTED`; reserva/preparação, transição/evidência e fechamento são etapas/commits distintos, com retry pela mesma identidade. A prontidão declarada é `BLOCKED` em modo `ISOLATED_PROTOTYPE` por ausência de autoridade operacional, identidade de serviço, confirmação física e integração runtime/suspensão de writers. Portanto, não confundir mecanismo transacional isolado ou caminho legado parcialmente verificado com fluxo operacional ponta a ponta validado.

### 3.2 MQTT, projeções e evidências

`CPSContext.js` subscreve `acsm1/lifecycle/unplug_request`; ao receber solicitação compatível remove CPS da lista `addedCPS`, atualiza projeção/registry, registra histórico e pode publicar lifecycle. Foi identificada inconsistência potencial: a projeção pode usar `unplug` ou `maintenance` conforme o motivo, embora o fluxo também atribua fase lifecycle `unplug`; o motivo isolado não estabelece a operação correta. Isso não confirma falha ocorrida, mas exige coerência futura entre operação solicitada, transição confirmada, estado persistido e projeção. Maintenance deve preservar ciclo e permitir Return no mesmo ciclo; Unplug temporário remove da composição ativa e eventual retorno demanda novo Plug; Unplug definitivo encerra participação preservando histórico. Perda de comunicação não confirma retirada. Há deduplicação temporal no handler. Isso caracteriza atualização de projeção de interface, não fechamento de ciclo ou ACK de todos os consumidores. `unplugNotification.mjs` publica QoS 1, não retained, apenas se cliente conectado; não foi identificado ACK de aplicação que comprove conclusão em todos os destinos.

Eventos PPU de solicitação/outcome correlacionam `cpsId`, `plugCycleId`, `unplugEventId`, `plugEventId` e perfil quando disponíveis. O armazenamento/outbox, logs, projeção e eventos são evidências distintas. Persistência/reconciliação ponta a ponta de todos os participantes não está demonstrada. A Baseline declara Unplug transacional implementado e parcialmente verificado, mas sem sequência física completa; correlação histórica de reintegração não demonstrada.

### 3.3 Governança, solicitante e efeitos

O endpoint mutável observado é POST `/api/acsm/plug` com `lifecycleTransition`; o estado de autorização é validado por identidade/ciclo/perfil. O evento de outbox usa ator técnico publicador `acsm1`; isso não identifica o solicitante original. A rota de notificação também atende pedidos MQTT do CPS. Não foi identificado nesta inspeção um contrato único que diferencie normativamente solicitante CPS, ACSM e operador, nem política geral de aprovação específica para Unplug. Validação de identidade/ciclo/perfil não equivale a autorização específica de retirada. Aprovação de Play não deve ser presumida como autorização de retirada. Operações de fechamento alteram stores de ciclo/perfil e projeção; GET é consulta. Solicitação, autorização, transição lógica, publicação, recepção e confirmação são atos distintos.

Estados nomeados `REQUESTED`, `COMPLETED`, `FAILED`, `CLOSED` e flags/evidências citadas são os identificados nos contratos consultados; não representam taxonomia universal. Retirada temporária/definitiva e razão não foram confirmadas como estado/campo persistido uniforme. Não inventar endpoint, ACK, estado ou policy.

## 4. Fluxo normativo e responsabilidades

**Solicitação → identificação/correlação → avaliação de impacto → decisão governada → retirada lógica → fechamento/transição do ciclo → atualização sistêmica → preservação de histórico → feedback.**

- **CPS:** pode sinalizar necessidade/evento local; mantém sua identidade, estado local e conhecimento sob sua autoridade; confirma apenas fatos que realmente observa.
- **ACSM:** resolve identidade/ciclo, coordena impactos e composição da MS Federation, aplica fluxo governado, atualiza projeções e preserva evidência sistêmica; não declara fato físico sem fonte autorizada.
- **Operador:** fornece decisão/intervenção quando política exigir; identidade, decisão e motivo devem ser rastreáveis.
- **CLP/ativo:** continua autoridade do estado físico. Esta SPEC não envia comando físico nem presume parada segura.

Condições obrigatórias de conclusão lógica: (1) identidade e ciclo correlacionados; (2) autoridade e autorização específica verificadas; (3) transição lógica confirmada por fonte autorizada; (4) fechamento/transição final do ciclo conforme política; (5) participação e projeções lógicas consistentes; (6) ações/autorização pendentes tratadas; (7) histórico, identidade, AAS e HCM preservados; (8) impactos obrigatórios aplicáveis comunicados/tratados. Dependem do cenário: confirmação de recepção/ACK de aplicação, avaliação ou reconfiguração de dependências, retirada temporária versus definitiva e efeitos DS Federation. Confirmação física não é requisito para provar exclusivamente retirada lógica; permanece limitação e não é fornecida pela prontidão do orquestrador identificado.

Autorização de retirada, execução de transição lógica e confirmação de efeito são separadas. Como proposta normativa, autorização associada a ciclo encerrado não autoriza novas ações; ações pendentes devem ter tratamento explícito; mensagens tardias não podem reabrir ciclo encerrado nem afetar outro ciclo. Não impor atomicidade distribuída como única solução: consistência, ausência de encerramentos órfãos e reconciliação são resultados verificáveis. A política específica de autorização de retirada e a autoridade final de encerramento permanecem decisões pendentes. Mensagem atrasada não pode reativar ciclo encerrado implicitamente.

## 5. Impacto, substituição e reintegração

A avaliação de impacto reutiliza conceitualmente a compatibilidade (SPEC-02), governança (SPEC-03), impactos/Evolution (SPEC-04) e experiência/HCM (SPEC-05). Examina capacidades, serviços, interfaces/contratos, dependências, participantes, necessidade funcional e recursos compartilhados. Pode justificar ausência de impacto relevante; não implica sempre substituição ou reconfiguração multi-CPS. Não criar avaliador redundante.

Substituição aplica as decisões aprovadas na SPEC-02: avaliação documental, técnica, funcional e operacional no escopo definido, com resultados `COMPATIBLE`, `INCOMPATIBLE` ou `INDETERMINATE`; ausência de evidência não é compatibilidade. Categoria ECLASS isolada não basta. `COMPATIBLE` encaminha ao fluxo normal de governança, mas não é admissão nem autorização de Play; `INDETERMINATE` exige informação complementar/avaliação humana e `INCOMPATIBLE` não conclui admissão para a necessidade. Substituição exige identidade distinta, nova resolução AAS, novo Plug/ciclo e governança própria. O novo ativo não herda identidade, perfil, autorização, AAS ou histórico do retirado; pode manter referência autorizada a experiências pertinentes sem transferência de propriedade.

Reintegração do mesmo CPS exige novo Plug governado, reconhecimento de identidade, nova verificação AAS/autorização, exame de mudanças durante ausência, compatibilidade apropriada, novo ciclo/perfil e vínculo explícito com ciclos anteriores. Conclusão de Plug não significa restabelecimento da participação governada em Play: o gate de Play e aprovação exigida devem ser satisfeitos separadamente. A regra de correlação histórica continua pendente onde o mecanismo não a oferece. Recuperar conhecimento anterior pode apoiar decisão, mas não autoriza participação. Nenhuma autorização anterior é reutilizada.

Encerramento de Unplug não exclui AAS/identidade, eventos, ciclos, decisões, autorizações, episódios HCM, conhecimento, proveniência, resultados ou feedback. Não se presume transferência integral da HCM local para ACSM; compartilhamento seletivo e soberania da SPEC-05 permanecem.

Unplug da MS Federation não é automaticamente saída da DS Federation. Recursos publicados, contratos e acessos externos podem exigir procedimento separado, definido na SPEC-07; nenhuma operação federada é coberta/executada aqui.

## 6. Falhas, consistência e segurança

Especificar tratamento observável para perda de comunicação, evento duplicado/tardio, confirmação ausente, identidade/ciclo/perfil divergente, persistência indisponível, publicação/recepção parcial, projeções divergentes, autorização pendente e reintegração inválida. Registrar separadamente detecção, registro, tratamento e recuperação demonstrada; não presumir recuperação automática. Repetição idempotente não pode apagar histórico nem fechar ciclo diferente.

Preservar OPC UA `READ_ONLY`; proibidas escrita nos CLPs, desconexão física ou interrupção de produção. Não acessar executor operacional inseguro nem executar qualquer operação PPU nesta SPEC. Mutação lógica futura requer autorização específica e isolamento experimental comprovado.

## 7. Avaliação científica e níveis auxiliares

Métricas candidatas: tempos de integração/Plug, retirada lógica, fechamento confirmado, atualização sistêmica, substituição e reintegração; inconsistências detectadas/corrigidas; histórico recuperável; dependências afetadas/reconfiguradas; intervenções humanas. Para H4, cada tempo tem eventos equivalentes previamente definidos de origem e conclusão: conclusão de Plug é distinta do restabelecimento de participação governada em Play. Comparar tentativas equivalentes e incluir falhas, tentativas incompletas e denominadores, sem exclusão silenciosa. Condições, denominadores e comparação aprovados ficam para SPEC-08; sem limiares/resultados presumidos.

Níveis auxiliares (não são propriedades científicas novas): (1) retirada lógica e fechamento rastreáveis; (2) retirada governada com impacto avaliado; (3) substituição/reintegração funcionalmente compatível; (4) autogerenciamento distribuído da retirada e recomposição. Avaliar separadamente; interface removida não prova Unplug, novo cadastro não prova reintegração, e nível superior não decorre do inferior.

## 8. Lacunas e classificação

| Tema | Situação conhecida | Lacuna/condição |
|---|---|---|
| Unplug ACSM | Lifecycle lógico, validação correlacionada, fechamento de perfil/ciclo e outbox identificados | Parcialmente verificado; solicitante/política temporária-definitiva e confirmação de ponta a ponta pendentes |
| Orquestrador transacional | Implementação isolada exige evidência persistida e identidade exata | Prontidão explicitamente BLOCKED; não integrada operacionalmente conforme readiness |
| Projeção ACSM | CPS removido de lista e estado lógico/history atualizado por handler | Não demonstra encerramento, recepção geral nem estado físico |
| Preservação AAS/HCM | Stores e mecanismos históricos separados identificados | Integridade/recuperação após retirada e retenção por identidade/ciclo requerem validação |
| Impacto/substituição | Avaliadores relacionados nas SPEC-02/04 | Avaliação de saída/substituto e efeito multi-CPS não demonstrados como fluxo integrado |
| Reintegração/correlação | Novo Plug é caminho normativo | Vínculo entre ciclo anterior e novo ciclo, nova política e recuperação autorizada requerem decisão/verificação |
| DS Federation | SPEC-07 separa operações externas | Efeito do Unplug local sobre publicação/contratos permanece externo e pendente |

Classificar ações futuras como verificação, configuração, validação, decisão arquitetural ou possível implementação complementar; não converter lacuna automaticamente em implementação.
