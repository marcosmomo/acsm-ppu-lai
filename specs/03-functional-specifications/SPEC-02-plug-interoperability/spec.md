# SPEC-02 — Plug e interoperabilidade

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Etapa:** SDD-03.2  
**SPEC anterior:** SPEC-01, versão 1.0, `APPROVED — Researcher Approved`, aprovação em 2026-12-15 por `RESEARCHER`.

## Decisões aprovadas

- **DEC-SPEC02-001:** NEED-LAI-001, NEED-LAI-002 e NEED-LAI-003 são necessidades funcionais do cenário LAI, independentes dos `cpsId`; capacidades, serviços, interfaces, restrições e evidências obrigatórias detalhadas permanecem condição prévia dos experimentos.
- **DEC-SPEC02-002:** aprovados os níveis documental, técnico, funcional e operacional de compatibilidade.
- **DEC-SPEC02-003:** aprovada conceitualmente a política: `COMPATIBLE` segue à governança; `INDETERMINATE` requer informação complementar ou avaliação humana; `INCOMPATIBLE` não conclui admissão para a necessidade e registra a causa. Nenhum gate é alterado.
- **DEC-SPEC02-004:** aprovada a estratégia futura em duas etapas: comparador informativo somente leitura; posterior integração à admissão governada, condicionada a verificação, validação e autorização específicas. Nenhuma implementação é autorizada por esta aprovação.

A aprovação documental não comprova implementação, atendimento integral ao REQ-PPU-001, validação experimental ou confirmação de hipóteses.

## 1. Objetivo e delimitação

Especificar a fase Plug desde a apresentação ou solicitação de integração lógica de um CPS até o resultado registrado do Plug e o estado de governança correspondente. Inclui identificação, AAS, interoperabilidade sintática, estrutural e semântica, descoberta de capacidades e serviços, avaliação de compatibilidade e integração governada à **MS Federation**.

Não inclui Play, atuação física, Evolution ou Unplug. **MS Federation** é a composição lógica dos CPS no sistema de manufatura; **DS Federation** é a federação de compartilhamento do Data Space. Registro no Data Space não é pré-condição do Plug local, salvo requisito explícito de um cenário futuro.

## 2. Rastreabilidade

| Requisito aprovado | Cobertura nesta SPEC | Dependência/limite |
|---|---|---|
| REQ-ARC-001, REQ-ARC-002 | Direta | Separação CPS/ACSM e integração modular; escala industrial não é inferida. |
| REQ-AAS-001 | Direta | Identidade, estrutura, versão, revisão, catálogo e integridade da AAS oficial. |
| REQ-SEM-001, REQ-SEM-002, REQ-SEM-003 | Direta | Sintaxe, estrutura, ECLASS e distinção entre descrição e operacionalização. |
| REQ-PPU-001 | Parcial | Identificação, semântica e descoberta são especificadas; critérios funcionais de compatibilidade dependem de decisão e mecanismo futuros. |
| REQ-PPU-002 | Direta | Ciclo, governança, composição e recuperação rastreável, sem impor atomicidade distribuída. |
| REQ-SRV-001, REQ-SRV-002 | Parcial | Declarações e descoberta; disponibilidade/execução física dependem da SPEC-01 e de validação posterior. |
| REQ-GOV-001, REQ-GOV-002 | Direta no Plug | Autonomia governada, `PENDING_APPROVAL` e separação dos gates lógico e físico; autorização ativa será tratada em SPEC posterior. |
| REQ-PER-001, REQ-PER-002 | Direta | Ciclos, eventos, falhas, proveniência e qualificação de evidências. |

Os 34 requisitos aprovados permanecem inalterados.

## 3. Identificação e catálogo oficial

A identidade formal deve correlacionar `cpsId`, Asset ID, AAS ID, versão, revisão, referência de catálogo e hash de conteúdo. A identidade runtime não substitui a identidade formal. O catálogo distingue referências `ACTIVE`, `HISTORICAL` e `CANDIDATE`; somente referências autorizadas ativas ou históricas integram a allowlist do resolvedor, e candidatas não são operacionais.

