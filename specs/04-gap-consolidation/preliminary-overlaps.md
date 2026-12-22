# SDD-04.1 — Sobreposições preliminares do inventário

**Status:** DRAFT — Pending Researcher Approval  
**Versão:** 0.1  
**Etapa:** SDD-04.1 — Inventário consolidado  
**Data:** 2026-12-15

## 1. Finalidade e base

Este documento acompanha `gap-inventory.md` e identifica relações candidatas entre GAP-01 a GAP-42. Baseia-se nas decisões, limites e rastreabilidade documental das oito SPEC aprovadas (v1.0). Não reaudita código, não altera requisitos/AC/EXP, não define backlog nem funde lacunas.

**Fontes utilizadas:** `specs/README.md`; `00-constitution/constitution.md`; `01-architecture/prototype-baseline.md`; os três documentos aprovados de `02-requirements/`; fontes científicas da tese; `spec.md`, `acceptance-criteria.md` e `validation-procedure.md` de cada SPEC-01 a SPEC-08. Metadados verificados: oito SPEC `APPROVED — Researcher Approved`, v1.0, RESEARCHER, 2026-12-15; 34 requisitos, 225 critérios e 157 experimentos, preservados. A análise é documental; estado de runtime e execução não foram observados.

Tipos de relação: **sobreposição real** = parte do mesmo comportamento/resultado mensurável; **dependência** = uma condição é pré-requisito ou fonte para outra; **complementaridade** = tratam dimensões distintas do mesmo fluxo; **independência** = coexistem, sem dependência demonstrada; **não comprovada** = precisa ser decidida/verificada na SDD-04.2.

## 2. Relações candidatas

| Grupo preliminar | Relação analisada | Classificação e fundamento documental | Questão para SDD-04.2 |
|---|---|---|---|
| GAP-01/02/37/38 | Bindings físicos → qualificação das observações → qualidade/freshness → medição temporal. | **Dependência + complementaridade.** Sem binding e semântica confirmados (SPEC-01 §5), cobertura de dados/indicadores é limitada; métricas de freshness/latência exigem fonte, frequência e timestamps qualificados (SPEC-04/08). Não são uma lacuna única. | Definir por CPS/cenário quais bindings e campos são condição de medição, quais métricas podem ser avaliadas sem dado físico e como representar campo indisponível. |
| GAP-03/04/25/26 | Comparador → admissão → compatibilidade de substituto → Plug e novo ciclo na reintegração. | **Dependência com sobreposição parcial.** NEED-LAI e resultados COMPATIBLE/INCOMPATIBLE/INDETERMINATE pertencem à avaliação (SPEC-02); admissão exige governança; substituição/reintegração adicionam identidade, ciclo e estado Play (SPEC-06). | Determinar se haverá um comparador comum/read-only e como seus resultados serão consumidos sem gate implícito. Não misturar compatibilidade, admissão, Play e histórico. |
| GAP-05/06/07/21/22 | Correspondência executor/ação, revogação, autorização de execução e política/autoridade de Unplug/fechamento. | **Dependência + complementaridade; sobreposição real na autorização.** Todos dependem de autoridade e correlação, mas GAP-05 é roteamento seguro; GAP-06 revogação; GAP-07 execução; GAP-21 política de retirada; GAP-22 confirmação/encerramento. | Definir autoridade comum de ações/transições? Qual evidência comprova a identidade de destino e qual ator pode encerrar ciclo? Manter executor bloqueado até resolver identidade/binding e segurança. |
| GAP-08/09/10/13/19/34 | Eventos, comunicação, coordenação multi-CPS, impactos, autorreconfiguração, integração cognitiva e impactos DS. | **Complementaridade com dependências.** Comunicação é transporte/recepção; coordenação requer decisão/efeito multi-CPS; avaliação de impacto precede reconfiguração; cognição pode apoiar sem substituir governança; impacto federado trata contrato/acesso, não só MS Federation. | Definir níveis de evidência por fluxo e evitar que notificação, analytics ou leitura de projeção seja contada como coordenação/reconfiguração. Preservar separação MS/DS Federation. |
| GAP-11/12/14 | Política de Evolution, promoção/adopção AAS, detecção/classificação de mudança. | **Dependência.** Classificação/relevância orienta avaliação; política autoriza tratamento; promoção de AAS é apenas uma possível ação quando revisão oficial necessária. Comparação manual não equivale a detecção automática. | Estabelecer sequência/autoridade e critérios de quando revisão AAS é necessária; não pressupor toda mudança exige revisão ou mudança sistêmica. |
| GAP-15/16/17/18/19/20/24/33 | HCM local/sistêmica, recuperação/reutilização, compartilhamento interno/federado, cognição/governança, feedback e preservação após Unplug. | **Sobreposição real entre GAP-15/16/17/18/20 em episódios e conhecimento, mas dependências distintas.** GAP-17 é compartilhamento CPS↔ACSM interno; GAP-33 acrescenta DS Federation. GAP-24 é preservação pós-retirada; GAP-19 conecta cognição a governança/Evolution; feedback não é reutilização. | Separar autoridade, persistência, recuperação, contribuição, transferência e feedback como etapas/evidências. Verificar possibilidade de reutilizar evidências, sem centralização ou duplicação de mecanismo. |
| GAP-22/23/35/36 | Autoridade de encerramento, fechamento consistente, autoridade entre stores e reconciliação. | **Dependência + sobreposição parcial.** GAP-22 define fonte/autoridade de confirmação; GAP-23 aplica coerência ao ciclo e projeções; GAP-35 define papel/autoridade de stores por domínio; GAP-36 mede tratamento/recuperação. Fechamento e persistência correlacionam, mas não são sinônimos. | Distinguir autoridade lógica, fonte primária, projeção, confirmação da transição e estado final recuperado. Não impor transação/atomicidade distribuída. |
| GAP-27/28/29/30 | Conectividade, identidade/recurso/endpoint, contrato de publicação e fluxo de negociação/autorização/acesso. | **Dependência e complementaridade.** Conectividade é condição infraestrutural; identidade e contrato definem objeto; publicação registra/descobre; autorização e Sidecar permitem acesso. Rede/proxy/fonte indisponível não é decisão de autorização. | Confirmar contrato remoto antes de idempotência/reconciliação; mapear qual evidência pertence ao plano de controle e qual ao plano de acesso, sem acesso remoto nesta etapa. |
| GAP-31/32/33 | Consumo ACSM integrado ao Play, MES consumidor efetivo e HCM federada usada cognitivamente. | **Complementaridade, com dependência de GAP-30.** ACSM, MES e HCM são consumidores/finalidades distintos. Papel declarado ou consulta manual não demonstra uso sob identidade/responsabilidade do componente. | Definir cenários e identidade consumidora por participante; decidir se HCM federada é necessária ao teste de autogerenciamento ou cenário independente. |
| GAP-39/40/41 | Referência comparativa, desenho estatístico/unidade/denominadores, gestão de evidências. | **Dependência e complementaridade.** Comparação requer unidade e denominador; análise requer evidência qualificada; evidência sem desenho não confirma hipótese. | SDD-04.2 deve mapear quais hipóteses têm referência viável e que plano precisa preceder piloto versus coleta confirmatória. Evitar pseudorreplicação e uso de artefato como repetição. |
| GAP-42 com GAP-01/02/27/38 | Perfil de deployment e configuração efetiva condicionam observação física, runtime e conectividade. | **Dependência operacional**, não redundância. Perfil/porta é precondição; binding, qualidade e acesso continuam lacunas autônomas. | Decidir como registrar perfil autorizado e confirmação presencial sem transformar docs históricos em configuração oficial. |

