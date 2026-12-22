# SPEC-02 — Procedimento de validação

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Execução inicial:** todos os experimentos `NOT_EXECUTED`.

**Decisões registradas:** DEC-SPEC02-001 (NEED-LAI-001/002/003), DEC-SPEC02-002 (níveis documental, técnico, funcional e operacional), DEC-SPEC02-003 (política conceitual de admissão) e DEC-SPEC02-004 (estratégia futura em duas etapas). Nenhuma decisão autoriza implementação ou execução.

Não executar Approve, Play, Unplug, comandos físicos ou operações federadas. Adapters OPC UA permanecem `READ_ONLY`. Verificações documentais/semânticas não exigem conectividade física.

**Classe de execução:** EXP-02-001 a EXP-02-011 e EXP-02-016 podem ser documentais ou isolados, sem conectividade física, respeitadas suas pré-condições. EXP-02-012 a EXP-02-015 dependem de ambiente isolado/operacional autorizado; evidência de bindings ou operacionalidade física depende da SPEC-01 e do ambiente LAI.

## 1. Registro obrigatório

Para cada experimento registrar ID, critérios, ambiente, CPS/AAS, versões, entradas/saídas, estado anterior/posterior, logs/capturas, limitações, desvios e decisão do pesquisador. Estados permitidos: `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`.

## 2. Etapa A — Preparação

### EXP-02-001 — Ambiente e estado inicial

- **Critérios:** AC-02-001, AC-02-002, AC-02-025.
- Registrar versão do protótipo, ambiente isolado ou operacional autorizado, catálogo/AAS oficiais, dependências e estado inicial de CPS, ciclos, composição e governança.
- Confirmar restrições de segurança e `READ_ONLY` sem iniciar serviços.
- **Estado:** NOT_EXECUTED.

## 3. Etapa B — Identificação e AAS

### EXP-02-002 — CPS-LAI-01

- **Critérios:** AC-02-001 a AC-02-005.
- Resolver identidade e AAS ativa v1/r4; verificar sintaxe, estrutura do perfil experimental, contrato, referência, Asset ID, versão, revisão e integridade; registrar distinção de histórica/candidata/carregada.
- **Estado:** NOT_EXECUTED.

### EXP-02-003 — CPS-LAI-02

- **Critérios:** AC-02-001 a AC-02-005.
- Aplicar procedimento equivalente à AAS ativa v1/r3, incluindo sintaxe e estrutura do perfil.
- **Estado:** NOT_EXECUTED.

### EXP-02-004 — CPS-LAI-03

- **Critérios:** AC-02-001 a AC-02-005.
- Aplicar procedimento equivalente à AAS ativa v1/r3, incluindo sintaxe e estrutura do perfil.
- **Estado:** NOT_EXECUTED.

### EXP-02-005 — Identidade e estrutura negativas

- **Critérios:** AC-02-003 a AC-02-006.
- Em ambiente isolado e sem alterar AAS oficiais, apresentar fixtures com identidade divergente/duplicada, versão/hash conflitante e estrutura inválida.
- Verificar rejeição explícita e ausência de alteração operacional.
- **Estado:** NOT_EXECUTED.

## 4. Etapa C — Interoperabilidade semântica

### EXP-02-006 — ECLASS dos três CPS

- **Critérios:** AC-02-007 a AC-02-009.
- Avaliar e registrar separadamente, para cada CPS, release, escopo, Class Code, Class IRDI, aprovação, categoria e estado semântico.
- **Estado:** NOT_EXECUTED.

### EXP-02-007 — Independência em relação ao cpsId

- **Critérios:** AC-02-010.
- Em harness isolado, usar identidade de teste diferente e Class IRDI equivalente; observar exclusivamente se a categoria reconhecida independe do `cpsId`.
- Não persistir a identidade, não registrar CPS e não atualizar MS Federation.
- A conclusão não pode inferir suporte à admissão de CPS desconhecido.
- **Estado:** NOT_EXECUTED.

### EXP-02-008 — Classificações negativas

- **Critérios:** AC-02-011.
- Usar fixtures isoladas com classificação ausente, IRDI inválido/desconhecido, aprovação incompleta e conflito funcional.
- Confirmar estados e causas, sem alterar registros oficiais.
- **Estado:** NOT_EXECUTED.

## 5. Etapa D — Descoberta

### EXP-02-009 — Capacidades, funções, serviços e interfaces

