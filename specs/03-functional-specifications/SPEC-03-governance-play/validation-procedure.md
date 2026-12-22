# SPEC-03 — Procedimento de validação

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Execução:** todos os experimentos estão `NOT_EXECUTED`.

**Decisões registradas:** DEC-SPEC03-001 a DEC-SPEC03-004. Permanecem bloqueadas execuções governadas operacionais com inconsistência do executor ou bindings não autorizados; avaliação isolada exige isolamento comprovado. Aprovação documental não constitui validação, atuação física ou confirmação de H1/H6. **Próxima:** SPEC-04 — Monitoramento e Evolution, não iniciada.

Estados: `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`. Nenhuma operação deste roteiro está autorizada por sua elaboração.

## Etapa A — Preparação

### EXP-03-001 — Ambiente, documentos e segurança

- **Critérios:** AC-03-001, AC-03-016, AC-03-026.
- Registrar versão do protótipo; SPEC-01/02 aprovadas v1.0; ambiente, CPS, ciclos, perfis, políticas, READ_ONLY e condições iniciais.
- Classificar interfaces de consulta e mutáveis. Não usar dados operacionais como descartáveis.
- **Estado:** NOT_EXECUTED.

## Etapa B — Perfil e políticas

### EXP-03-002 — Perfil/template CPS-LAI-01

- **Critérios:** AC-03-001, AC-03-002, AC-03-013, AC-03-023.
- Verificar identidade, ciclo, perfil, `DISTRIBUTION_CONVEYOR`, ação, política e limites sem editar; registrar a associação legada ao destino `cps7` e bloquear uso operacional do executor.
- **Estado:** NOT_EXECUTED.

### EXP-03-003 — Perfil/template CPS-LAI-02

- **Critérios:** AC-03-001, AC-03-002, AC-03-014, AC-03-023.
- Procedimento equivalente para `JOINING`/`ADJUST_JOINING_FORCE`, confirmando ausência de endpoint/binding LAI identificado e nenhuma chamada ao executor.
- **Estado:** NOT_EXECUTED.

### EXP-03-004 — Perfil/template CPS-LAI-03

- **Critérios:** AC-03-001, AC-03-002, AC-03-015, AC-03-023.
- Procedimento equivalente para `SORTING`/`ADJUST_SORTING_THRESHOLD`, confirmando ausência de endpoint/binding LAI identificado e nenhuma chamada ao executor.
- **Estado:** NOT_EXECUTED.

## Etapa C — Gate de Play

### EXP-03-005 — Pendente, aprovado e condições adicionais

- **Critérios:** AC-03-003, AC-03-004, AC-03-007.
- Priorizar leituras/fixtures. O `POST play-gate` não mostrou gravação/histórico no caminho consultado, mas essa ausência deve ser verificada na versão avaliada; distinguir resposta do avaliador do bloqueio efetivo da transição. Somente com autorização mutável, verificar aprovação válida e cada gate adicional.
- **Estado:** NOT_EXECUTED.

### EXP-03-006 — Rejeição e revogação

- **Critérios:** AC-03-005, AC-03-006.
- Em ambiente isolado autorizado, verificar rejeição. Separar revogação antes e durante Play conforme proposta normativa; marcar `BLOCKED` enquanto o mecanismo estiver ausente e registrar como pendente a participação lógica em andamento.
- **Estado:** NOT_EXECUTED.

### EXP-03-007 — Ciclo e identidade divergentes

- **Critérios:** AC-03-008, AC-03-025.
- Usar fixture/ambiente isolado para ciclo inativo, identidade incompleta e divergências; não alterar dados operacionais.
- **Estado:** NOT_EXECUTED.

## Etapa D — Governança seletiva

### EXP-03-008 — ALLOW lógico

- **Critérios:** AC-03-009, AC-03-012, AC-03-016.
- Com executor comprovadamente isolado, testar zero, abaixo/no limite e variações negativas. Validar CPS–ação–destino; registrar decisão e execução separadas, sem chamada física.
- **Estado:** NOT_EXECUTED.

### EXP-03-009 — HUMAN_APPROVAL

- **Critérios:** AC-03-010, AC-03-012, AC-03-024.
- Testar fronteiras da faixa humana e separar avaliação, criação da pendência e decisão posterior. Confirmar `NOT_EXECUTED`; decisão mutável somente com autorização e executor isolado.
- **Estado:** NOT_EXECUTED.