| CPS | AAS ID | Asset ID | Referência ativa | Versão/revisão |
|---|---|---|---|---|
| CPS-LAI-01 (`cpslai1`) | `urn:ufsc:lai:ppu:cps-lai-01:aas` | `urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor` | `cpslai1-official-eclass-v1-r4` | 1/4 |
| CPS-LAI-02 (`cpslai2`) | `urn:ufsc:lai:ppu:cps-lai-02:aas` | `urn:ufsc:lai:asset:cps-lai-02:joining-station` | `cpslai2-official-eclass-v1-r3` | 1/3 |
| CPS-LAI-03 (`cpslai3`) | `urn:ufsc:lai:ppu:cps-lai-03:aas` | `urn:ufsc:lai:asset:cps-lai-03:sorting` | `cpslai3-official-eclass-v1-r3` | 1/3 |

Devem ser distinguidas quatro representações: **AAS oficial ativa**, autorizada como fonte operacional corrente; **AAS histórica**, autorizada apenas para consulta/recuperação quando aplicável; **AAS candidata**, ainda não autorizada; e **AAS efetivamente carregada**, observada no CPS/ACSM e sujeita a comparação. Autorização de consulta histórica não autoriza seu uso em nova integração operacional.

O resolvedor existente verifica CPS suportado, unicidade da shell no perfil experimental, AAS ID, `globalAssetId`, `cpsId`, versão/revisão esperadas e SHA-256 da referência. São verificações distintas: (a) integridade da referência oficial; (b) correspondência de identidade da representação carregada; e (c) igualdade integral do conteúdo carregado, somente demonstrável quando hashes comparáveis dos conteúdos correspondem. IDs, versão e revisão coincidentes não provam igualdade integral. Os estados de comparação existentes são `VERIFIED_MATCH`, `VERIFIED_DIVERGENCE`, `IDENTITY_DIVERGENCE`, `IDENTITY_MATCH_ONLY` e `NOT_VERIFIABLE`.

## 4. Representação digital AAS

Para o Plug devem ser examinados, quando declarados, submodelos ou elementos de identificação, características, interfaces, capacidades, funções, serviços, estados, governança, integração e bindings. A versão do metamodelo AAS é distinta da versão/revisão da instância.

Cada informação deve ser qualificada como:

- **DECLARED:** presente na AAS;
- **INFERRED:** derivada por regra explicitada;
- **CONFIRMED:** confrontada com fonte autorizada;
- **OPERATIONALLY_VALIDATED:** observada em validação própria.

Ausência de qualificação não permite elevar uma declaração a evidência operacional. Esta SPEC não modifica AAS oficiais.

## 5. Interoperabilidade sintática e estrutural

A entrada deve ser documento/mensagem sintaticamente válido, com tipos, campos obrigatórios, versão de contrato e interface identificáveis. A exigência de exatamente uma shell é restrição do resolvedor e do perfil experimental desta SPEC, não regra universal do metamodelo AAS. Erros de parse, tipo, cardinalidade esperada, campo obrigatório, versão incompatível ou estrutura incompleta devem ser rejeitados ou classificados explicitamente, sem produzir integração parcial silenciosa.

Validar sintaxe, estrutura, contrato de integração e conformidade integral com o padrão são avaliações distintas. Esta SPEC somente reivindica cada nível quando houver evidência correspondente.

Conformidade sintática/estrutural não comprova interpretação semântica. Compatibilidade de interface não comprova binding físico ou execução da função. Conformidade integral com padrões somente poderá ser declarada mediante evidência específica.

## 6. Reconhecimento semântico ECLASS

As AAS oficiais ativas contêm classificação aprovada com release **ECLASS BASIC 16.0** e escopo **EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY**:

| CPS | Class Code | Class IRDI | Categoria reconhecida |
|---|---|---|---|
| CPS-LAI-01 | `36120401` | `0173-1#01-AKL503#020` | `DISTRIBUTION_CONVEYOR` |
| CPS-LAI-02 | `36650290` | `0173-1#01-ACK224#019` | `JOINING` |
| CPS-LAI-03 | `36190990` | `0173-1#01-AKL719#020` | `SORTING` |

O mecanismo existente resolve a AAS oficial, valida integridade e metadados de aprovação, e aplica o mapa direto **Class IRDI → categoria funcional**. A categoria reconhecida deriva do IRDI, enquanto templates de governança podem ser selecionados por `cpsId`/categoria. São operações distintas: resolução oficial, reconhecimento funcional, seleção de template, extração de declarações e avaliação de compatibilidade.

