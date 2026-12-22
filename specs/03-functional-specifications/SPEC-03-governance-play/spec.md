# SPEC-03 — Governança e Play

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Etapa:** SDD-03.3  
**Data:** 2026-12-15  
**Dependências documentais:** SPEC-01 e SPEC-02, ambas versão 1.0, `APPROVED — Researcher Approved`, aprovadas em 2026-12-15 por `RESEARCHER`.

## Decisões aprovadas

- **DEC-SPEC03-001:** aprovados os quatro níveis auxiliares de demonstração — governança declarativa, governança decisória, execução governada e autogerenciamento distribuído — sem constituírem novas propriedades científicas.
- **DEC-SPEC03-002:** aprovada conceitualmente a política de revogação: bloquear nova entrada em Play; suspender novas ações dependentes; reavaliar autorizações antes da execução; preservar identidade, ciclo e monitoramento permitido; não executar automaticamente Stop/Unplug nem inferir parada física; exigir decisão explícita para restabelecimento. A suspensão da participação lógica em andamento permanece decisão arquitetural pendente.
- **DEC-SPEC03-003:** experimentos de execução governada permanecem bloqueados no ambiente operacional enquanto houver inconsistência do executor ou ausência de bindings autorizados; avaliação isolada futura exige isolamento comprovado.
- **DEC-SPEC03-004:** preservar autonomia local dos CPS, coordenação sistêmica da ACSM e participação humana conforme políticas; avaliação centralizada de políticas não demonstra, isoladamente, autonomia distribuída.

A aprovação documental não constitui validação experimental, autorização de atuação física ou confirmação de H1/H6. **Próxima especificação:** SPEC-04 — Monitoramento e Evolution, não iniciada.

## 1. Objetivo, escopo e rastreabilidade

Especificar governança, autonomia distribuída e participação operacional desde o resultado do Plug, com identidade, ciclo e perfil disponíveis, até a participação governada em Play. Evolution, aprendizagem, HCM distribuída e Unplug ficam para especificações posteriores. Stop, Maintenance e Return são estados/operações dentro de Play, não novas fases PPU. Não há planejamento, scheduling, sequenciamento ou controle da produção.

| Requisito | Cobertura | Limite |
|---|---|---|
| REQ-ARC-001, REQ-ARC-002 | Direta | Responsabilidades e coordenação desacoplada. |
| REQ-INT-002 | Direta | Separação dos estados lógico e físico. |
| REQ-PPU-002, REQ-PPU-003 | Direta | Admissão governada e participação em Play. |
| REQ-GOV-001, REQ-GOV-002 | Direta | Autonomia seletiva e gates lógico/físico. |
| REQ-MON-001, REQ-MON-002 | Parcial | Monitoramento local e visão sistêmica; interpretação/execução dependem de evidência experimental. |
| REQ-PER-001, REQ-PER-002 | Direta | Histórico, correlação e proveniência. |
| REQ-SRV-001 | Parcial | Serviços de Play existentes; disponibilidade observada pendente. |
| REQ-QOS-003 | Direta para avaliação | Decisões por entidade e intervenções humanas obrigatórias/evitáveis mensuráveis. |

Relaciona-se principalmente a H1 e H6 e, para disponibilidade/atualização operacional, a H3 e H5. Nenhuma hipótese é confirmada.

## 2. Distribuição de responsabilidades

| Entidade | Responsabilidade normativa |
|---|---|
| CPS | Monitorar/interpretar localmente, avaliar ações dentro da autoridade, preservar identidade e comunicar eventos sistêmicos. |
| ACSM | Coordenar visão sistêmica, avaliar gates/políticas, correlacionar ciclos e registrar decisões; não controlar diretamente ativos. |
| Operador humano | Aprovar/rejeitar quando exigido e autorizar separadamente qualquer atuação física futura. |
| CLP/ativo | Manter autoridade e segurança física; estado físico não é inferido do estado lógico. |

