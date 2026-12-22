# SPEC-04 — Critérios de aceitação

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Estados:** `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`.

**Decisões registradas:** DEC-SPEC04-001 a DEC-SPEC04-006. A aprovação documental não constitui validação experimental, autorização física ou confirmação de hipóteses. **Próxima:** SPEC-05 — Cognição e HCM distribuída, não iniciada.

Comparação AAS não comprova Evolution completa; notificação não comprova reconfiguração.

| ID | Requisitos | Componente | Pré-condição | Comportamento/verificação | Evidência/PASS objetivo | FAIL/BLOCKED/N/A |
|---|---|---|---|---|---|---|
| AC-04-001 | REQ-MON-001 | CPS | Fonte autorizada | Monitorar estado/dados locais com timestamp | Amostra atual, fonte e qualidade | BLOCKED sem CPS/LAI |
| AC-04-002 | REQ-MON-002 | ACSM/read model | Publicação válida | Receber/projetar por CPS | Mensagem e projeção correlatas | FAIL em perda silenciosa |
| AC-04-003 | REQ-PER-002 | Contratos | Dado recebido | Preservar identidade, origem, transformação, qualidade e condição temporal | Dimensões independentes e rastreáveis | FAIL em dimensão exigível ausente |
| AC-04-004 | REQ-QOS-001 | Temporal/comunicação | Regras aprovadas | Avaliar freshness separadamente da disponibilidade de comunicação | Timestamp/idade e evidência de conectividade distintas | BLOCKED sem regras; sem limiar arbitrário |
| AC-04-005 | REQ-INT-002 | Read model | Estados disponíveis | Separar físico, lógico, PPU e governança | Fonte/autoridade individual | FAIL se inferidos entre si |
| AC-04-006 | REQ-PPU-004 | Detector/comparador | Baseline e observação | Distinguir detecção automática de comparação manualmente acionada | Gatilho, antes/depois e causa | BLOCKED sem detector; comparação manual é aceitação parcial |
| AC-04-007 | REQ-AAS-002, REQ-PPU-004 | Classificador | Telemetria e mudança funcional | Não tratar telemetria como Evolution | Casos corretamente separados | FAIL em revisão por telemetria |
| AC-04-008 | REQ-PPU-004 | Classificador | Regras de relevância/classificação previamente aprovadas | Classificar tipo, relevância e ambiguidade | Regra, classe e justificativa | BLOCKED sem regras; N/A só com justificativa prévia |
| AC-04-009 | REQ-AAS-001/002 | Comparador | Ativa/candidata íntegras e isoladas | Comparar escopo funcional sem promover e separar SHA-256 integral de hash funcional | Identidade, versão/revisão, ambos os hashes e escopo | FAIL se igualdade funcional virar igualdade integral/catalogação ativa |
| AC-04-010 | REQ-PPU-004 | Comparador | Característica alterada | Detectar alteração | Diferença reproduzível | Não prova impacto |
| AC-04-011 | REQ-PPU-004 | Comparador | Capacidade alterada | Detectar adição/remoção/mudança ou retornar `INDETERMINATE` funcional | Diferença/identidade ou razão real do resultado | `INDETERMINATE` não é estado experimental nem PASS da detecção |
| AC-04-012 | REQ-PPU-004 | Comparador | Função/serviço alterado | Detectar diferença | Relatório de declarações | Não prova execução |
| AC-04-013 | REQ-PPU-004 | Comparador | Interface/contrato alterado | Detectar diferença/ambiguidade | Contrato antes/depois | BLOCKED se não extraído |
| AC-04-014 | REQ-PPU-004 | CPS | Mudança classificada | Avaliar impacto local, inclusive ausência justificada de impacto/reconfiguração | Elementos, limites e conclusão fundamentada | BLOCKED sem avaliador |
| AC-04-015 | REQ-ARC-001, REQ-PPU-004 | ACSM | Dependências conhecidas | Avaliar impacto sistêmico, inclusive ausência justificada | Participantes, efeitos, incertezas e conclusão | BLOCKED: mecanismo incompleto |
| AC-04-016 | REQ-GOV-001 | Governança Evolution | Mudança e autoridade | Aplicar política específica de Evolution; não reutilizar ajuste operacional | Política, autoridade, ator e decisão | BLOCKED sem política/autoridade específicas |
| AC-04-017 | REQ-AAS-001, REQ-GOV-002 | Catálogo | Candidata não aprovada | Impedir promoção/uso operacional | Catálogo inalterado e rejeição | FAIL em promoção implícita |
| AC-04-018 | REQ-AAS-001/002 | Resolver | Referências versionadas | Verificar identidade, metamodelo, versão/revisão autorizada, SHA-256 integral e hash funcional | Campos e escopos separados | FAIL em conflito ou revisão não autorizada aceita |
| AC-04-019 | REQ-PER-001 | Archive/store | Comparação registrada | Preservar snapshots/histórico | Recuperação por identidade/hash | BLOCKED sem store configurado |
| AC-04-020 | REQ-MON-002 | Eventos | Mudança decidida | Comunicar com correlação | Evento publicado/recebido | Notificação não prova reconfiguração |
| AC-04-021 | REQ-MON-002, REQ-QOS-001 | ACSM | Evento recebido | Atualizar projeção conforme referência autorizada efetivamente adotada | Estado antes/depois, identidade, hash e revisão coerentes | FAIL em referência divergente |
| AC-04-022 | REQ-PPU-004 | CPS | Reconfiguração local necessária e autorizada | Demonstrar mudança efetiva de configuração/dependência local | Antes/depois e feedback | BLOCKED se só houver dado/notificação |
| AC-04-023 | REQ-PPU-004, REQ-ARC-001 | ACSM/CPS | Reconfiguração sistêmica necessária | Demonstrar mudança efetiva de coordenação/dependência | Efeitos por participante | BLOCKED se só houver projeção |
| AC-04-024 | REQ-PPU-004, REQ-PER-002 | Feedback | Atualização/reconfiguração tentada | Separar atualização confirmada, execução e avaliação de efetividade | Evidência/tempo de cada etapa aplicável | FAIL se comando/notificação for tratado como efetividade |
| AC-04-025 | REQ-QOS-001, REQ-PER-001 | Reconciliação | Casos adversos isolados | Separar detecção, registro, tratamento e recuperação demonstrada | Estado final coerente e trilha por etapa | Registro da falha não prova recuperação |
| AC-04-026 | REQ-QOS-002/003 | Métricas | Definições, denominadores, eventos, falhas e timestamps aprovados antes da execução | Registrar etapas temporais, perdas e incompletudes | Dataset completo com relógios qualificados | FAIL em denominador/evento ausente |
| AC-04-027 | REQ-GOV-002, REQ-INT-002 | Segurança | Cenário previamente autorizado | Proibir escrita física/CLP/AAS operacional; distinguir mutação lógica isolada autorizada | Escopo, isolamento e ausência de atuação física | FAIL em mutação não autorizada; lógica isolada não é física |
| AC-04-028 | REQ-MON-001/002 | Health/OEE/Status | Contratos disponíveis | Qualificar origem, transformação, qualidade e condição temporal separadamente | Qualificação por campo, preservando histórico físico | FAIL se default virar medição ou histórico físico virar sintético |
| AC-04-029 | REQ-QOS-001 | Read model | Mensagem obsoleta/fora de ordem | Rejeitar ou reconciliar explicitamente | Resultado e estado preservado | FAIL em regressão silenciosa |
| AC-04-030 | REQ-PPU-004 | Fluxo Evolution | Estágios aplicáveis definidos previamente | Evidenciar todos os estágios obrigatórios do cenário, incluindo ativação governada quando revisão oficial for necessária | Evidência por estágio; N/A somente com justificativa prévia | BLOCKED se estágio obrigatório estiver ausente |

## Decisão

Mecanismos de monitoramento, resolução e comparação podem obter aceitação parcial. Validação integral exige impacto, governança, reconfiguração e feedback demonstrados. `BLOCKED` não recebe PASS nem confirma hipóteses.

`NOT_APPLICABLE` exige justificativa aprovada de não aplicabilidade ao cenário; ausência de implementação não é justificativa.