## 3. Dependências críticas candidatas

Sem ordenar trabalho ou priorizar backlog, as seguintes cadeias são logicamente condicionantes segundo as SPEC:

1. **Medição física:** GAP-42 (perfil confirmado) → GAP-01 (binding validado) → GAP-02/37 (dados qualificados) → GAP-38 (relógios) → métricas/avaliação aplicáveis.
2. **Plug e composição:** GAP-03 (compatibilidade informativa) → decisão sobre GAP-04 → governança própria; para substituição/reintegração, GAP-25/26 acrescentam novo CPS/ciclo sem herdar autorização.
3. **Ação governada:** GAP-05 (executor e destino inequívocos) + GAP-06 (revogação/política) → GAP-07 (execução/resultado); não há validação operacional segura enquanto persistir o bloqueio definido na SPEC-03.
4. **Evolution:** GAP-14 (mudança/relevância) + GAP-10 (impacto) + GAP-11 (autoridade) → GAP-12 (AAS somente quando necessária) e/ou GAP-13 (reconfiguração efetiva), com efeitos cognitivos opcionais GAP-19.
5. **Unplug:** GAP-21 (política/autoridade) → GAP-22 (confirmação) → GAP-23 (coerência/reconciliação) e GAP-24 (preservação); cenários de substituição/reintegração requerem GAP-03/04/25/26.
6. **Acesso federado:** GAP-27 (infra) + GAP-28/29 (identidade/contrato) → GAP-30 (negociação/autorização/acesso) → GAP-31/32/33 (uso por ACSM, MES, HCM), sujeito a permissões/condições.
7. **Avaliação científica:** GAP-39 (comparabilidade) + GAP-40 (unidades, repetições, métricas) + GAP-41 (evidências) são condicionantes para alegações comparativas; não substituem execução de SPEC funcionais.

Estas cadeias são dependências candidatas, não cronograma nem determinação de ordem de implementação. Uma SPEC pode permitir verificação documental/técnica parcial sem cumprir toda a cadeia.

## 4. Questões para decisão na SDD-04.2

- Quais lacunas descrevem a mesma saída observável e quais devem permanecer como decisões/etapas separadas?
- Quais são pré-condições de segurança ou ambiente, e quais são funcionalidades candidatas a implementação futura?
- Como representar prioridade, criticidade e risco sem confundir bloqueio experimental com defeito do protótipo?
- Qual será a unidade do backlog posterior: lacuna, requisito, capability, decisão arquitetural ou pacote de verificação?
- Quais atividades podem compartilhar evidência sob critérios de equivalência e quais exigem execuções independentes?
- Quais lacunas são externas/configuracionais (perfil LAI, Sidecar/Data Space) e dependem de disponibilidade/ação do pesquisador?
- Como manter rastreabilidade bidirecional entre GAP, REQ, PROP/PG/H, SPEC, AC, EXP e evidência sem criar relações forçadas?

## 5. Limites

Não houve inspeção operacional nova, consulta a runtime, serviço, banco, broker, CLP, Sidecar ou Data Space. As relações apoiam-se nas especificações aprovadas e na Baseline documental; continuam sujeitas a revisão do pesquisador. Nenhuma lacuna foi convertida em tarefa de implementação, não se alterou estado de AC/EXP e SDD-04.2 não foi iniciada.