Eventos de impacto local permanecem no CPS dentro de limites governados; impactos sistêmicos devem ser comunicados à ACSM. Regra automática, recomendação cognitiva, decisão autônoma e coordenação sistêmica são categorias distintas.

## 3. Modelo de governança existente

O perfil correlaciona `cpsId`, `profileId`, versão, `plugCycleId`, `plugEventId`, estado do ciclo, template e políticas. Estados de perfil existentes: `NOT_DEFINED`, `PENDING_APPROVAL`, `APPROVED`, `DENIED` (`REJECTED` é normalizado para `DENIED`) e `REVOKED`. Há operações identificadas de criação, edição enquanto pendente, aprovação e rejeição; não foi identificada operação efetiva de revogação, embora o estado exista.

Resultados de política de ação: `ALLOW`, `HUMAN_APPROVAL`, `DENY`. Estados de ação humana são separados: `PENDING_HUMAN_APPROVAL`, `APPROVED`, `REJECTED`. Perfil aprovado não equivale a ação autorizada, recomendação não equivale a decisão, e autorização não comprova execução.

O histórico persistido registra perfis, versões, checks, decisões humanas, tentativas e resultados de execução, com outbox PPU/HCM. Existência do mecanismo não comprova aplicação operacional.

### Níveis auxiliares de demonstração

1. **Governança declarativa:** perfil, template, política e limites estão documentados.
2. **Governança decisória:** avaliação produz decisão rastreável, sem inferir execução.
3. **Execução governada:** ação autorizada chega ao destino correto e sua execução/recusa é observada.
4. **Autogerenciamento distribuído:** decisões locais e coordenação sistêmica são demonstradas com autoridade, comunicação e feedback.

Esses níveis não são novas propriedades científicas. Um nível não é presumido pela demonstração do anterior.

## 4. Governança seletiva

- **ALLOW:** ação dentro da política pode prosseguir sem nova aprovação humana, mas continua sujeita à segurança e ao binding autorizado.
- **HUMAN_APPROVAL:** cria ação pendente; nenhuma execução deve preceder decisão humana positiva.
- **DENY:** bloqueia a ação e registra causa.

O avaliador usa valor absoluto de `variation`: até `autonomousLimit` resulta `ALLOW`; acima deste e até `humanApprovalLimit`, `HUMAN_APPROVAL`; acima, `DENY`. Ação desconhecida ou variação inválida resulta `DENY`. Se o perfil não estiver `APPROVED`, o check retorna `DENY/GOVERNANCE_NOT_APPROVED`.

No AS-IS, `ALLOW` e aprovação humana positiva tentam chamar o executor; isso não garante sucesso. A separação entre avaliação, decisão, recomendação e execução deve ser preservada.

## 5. Templates dos CPS do LAI

Fonte: `lib/governance/policies.js`.

| CPS | Template/categoria | Ação | Política declarada | Limites declarados no template | Binding/estado físico |
|---|---|---|---|---|---|
| CPS-LAI-01 / `cpslai1` | `DISTRIBUTION_CONVEYOR` | `ADJUST_TRANSPORT_SPEED` | `autonomousAdjustmentLimit` | 10% autônomo; 20% aprovação humana | Executor associa a ação ao legado `cps7`, não a `cpslai1`; binding físico LAI não confirmado. Não há evidência de execução indevida. |
| CPS-LAI-02 / `cpslai2` | `JOINING` | `ADJUST_JOINING_FORCE` | `autonomousAdjustmentLimit` | 5% autônomo; 15% aprovação humana | Sem endpoint/binding no executor consultado; não confirmado. |
| CPS-LAI-03 / `cpslai3` | `SORTING` | `ADJUST_SORTING_THRESHOLD` | `autonomousAdjustmentLimit` | 5% autônomo; 10% aprovação humana | Sem endpoint/binding no executor consultado; não confirmado. |

Os percentuais são parâmetros lógicos do template, não limites físicos validados. Responsabilidade: avaliação pela governança ACSM; atuação física somente por CPS/CLP com binding confirmado e autorização específica. Até lá, ações devem ser informativas, simuladas em fixture isolada ou bloqueadas. Evidências futuras: perfil/ciclo, entrada, decisão, ator, binding, autorização física, resposta do CPS/CLP e estado antes/depois.