Os estados reais de **reconhecimento semântico** são `MATCHED`, `UNMAPPED`, `NOT_DECLARED`, `NOT_APPROVED`, `INVALID_METADATA` e `SEMANTIC_CONFLICT`. Eles não se confundem com os estados de **comparação da AAS carregada** (`VERIFIED_MATCH`, `VERIFIED_DIVERGENCE`, `IDENTITY_DIVERGENCE`, `IDENTITY_MATCH_ONLY`, `NOT_VERIFIABLE`), com a seleção de template de governança, com descoberta de capacidades ou com avaliação de compatibilidade. Os códigos reais de metadados incluem `OFFICIAL_AAS_NOT_AVAILABLE`, `OFFICIAL_AAS_NOT_ACTIVE`, `OFFICIAL_AAS_INTEGRITY_UNVERIFIED`, `OFFICIAL_AAS_IDENTITY_INVALID`, `OFFICIAL_AAS_IDENTITY_MISMATCH`, `DIGITAL_NAMEPLATE_NOT_AVAILABLE`, `ECLASS_CLASSIFICATION_NOT_DECLARED`, `ECLASS_CLASS_IRDI_INVALID`, `ECLASS_CLASSIFICATION_NOT_APPROVED`, `ECLASS_APPROVAL_EVIDENCE_INCOMPLETE`, `ECLASS_PROVENANCE_INCOMPLETE`, `OFFICIAL_AAS_HASH_MISMATCH` e `OFFICIAL_AAS_RESOLUTION_FAILED`.

Um experimento isolado usará identidade de teste distinta e IRDI equivalente para verificar independência do reconhecimento funcional em relação ao `cpsId`; não registrará participante na federação operacional. Não serão criados IRDIs, ontologias ou enriquecimentos.

## 7. Descoberta de capacidades, funções e serviços

O código possui projeção de capacidades no estado de Plug e extração de declarações funcionais da AAS. A saída deve preservar origem, elemento/submodelo, nome, descrição, status e limitações. A apresentação deve distinguir:

1. capacidade declarada;
2. capacidade semanticamente interpretada;
3. serviço declarado;
4. interface disponível;
5. binding físico confirmado;
6. funcionalidade operacionalmente validada.

Declaração AAS não prova execução física. Os resultados subsidiam integração dinâmica e compatibilidade, mas a cobertura de funções/serviços e sua interpretação uniforme requer verificação experimental.

## 8. Avaliação de compatibilidade

A compatibilidade compara necessidades declaradas do sistema com características disponibilizadas pelo CPS, sem planejamento, scheduling ou controle da produção. O modelo abaixo foi aprovado por DEC-SPEC02-001 e não vincula necessidades aos `cpsId` atuais:

| Necessidade | Descrição | Categoria funcional |
|---|---|---|
| NEED-LAI-001 | Distribuição e transporte | `DISTRIBUTION_CONVEYOR` |
| NEED-LAI-002 | Montagem | `JOINING` |
| NEED-LAI-003 | Classificação e separação | `SORTING` |

Para cada necessidade devem ser registrados: condição, caráter obrigatório/opcional, fonte e nível de evidência requerido, nas dimensões identidade/representação autorizada, categoria funcional, capacidades, serviços, interfaces/contratos e, quando exigidos pelo cenário, condições operacionais/bindings. Capacidades, serviços e valores somente podem ser preenchidos a partir das AAS oficiais ou de fonte aprovada. Governança permanece avaliação distinta e complementar.

A representação mínima proposta é:

`needId`, categoria funcional requerida, capacidades, serviços, interfaces/contratos, restrições técnicas e de segurança, disponibilidade requerida, bindings necessários, dependências e políticas de integração, todos com fonte e obrigatoriedade.

Resultados conceituais:

- `COMPATIBLE`: todas as condições obrigatórias aplicáveis possuem evidência suficiente;
- `INCOMPATIBLE`: ao menos uma condição obrigatória é contrariada por evidência válida;
- `INDETERMINATE`: ao menos uma condição obrigatória não possui evidência suficiente, salvo se outra condição já comprovar incompatibilidade.

A avaliação deve declarar seu escopo e separar níveis **documental**, **técnico**, **funcional** e **operacional**. Compatibilidade documental não valida operação; ausência de evidência nunca equivale a compatibilidade. Não foi identificado mecanismo executável completo.