- **Critérios:** AC-02-012, AC-02-013.
- Executar, quando disponível, extração individual das três AAS; confrontar cada saída com elemento e submodelo de origem.
- Registrar bindings pendentes e distinguir declaração, interpretação e validação operacional.
- **Estado:** NOT_EXECUTED.

## 6. Etapa E — Compatibilidade

### EXP-02-010 — Modelo mínimo de necessidades

- **Critérios:** AC-02-014.
- Submeter ao pesquisador NEED-LAI-001, NEED-LAI-002 e NEED-LAI-003, suas dimensões, condições obrigatórias/opcionais, fontes e níveis mínimos de evidência, sem vínculo obrigatório aos `cpsId` e sem planejamento/scheduling.
- **Estado:** NOT_EXECUTED.

### EXP-02-011 — Resultados de compatibilidade

- **Critérios:** AC-02-015 a AC-02-018.
- Com modelo previamente aprovado, preparar casos: capacidade presente, capacidade ausente, informação insuficiente, interface incompatível e binding pendente; avaliar e registrar separadamente os níveis documental, técnico, funcional e operacional.
- Registrar dados e regras da comparação. Se o mecanismo executável continuar ausente, verificar as pré-condições e marcar `BLOCKED`; não simular PASS.
- **Estado:** NOT_EXECUTED.

## 7. Etapa F — Plug e governança

### EXP-02-012 — Plug individual controlado

- **Critérios:** AC-02-019 a AC-02-021, AC-02-025.
- Mediante autorização específica, confirmar previamente cadastro do CPS, AAS ativa, ciclo anterior/ativo e estado da governança. Executar separadamente: registrar estado anterior, solicitar Plug, correlacionar evento/ciclo/perfil e comparar MS Federation antes/depois.
- Não executar Approve, Play ou comando físico. Se o ambiente não autorizar mutação, marcar `BLOCKED`.
- **Estado:** NOT_EXECUTED.

### EXP-02-013 — Aprovação pendente e gate não mutável

- **Critérios:** AC-02-021, AC-02-022.
- Consultar perfil e mecanismo de gate sem mutação; confirmar `PENDING_APPROVAL` e ausência de autorização automática.
- Teste ativo de autorização pertence à SPEC-03 ou a ambiente isolado previamente autorizado.
- **Estado:** NOT_EXECUTED.

## 8. Etapa G — Falhas e repetição

### EXP-02-014 — Plug repetido e conflito de ciclo

- **Critérios:** AC-02-006, AC-02-023.
- Em ambiente isolado, repetir a mesma correlação e apresentar correlação conflitante; comparar resposta e registros.
- Não remover ciclos nem alterar persistência operacional para preparar o caso.
- **Estado:** NOT_EXECUTED.

### EXP-02-015 — Falha de registro e recuperação

- **Critérios:** AC-02-024, AC-02-025.
- Usar somente falha segura em ambiente isolado ou evidência histórica qualificada; registrar separadamente observação/detecção da falha, persistência do registro e recuperação/reconciliação, com estados antes/depois.
- Registro correto da falha não comprova recuperação.
- Sem mecanismo seguro, marcar `BLOCKED`.
- **Estado:** NOT_EXECUTED.

## 9. Etapa H — Consolidação

### EXP-02-016 — Consolidação científica e técnica

- **Critérios:** AC-02-025 e todos os aplicáveis.
- Consolidar resultados por CPS e por nível: documental, sintático/estrutural, semântico, descoberta, compatibilidade e Plug/governança.
- Distinguir evidência de funcionamento, atendimento ao requisito, melhoria comparativa e avaliação de hipótese; nenhuma hipótese é confirmada por esta SPEC isoladamente.
- **Estado:** NOT_EXECUTED.

## 10. Condições de execução

- Evidência histórica somente pode ser reutilizada se sua proveniência, versão, configuração e aplicabilidade atual forem qualificadas.
- Cenários negativos ou mutáveis devem usar ambiente isolado/controlado.
- Não modificar AAS, catálogo, código, mappings, flows, APIs, governança ou bancos para obter PASS.
- A SPEC-01 está formalmente registrada como versão 1.0, `APPROVED — Researcher Approved`, aprovada em 2026-12-15 por `RESEARCHER`. Bindings e operacionalidade continuam dependentes de execução autorizada no LAI; aprovação documental não equivale a validação experimental.