A inconsistência do executor é impeditiva para experimentos de execução governada que o utilizem operacionalmente. Deve haver correspondência comprovada entre CPS autorizado, identidade da ação e destino efetivo. `ALLOW` e aprovação humana positiva somente podem ser testados com isolamento comprovado do executor ou mecanismo sem atuação física.

## 6. Aprovação e gate de Play

Fluxo AS-IS: Plug → ciclo ativo → perfil `PENDING_APPROVAL` → aprovação/rejeição humana → avaliação do gate → transição lógica confirmada → Play.

O endpoint `POST /api/governance/cps/[cpsId]/play-gate` avalia o gate sem efetuar Play e exige identidade esperada. No caminho focalmente consultado, ele chama leituras de perfil/estado e funções de avaliação, sem gravação de check, histórico ou outro efeito persistente identificado. Por usar POST e depender de estado vivo, não é classificado genericamente como consulta sem efeitos; sua ausência de persistência deve ser verificada no ambiente/versão avaliado. Condições efetivas para PASS:

1. CPS registrado no estado de Plug e AAS presente;
2. perfil existente, `cpsId` correto, `profileId`, `plugCycleId` e `plugEventId` completos e coincidentes;
3. ciclo `ACTIVE`;
4. fase lógica atual `plug`;
5. projeção de governança `CONSISTENT` e perfil projetado correspondente;
6. perfil `APPROVED`.

Falhas retornam causas como `GOVERNANCE_IDENTITY_REQUIRED`, `GOVERNANCE_CYCLE_MISMATCH`, `CPS_NOT_REGISTERED`, `AAS_REQUIRED`, `GOVERNANCE_PROFILE_REQUIRED`, `GOVERNANCE_IDENTITY_INCOMPLETE`, `GOVERNANCE_CYCLE_INACTIVE`, `LIFECYCLE_PHASE_INCOMPATIBLE` e `GOVERNANCE_APPROVAL_REQUIRED`.

Compatibilidade da SPEC-02 é dependência científica aprovada, mas ainda não integra o gate implementado. `APPROVED` não supera outros gates. Aprovação, rejeição e demais operações de perfil são mutáveis; consultas de perfil/estado são observacionais.

### Revogação normativa proposta

Antes de Play, revogação deve bloquear nova entrada. Antes ou durante Play, deve impedir novas ações dependentes da autorização revogada e exigir reavaliação de autorizações pendentes ou concedidas antes de qualquer execução. Monitoramento permitido deve ser preservado. Revogação não infere parada física nem executa automaticamente Stop ou Unplug. Restabelecimento requer decisão explícita. A consequência sobre participação lógica já em andamento permanece decisão arquitetural pendente. A política foi aprovada conceitualmente por DEC-SPEC03-002, mas o mecanismo não foi identificado.

## 7. Separação de estados

| Estado | Fonte/autoridade | Interpretação |
|---|---|---|
| Fase PPU | ciclo/lifecycle ACSM+CPS | `plug`/`play`; Play lógico não prova movimento. |
| Ciclo | repositório de governança | `ACTIVE`/`CLOSED`, correlacionado a evento. |
| Perfil | governança | pendente, aprovado, negado ou revogado. |
| Elegibilidade de Play | lifecycle play gate | resultado composto e momentâneo. |
| Estado lógico do CPS | snapshot/contrato CPS | intenção/condição lógica. |
| Estado físico do CLP | CLP/telemetria validada | autoridade física independente. |
| Comunicação | MQTT/OPC UA/serviços | disponível, ausente ou desatualizada; não equivale ao estado físico. |

Comandos lógicos e físicos são distintos. `playAuthorization` correlacionada e `transitionConfirmed` sustentam projeção lógica de Play no store; não demonstram execução produtiva.

## 8. Participação em Play

