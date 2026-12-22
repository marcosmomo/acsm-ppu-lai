# SPEC-04 — Procedimento de validação

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Execução:** todos os experimentos estão `NOT_EXECUTED`.

**Decisões registradas:** DEC-SPEC04-001 a DEC-SPEC04-006. Permanecem os requisitos de isolamento e autorização específica; a aprovação documental não constitui validação, autorização física ou confirmação de hipóteses. **Próxima:** SPEC-05 — Cognição e HCM distribuída, não iniciada.

Estados: `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`.

## A — Preparação

### EXP-04-001 — Ambiente e baseline
- **Critérios:** AC-04-003/005/017/018/027.
- Registrar versões, CPS, ciclos, AAS ativa/histórica/candidata, governança, estado inicial, relógios e READ_ONLY. SPEC-01/02/03 estão aprovadas v1.0.
- **Estado:** NOT_EXECUTED.

## B — Monitoramento

### EXP-04-002 — CPS-LAI-01
- **Critérios:** AC-04-001 a 005, AC-04-028.
- Observar contratos disponíveis, fonte, atualidade e propagação à ACSM; não usar default como medição.
- **Estado:** NOT_EXECUTED.

### EXP-04-003 — CPS-LAI-02
- **Critérios:** AC-04-001 a 005, AC-04-028.
- Procedimento equivalente; registrar campos/bindings ausentes.
- **Estado:** NOT_EXECUTED.

### EXP-04-004 — CPS-LAI-03
- **Critérios:** AC-04-001 a 005, AC-04-028.
- Procedimento equivalente; registrar campos/bindings ausentes.
- **Estado:** NOT_EXECUTED.

### EXP-04-005 — Atualidade e perda de comunicação
- **Critérios:** AC-04-004, AC-04-026, AC-04-029.
- Aprovar previamente condição de atualidade; usar simulação isolada/evidência histórica para atraso, perda e restabelecimento.
- **Estado:** NOT_EXECUTED.

## C — Detecção de mudanças

### EXP-04-006 — Variação operacional rotineira
- **Critérios:** AC-04-006 a 008.
- Fixture de telemetria: atualização rotineira sem Evolution/revisão; registrar se houve observação automática ou comparação acionada.
- **Estado:** NOT_EXECUTED.

### EXP-04-007 — Mudança relevante e ambígua
- **Critérios:** AC-04-006 a 008.
- Com regras previamente aprovadas, avaliar mudança relevante e caso ambíguo; distinguir detecção automática de comparação manual e registrar `INDETERMINATE` como resultado funcional.
- **Estado:** NOT_EXECUTED.

## D — Evolution da AAS

### EXP-04-008 — Ativa versus candidata
- **Critérios:** AC-04-009, AC-04-017 a 019.
- Em fonte isolada, registrar identidade, metamodelo, versão/revisão, SHA-256 integral, hash funcional e escopo; comparar sem promover candidata.
- **Estado:** NOT_EXECUTED.

### EXP-04-009 — Características e capacidades
- **Critérios:** AC-04-010/011.
- Verificar diferenças funcionais e identidades; distinguir igualdade funcional de integral e mudança real de renomeação/relocação ambígua.
- **Estado:** NOT_EXECUTED.

### EXP-04-010 — Funções, serviços e interfaces
- **Critérios:** AC-04-012/013.
- Comparar declarações no escopo suportado, com versão/revisão e hashes; ausência legítima não é falha de extração.
- **Estado:** NOT_EXECUTED.

### EXP-04-011 — Versionamento, integridade e histórico
- **Critérios:** AC-04-018/019.
- Consultar identidade, versão/revisão, hashes integral/funcional, snapshots e comparações em store isolado/read-only.
- **Estado:** NOT_EXECUTED.

## E — Governança e impacto

### EXP-04-012 — Impacto local
- **Critérios:** AC-04-014/016.
- Avaliar impacto local e também ausência justificada de necessidade de reconfiguração; usar autoridade/política específica de Evolution.
- **Estado:** NOT_EXECUTED.

### EXP-04-013 — Impacto sistêmico
- **Critérios:** AC-04-015/016.
- Mapear impacto sistêmico e cenário sem impacto relevante, interfaces, bindings, dependências e participantes. Marcar `BLOCKED` se avaliador não existir.
- **Estado:** NOT_EXECUTED.

### EXP-04-014 — Proteção contra promoção/execução
- **Critérios:** AC-04-017/027.
- Confirmar isolamento, catálogo operacional inalterado, candidata não operacional e executor físico bloqueado, preservando associação legada ao `cps7`.
- **Estado:** NOT_EXECUTED.

## F — Autorreconfiguração

### EXP-04-015 — Reconfiguração lógica local
- **Critérios:** AC-04-020/022/024.
- Fixture isolada futuramente autorizada: exigir mudança efetiva de configuração/dependência local e feedback; dado, gráfico ou notificação isolados não recebem PASS.
- **Estado:** NOT_EXECUTED.

### EXP-04-016 — Reconfiguração sistêmica
- **Critérios:** AC-04-020/021/023/024.
- Prever mudança em um CPS e efeitos efetivos de configuração/dependência na ACSM/participantes; distinguir projeção de reconfiguração real.
- **Estado:** NOT_EXECUTED.

### EXP-04-017 — Fluxo Evolution completo
- **Critérios:** AC-04-030.
- Correlacionar estágios obrigatórios aplicáveis. Quando revisão oficial for necessária, prever futura ativação governada em ambiente isolado; manter `BLOCKED` se mecanismo obrigatório estiver ausente. N/A exige justificativa prévia.
- **Estado:** NOT_EXECUTED.

## G — Falhas

### EXP-04-018 — Duplicação, atraso e fora de ordem
- **Critérios:** AC-04-025/029.
- Em harness isolado, distinguir rejeição/detecção de duplicadas, obsoletas e fora de ordem; não generalizar resultado entre contratos/CPS.
- **Estado:** NOT_EXECUTED.

### EXP-04-019 — Conflito de revisão e atualização parcial
- **Critérios:** AC-04-018/025.
- Usar fixtures conflitantes; distinguir detecção, registro e tratamento de revisão/atualização parcial. Não alterar stores operacionais.
- **Estado:** NOT_EXECUTED.

### EXP-04-020 — Falha de persistência/reconciliação
- **Critérios:** AC-04-019/025.
- Somente em ambiente isolado ou evidência histórica qualificada; separar detecção, registro, tratamento e recuperação demonstrada. Sem injeção segura, `BLOCKED`.
- **Estado:** NOT_EXECUTED.

## H — Consolidação

### EXP-04-021 — Métricas e evidências
- **Critérios:** AC-04-026 e todos os aplicáveis.
- Consolidar por nível: monitoramento distribuído, reconhecimento de mudanças, Evolution governada e autorreconfiguração distribuída.
- Registrar versões, identidades, impacto, decisões, efeitos, falhas/incompletudes, denominadores e timestamps. Preservar referências equivalentes para H2/H3/H5 e método prévio de H3; H1/H2/H3/H5 não são confirmadas e H4 somente se o cenário realmente a abranger. Métricas transversais ficam para SPEC-08.
- **Estado:** NOT_EXECUTED.

## Regras

- Cenários mutáveis somente em ambiente isolado; nenhum cenário autoriza mutação nesta etapa.
- Não executar Evolution, promover AAS, alterar catálogo/bindings/políticas, escrever em CLP, ativar cognição ou publicar federadamente.
- Evidência histórica deve manter proveniência e não substituir confirmação de condições atuais.