### EXP-03-010 — DENY

- **Critérios:** AC-03-011, AC-03-012, AC-03-016.
- Avaliar acima do limite, ação desconhecida, valor inválido e perfil não aprovado em fixture; comprovar causa e ausência de execução.
- **Estado:** NOT_EXECUTED.

## Etapa E — Play

### EXP-03-011 — Entrada lógica individual em Play

- **Critérios:** AC-03-017, AC-03-018.
- Para cada CPS e somente após autorização experimental: registrar cadastro, ciclo, perfil, gate, solicitação, resposta e estados lógico/físico independentes.
- **Estado:** NOT_EXECUTED.

### EXP-03-012 — Participação operacional sustentada

- **Critérios:** AC-03-019, AC-03-026.
- Antes da execução, aprovar janela experimental e condição de atualidade coerente com contratos/frequência, sem limiar arbitrário. Observar dados atuais e distinguir Play lógico, operação física e dados sintéticos/reais.
- **Estado:** NOT_EXECUTED.

### EXP-03-013 — Stop, Maintenance e Return

- **Critérios:** AC-03-027, AC-03-018.
- Verificar documentalmente e, futuramente, em ambiente autorizado que são operações/estados em Play; não executar agora.
- **Estado:** NOT_EXECUTED.

## Etapa F — Autonomia e coordenação

### EXP-03-014 — Evento e decisão local

- **Critérios:** AC-03-020, AC-03-023.
- Fixture isolada: evento local, política, decisão permitida/bloqueada, registro, feedback e evidência de qual autoridade local produziu a decisão. Não substituir mecanismo ausente por humano e chamar de autonomia.
- **Estado:** NOT_EXECUTED.

### EXP-03-015 — Evento local com decisão humana

- **Critérios:** AC-03-010, AC-03-024.
- Verificar ordem evento→pendência→decisão; execução permanece simulada/bloqueada sem binding autorizado.
- **Estado:** NOT_EXECUTED.

### EXP-03-016 — Impacto sistêmico e coordenação multi-CPS

- **Critérios:** AC-03-021, AC-03-022.
- Prever evento comunicado à ACSM e coordenação de dois ou mais CPS, preservando autoridade local. Exigir decisão/efeito coordenado e distinguir de agregação de telemetria. Marcar `BLOCKED` se o fluxo não existir.
- **Estado:** NOT_EXECUTED.

## Etapa G — Falhas e exceções

### EXP-03-017 — Falhas de autorização e repetição

- **Critérios:** AC-03-003, AC-03-005, AC-03-008, AC-03-025.
- Em ambiente isolado, verificar perfil/ciclo divergente, solicitação repetida e estado negado; não provocar em persistência operacional.
- **Estado:** NOT_EXECUTED.

### EXP-03-018 — Comunicação e estado físico indisponíveis

- **Critérios:** AC-03-018, AC-03-019, AC-03-025.
- Usar simulação controlada ou evidência histórica qualificada; não desligar serviços sem autorização. Ausência de dado não é estado normal.
- **Estado:** NOT_EXECUTED.

### EXP-03-019 — Falha de persistência e reconciliação

- **Critérios:** AC-03-023, AC-03-028.
- Separar detecção, registro e recuperação; sem injeção segura, marcar `BLOCKED`. Registro da falha não comprova recuperação.
- **Estado:** NOT_EXECUTED.

## Etapa H — Consolidação

### EXP-03-020 — Consolidação e métricas candidatas

- **Critérios:** AC-03-026 e todos os aplicáveis.
- Consolidar CPS, ambiente/versões, ciclo, perfil/política, estados, evento/ação, decisão/ator, autorização, execução efetiva, logs, limitações e decisão do pesquisador.
- Quantificar, sem limiares, decisões locais/sistêmicas/humanas, aprovações, bloqueios, intervenções obrigatórias/evitáveis, tempos e eventos comunicados. H6 requer referência com condições/políticas equivalentes e mesma definição de intervenção; H1/H6 não são confirmadas.
- **Estado:** NOT_EXECUTED.

## Regras finais

- Operações mutáveis exigem autorização experimental específica e ambiente isolado/recuperável.
- Não executar Plug, Approve, Play, Stop, Maintenance, Return, Unplug, rejeição ou revogação nesta elaboração.
- Não escrever em CLP, ativar cognição, alterar perfis/gates/persistências ou fabricar evidência.