Evolução aprovada conceitualmente por DEC-SPEC02-004: **Etapa 1**, comparador informativo e somente leitura, sem modificar Plug, governança ou persistências operacionais; **Etapa 2**, eventual integração à admissão governada, somente após verificação, validação e autorização específicas. A política conceitual aprovada por DEC-SPEC02-003 estabelece: `COMPATIBLE` segue ao fluxo normal de governança; `INDETERMINATE` solicita informação complementar ou avaliação humana; `INCOMPATIBLE` não conclui admissão para a necessidade avaliada e registra a causa. Nenhum gate existente é modificado.

## 9. Plug e governança AS-IS

Fluxo identificado:

1. `POST /api/acsm/plug` recebe transição `plug` com `cpsId` e `plugEventId`;
2. o ativo/AAS é localizado no estado registrado; ausência retorna `CPS_NOT_REGISTERED_OR_AAS_MISSING`;
3. conflito com ciclo ativo distinto retorna `ACTIVE_PLUG_CYCLE_CONFLICT`; repetição correlata pode ser idempotente;
4. é criado/associado ciclo e perfil de governança correlacionados;
5. o perfil ativo deve resultar em `PENDING_APPROVAL`;
6. a fase lógica do ativo é atualizada para `plug` e evento/outbox é preparado;
7. resposta correlaciona CPS, evento, ciclo, perfil, estado e falhas.

Consultas de estado são distintas das operações transacionais. Persistências/repositórios de ciclo, perfil, evento/outbox e histórico devem manter correlação e permitir reconciliação após falha. Consistência exige ausência de participação parcial não rastreada, mas não prescreve transação distribuída.

`PENDING_APPROVAL` não autoriza Play. Reconhecimento semântico, capacidade declarada ou compatibilidade proposta não autoriza atuação física. O gate lógico permanece separado da autorização física. A composição tratada aqui é a MS Federation; nenhum gate existente será alterado.

## 10. Falhas e comportamento normativo

| Condição | Comportamento exigido | Situação identificada |
|---|---|---|
| CPS/AAS desconhecido ou não autorizado | Rejeitar, não integrar e registrar causa | Tratamento parcial existente. |
| Identidade duplicada/conflitante | Não selecionar arbitrariamente; preservar conflito | Ciclo ativo e identidade AAS possuem verificações; validação integrada pendente. |
| Versão/hash divergente ou estrutura inválida | Rejeitar resolução oficial e registrar evidência | Mecanismos no resolvedor. |
| IRDI ausente, inválido, desconhecido, não aprovado ou conflitante | Estado semântico explícito; não inferir compatibilidade | Mecanismo informacional existente. |
| Capacidade requerida ausente | `INCOMPATIBLE`, se requisito aprovado e evidência suficiente | Mecanismo não identificado. |
| Informação insuficiente | `INDETERMINATE` | Mecanismo não identificado. |
| Falha no ciclo/perfil/composição | Não deixar participação parcial não rastreada; recuperar/reconciliar | Reservas, correlação e falhas parcialmente identificadas; validação pendente. |
| Plug repetido | Idempotência correlata ou conflito explícito | Existente para cenários identificados. |
| Aprovação pendente | Manter `PENDING_APPROVAL` e bloquear Play | Existente; validação pendente. |

## 11. Lacunas e decisões pendentes

| Item | Classificação |
|---|---|
| Aprovação formal da SPEC-01 | Decisão documental pendente; não impede verificações documentais/semânticas. |
| Cobertura real da extração de capacidades, funções, serviços e interfaces nas três AAS | Verificação pendente. |
| Comparador executável de necessidades × características | Mecanismo não identificado; impeditivo para PASS dos critérios de compatibilidade. |
| Critérios detalhados, campos obrigatórios e evidências das necessidades | Especificação pré-experimental pendente, preservada por DEC-SPEC02-001. |
| Implementação/validação da política conceitual de admissão | Implementação e autorização específicas pendentes; DEC-SPEC02-003 não altera gates. |
| Integração entre resultado de compatibilidade e Plug | Decisão pendente; não deve alterar gate sem aprovação. |
| Bindings e validação operacional das capacidades | Dependência da SPEC-01 e de validações posteriores. |
| Recuperação integral após falha entre repositórios | Validação experimental pendente. |