Entrada exige gate aprovado e transição lógica correlacionada. Manutenção exige identidade/ciclo válidos, política vigente, recepção de dados e estados atualizados. CPS monitora localmente e publica dados/eventos; ACSM recebe, agrega visão sistêmica e coordena impactos. MQTT/adapters e `/api/acsm/play` oferecem mecanismos de comunicação/read model, mas disponibilidade e execução observada permanecem pendentes.

O serviço de Play projeta CPS ativos, OEE, saúde, estado sistêmico e, quando há evidência, aprendizagem/raciocínio/recomendação. Esta SPEC não ativa nem valida serviços cognitivos. Stop e Maintenance permanecem dentro de Play; Return retorna diretamente a Play e não é reintegração após Unplug.

## 9. Cenários de autogerenciamento distribuído

| Cenário | Responsável/decisão | Comunicação e evidência esperada |
|---|---|---|
| Evento local tratável | CPS, `ALLOW` dentro de limites | Evento, política, decisão local, ação/ausência de ação e feedback. |
| Evento com aprovação | CPS solicita; humano decide | `HUMAN_APPROVAL`, pendência, ator, decisão e execução separada. |
| Ação não autorizada | Governança bloqueia | `DENY`, causa e nenhuma execução. |
| Impacto sistêmico | CPS comunica; ACSM coordena | Evento correlacionado, participantes, decisão sistêmica e feedback. |
| Coordenação multi-CPS | ACSM coordena, CPS preservam autoridade | Estados, políticas equivalentes, decisões distribuídas e efeito por participante. |

Telemetria isolada ou aprovação humana isolada não comprova autogerenciamento distribuído. Não foi identificado fluxo executável completo para coordenação multi-CPS; autonomia local efetiva e comunicação de impactos exigem validação.

## 10. Segurança física

OPC UA permanece `READ_ONLY`; escrita física e alteração de parâmetros são proibidas. CLP preserva autoridade. `ALLOW` é autorização lógica restrita, nunca autorização física irrestrita. Velocidade, força e limiar permanecem informativos/simulados/bloqueados até binding confirmado e autorização experimental específica.

## 11. Falhas, rastreabilidade e avaliação científica

Play sem aprovação, perfil/ciclo ausente ou divergente, estado negado/revogado, política inexistente, valor fora de limite, recomendação sem autorização, comunicação/estado físico indisponível, persistência falha ou repetição devem produzir bloqueio/estado explícito e registro, sem execução presumida. Idempotência deve impedir repetição de ação; sua cobertura integral requer validação.

Cada trilha deve correlacionar CPS, ciclo, perfil/versão, política, evento, ação, recomendação, decisão/ator, autorização, execução efetiva separada, timestamps, evidências e resultado.

Métricas candidatas para H1/H6: decisões locais/sistêmicas/humanas, aprovações, ações bloqueadas, intervenções obrigatórias e evitáveis separadas, tempo de decisão/autorização e eventos sistêmicos comunicados. Sem limiares nesta etapa. H6 requer referência comparativa com condições/políticas equivalentes e a mesma definição de intervenção nos cenários. Remover segurança ou aprovações obrigatórias não é ganho de autonomia. H1 e H6 permanecem não confirmadas.

## 12. Lacunas

| Lacuna | Classificação |
|---|---|
| Revogação de perfil e consequência em Play | Mecanismo não identificado; impeditivo. |
| Bindings físicos das três ações LAI | Configuração/implementação não identificada; impeditivo para execução física. |
| Aplicação real de ALLOW/HUMAN_APPROVAL/DENY nos CPS LAI | Validação pendente; ações lógicas isoladas podem ser verificadas. |
| Transição completa para Play por CPS | Verificação/validação pendente. |
| Autonomia local com interpretação e feedback | Mecanismo parcialmente identificado; validação pendente. |
| Comunicação de impacto sistêmico e coordenação multi-CPS | Mecanismo executável completo não identificado. |
| Falha de persistência/reconciliação | Validação em ambiente isolado pendente. |
| Política de compatibilidade da SPEC-02 no gate | Decisão/implementação futura; não é gate atual. |
