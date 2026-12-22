# SPEC-03 — Critérios de aceitação

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Estados:** `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`.

**Decisões registradas:** DEC-SPEC03-001 (níveis auxiliares), DEC-SPEC03-002 (revogação conceitual), DEC-SPEC03-003 (bloqueio da execução governada operacional) e DEC-SPEC03-004 (responsabilidades distribuídas). Aprovação documental não constitui validação, atuação física ou confirmação de H1/H6. **Próxima:** SPEC-04 — Monitoramento e Evolution, não iniciada.

Código existente não constitui PASS; autorização não comprova execução.

| ID | Requisitos | Componente | Pré-condições | Comportamento/verificação | Evidência e PASS objetivo | FAIL/BLOCKED/N/A e limitações |
|---|---|---|---|---|---|---|
| AC-03-001 | REQ-PPU-002, REQ-GOV-001 | Perfil/ciclo | Plug válido | Associar perfil ao CPS, evento e ciclo corretos | Identidades completas e coincidentes | FAIL em divergência; BLOCKED sem ciclo seguro |
| AC-03-002 | REQ-GOV-001 | Perfil | Novo ciclo Plug sem perfil ativo | Criar `PENDING_APPROVAL` somente para o novo ciclo | Estado/histórico correlacionados, sem alterar ciclo anterior | FAIL se ciclo novo nascer aprovado ou ciclo existente for recriado |
| AC-03-003 | REQ-GOV-002 | Gate/transição | Perfil pendente | Avaliador deve negar elegibilidade; mecanismo de transição deve efetivamente permanecer bloqueado | Resposta `GOVERNANCE_APPROVAL_REQUIRED` e evidência independente de ausência de transição | FAIL se avaliação negar mas transição ocorrer; BLOCKED se bloqueio efetivo não observável |
| AC-03-004 | REQ-GOV-001, REQ-PER-001 | Aprovação | Perfil pendente e identidade esperada | Aprovar com ator/timestamp | Perfil `APPROVED` e histórico | BLOCKED sem autorização para mutação |
| AC-03-005 | REQ-GOV-001 | Rejeição | Perfil pendente | Resultar `DENIED` e manter bloqueio | Decisão/ator e gate bloqueado | BLOCKED sem ambiente isolado |
| AC-03-006 | REQ-GOV-001/002 | Revogação | Perfil aprovado antes ou durante Play | Antes de Play bloquear entrada; durante Play impedir novas ações/reavaliar autorizações, preservar monitoramento e não inferir Stop/Unplug | Evidências separadas por momento; restabelecimento só por decisão explícita | BLOCKED: operação não identificada; participação lógica em andamento é decisão pendente |
| AC-03-007 | REQ-GOV-002 | Lifecycle gate | Perfil aprovado | Exigir cadastro, AAS, ciclo ativo, fase plug e consistência | Todas as condições e `GOVERNANCE_GATE_PASSED` | FAIL se aprovação isolada bastar |
| AC-03-008 | REQ-PPU-002 | Gate/ciclo | Identidade inválida | Rejeitar ciclo/perfil divergente | Causa explícita e sem transição | FAIL em aceitação parcial |
| AC-03-009 | REQ-GOV-001 | Policy evaluator | Perfil aprovado; executor comprovadamente isolado | Testar zero, abaixo/no limite autônomo e variações negativas pelo valor absoluto; produzir `ALLOW` somente quando aplicável | Decisão/política e ausência de atuação física | FAIL em fronteira incorreta; não comprova execução |
| AC-03-010 | REQ-GOV-001 | Avaliador/pendência/humano | Perfil aprovado; faixa humana; executor isolado | Separar resultado `HUMAN_APPROVAL`, criação da pendência `NOT_EXECUTED` e decisão humana posterior | Ordem causal e estados distintos; nenhuma execução anterior | FAIL se confundir etapas ou executar antes |
| AC-03-011 | REQ-GOV-001 | Policy evaluator | Casos controlados | Testar acima do limite humano, ação desconhecida, valor inválido e perfil não aprovado; produzir `DENY` com causa | Matriz de fronteiras/erros e ausência de execução | FAIL em aceitação indevida |
| AC-03-012 | REQ-GOV-002, REQ-PER-002 | Executor/trilha | Decisão produzida; executor isolado | Separar decisão, autorização e execução e validar CPS/ação/destino | Campos/tempos/destino distintos e sem chamada não autorizada | FAIL se autorização virar execução ou destino divergir |
| AC-03-013 | REQ-GOV-001 | Template/executor cpslai1 | Fonte carregável | Expor template correto e identificar associação legada `ADJUST_TRANSPORT_SPEED`→`cps7` | Correspondência exata e executor bloqueado/isolado | BLOCKED para execução operacional; não afirma execução indevida |
| AC-03-014 | REQ-GOV-001 | Template/executor cpslai2 | Fonte carregável | Confirmar template e ausência de endpoint/binding LAI identificado | Correspondência e nenhuma tentativa física | BLOCKED para execução governada |
| AC-03-015 | REQ-GOV-001 | Template/executor cpslai3 | Fonte carregável | Confirmar template e ausência de endpoint/binding LAI identificado | Correspondência e nenhuma tentativa física | BLOCKED para execução governada |
| AC-03-016 | REQ-GOV-002, REQ-INT-002 | Segurança/executor | Qualquer decisão | Exigir correspondência CPS–ação–destino, isolamento e bloquear atuação não autorizada | READ_ONLY e ausência de escrita/chamada física | FAIL em destino divergente/escrita; física N/A sem autorização |
| AC-03-017 | REQ-PPU-003 | Entrada Play | Gate válido e operação autorizada | Confirmar transição lógica correlacionada | Antes/depois, autorização e confirmação | BLOCKED sem autorização experimental |
| AC-03-018 | REQ-INT-002 | Estados | Snapshot completo | Separar fase, ciclo, perfil, elegibilidade, lógico, físico e comunicação | Fonte/autoridade de cada estado | FAIL se Play implicar movimento |
| AC-03-019 | REQ-PPU-003, REQ-MON-002, REQ-QOS-003 | Play | CPS logicamente em Play; janela e condição de atualidade previamente aprovadas | Observar participação sustentada por dados atuais | Série temporal, timestamps e proveniência conforme definição prévia | BLOCKED sem LAI; sem limiar arbitrário; lógica isolada é parcial |
| AC-03-020 | REQ-GOV-001, REQ-MON-001 | CPS | Evento local controlado | Produzir decisão local governada e feedback | Evento→política→decisão→resultado e evidência da autoridade local que decidiu | BLOCKED se autoridade/mecanismo não forem demonstráveis |
| AC-03-021 | REQ-ARC-001, REQ-MON-002 | CPS/ACSM | Evento sistêmico controlado | Comunicar impacto à ACSM | Mensagem correlacionada e recebimento | BLOCKED sem mecanismo executável |
| AC-03-022 | REQ-ARC-001, REQ-GOV-001 | ACSM/CPS | Dois ou mais CPS | Demonstrar coordenação com decisão/efeito, não mera agregação de telemetria | Evento sistêmico, decisão coordenadora e respostas por participante | BLOCKED: fluxo completo não identificado |
| AC-03-023 | REQ-PER-001/002 | Persistência | Evento/ação | Rastrear somente até a etapa efetivamente atingida: avaliação, autorização, bloqueio ou execução | Trilha recuperável sem fabricar execução para ação bloqueada | FAIL em elo exigível ausente ou execução fictícia |
| AC-03-024 | REQ-GOV-001 | Operador | Aprovação obrigatória | Registrar decisão humana antes da ação | Ator/tempo/decisão e ordem causal | FAIL se execução preceder decisão |
| AC-03-025 | REQ-PPU-003, REQ-GOV-001 | Falhas/idempotência | Casos isolados | Tratar falhas e repetição sem duplicidade | Causas e estado consistente | BLOCKED sem injeção segura |
| AC-03-026 | REQ-PER-002 | Evidências | Experimento identificado | Qualificar origem real/sintética e atual/histórica | Pacote reproduzível | FAIL em proveniência ausente |
| AC-03-027 | REQ-PPU-003 | Stop/Maintenance/Return | Play válido | Tratá-los como operações/estados em Play | Fase PPU continua Play; Return não é reintegração | BLOCKED se operação mutável não autorizada |
| AC-03-028 | REQ-GOV-001, REQ-PER-001 | Persistência | Falha segura | Distinguir decisão persistida, falha e reconciliação | Estado final e trilha consistente | Registro isolado não prova recuperação |

## Decisão

Aceitação parcial pode comprovar perfil, templates, política e gate isoladamente. Validação integral exige critérios aplicáveis de Play, autonomia, comunicação, coordenação, segurança e rastreabilidade. Critérios bloqueados não recebem PASS nem confirmam H1/H6.
