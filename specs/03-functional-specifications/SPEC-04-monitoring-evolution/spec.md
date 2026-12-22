# SPEC-04 — Monitoramento e Evolution

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data de aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Etapa:** SDD-03.4  
**Data:** 2026-12-15  
**Dependências:** SPEC-01, SPEC-02 e SPEC-03, versão 1.0, `APPROVED — Researcher Approved`, aprovadas em 2026-12-15 por `RESEARCHER`.

## Decisões aprovadas

- **DEC-SPEC04-001:** Evolution permanece processo interno de Play; variação operacional, evento, mudança relevante, atualização digital e reconfiguração são distintos.
- **DEC-SPEC04-002:** aprovados os quatro níveis auxiliares de demonstração, sem constituírem novas propriedades científicas.
- **DEC-SPEC04-003:** Evolution depende de relevância, impacto e governança; mudança não implica necessariamente revisão AAS ou reconfiguração sistêmica. Preservam-se `BASELINE`, `NO_CHANGE`, `CHANGED` e `INDETERMINATE`; `CHANGED` não conclui Evolution.
- **DEC-SPEC04-004:** aprovado conceitualmente o fluxo de ativação governada de revisão oficial quando necessária: impacto, aprovação específica, ativação autorizada, preservação da anterior, adoção CPS/ACSM, comunicação e rastreabilidade. Não autoriza promoção de candidata ou implementação.
- **DEC-SPEC04-005:** preservados OPC UA `READ_ONLY`, segurança física e restrições do executor da SPEC-03. Mutações lógicas futuras somente em ambiente isolado e com autorização específica.
- **DEC-SPEC04-006:** H2/H3/H5 requerem referências comparativas equivalentes; métricas, denominadores, atualidade, relógios, eventos e significância devem ser definidos previamente. Protocolo transversal na SPEC-08; nenhuma hipótese confirmada.

A aprovação documental não constitui validação experimental, autorização física ou confirmação de hipóteses. **Próxima especificação:** SPEC-05 — Cognição e HCM distribuída, não iniciada.

## 1. Escopo e rastreabilidade

Evolution é o tratamento governado, durante Play, de mudanças relevantes em características, parâmetros funcionais, capacidades, funções, serviços, interfaces, contratos ou dependências do CPS. Não se restringe à função principal e não constitui quarta fase PPU. Nem toda Evolution exige revisão oficial da AAS, reconfiguração ou coordenação multi-CPS; o impacto pode justificar que nenhuma reconfiguração é necessária. Aprendizagem, raciocínio e HCM distribuída pertencem à SPEC-05.

| Requisito | Cobertura |
|---|---|
| REQ-ARC-001/002 | Direta: responsabilidades CPS/ACSM e propagação desacoplada. |
| REQ-INT-002 | Direta: estados físico, lógico e PPU separados. |
| REQ-AAS-001/002 | Direta: integridade, valores dinâmicos e revisões controladas. |
| REQ-PPU-003/004 | Direta: monitoramento e Evolution dentro de Play. |
| REQ-GOV-001/002 | Parcial: decisão governada; política estrutural específica ainda ausente. |
| REQ-MON-001/002 | Direta: monitoramento local e visão sistêmica. |
| REQ-PER-001/002 | Direta: histórico, correlação e proveniência. |
| REQ-QOS-001/002/003 | Direta: consistência, atualidade, latência e disponibilidade mensuráveis. |

Relaciona-se a H1, H2, H3 e H5. H4 somente se aplica quando o cenário abranger efetivamente integração, remoção, substituição ou reintegração, não pela mera medição de Evolution. Nenhuma hipótese é confirmada. H2/H3/H5 exigem referência equivalente, condições comuns e denominadores definidos; H3 exige eventos inicial/final equivalentes, relógios qualificados, significância prática e método estatístico previamente aprovados. O detalhamento transversal pertence à SPEC-08.

### Níveis auxiliares de demonstração

1. **Monitoramento distribuído** — observações locais e projeção sistêmica qualificadas.
2. **Reconhecimento de mudanças** — diferença detectada e classificada por regras aprovadas.
3. **Evolution governada** — impacto, autoridade, decisão e atualização aplicável rastreáveis.
4. **Autorreconfiguração distribuída** — configuração ou dependência efetivamente alterada e coordenada com feedback.

Não constituem novas propriedades científicas. Comparação AAS não demonstra Evolution completa; notificação ou atualização gráfica não demonstra autorreconfiguração.

## 2. Monitoramento distribuído

O CPS é autoridade das observações locais; o CLP/ativo é autoridade do estado físico; a ACSM mantém projeção sistêmica. Preserva-se a taxonomia da SPEC-01 em dimensões independentes: **origem** (física, simulada, sintética ou default), **transformação** (medição, informação derivada ou valor calculado), **condição temporal** (atual, histórica, reproduzida, obsoleta ou indisponível) e qualidade. Dado histórico de origem física continua físico quanto à origem.

O read model recebe registro, OEE, status, eventos PPU e dados cognitivos. A rejeição temporal não é universal: OEE rejeita timestamp ausente e `<=` ao último; Status rejeita ausente e `<=` ao último status/evento PPU; lifecycle de `cpslai1` rejeita `<=`; PPU rejeita anterior e, salvo recuperação, igual; registro rejeita apenas anterior; cognição usa regra própria. Recuperação PPU ordena e deduplica por `eventId`. Isso não generaliza tratamento fora de ordem a todos os tópicos/CPS. Estado `running` não confirma fase PPU.

Freshness (idade do dado) é distinta da disponibilidade de comunicação (capacidade de receber/transmitir). Ambas exigem condição previamente aprovada. Default, sintético e histórico não são medição física atual, embora histórico possa ter origem física.

## 3. Detecção e classificação de mudanças

| Classe | Tratamento |
|---|---|
| Variação operacional rotineira | Atualizar dado; não iniciar Evolution automaticamente. |
| Evento operacional | Registrar/interpretar impacto; pode permanecer local. |
| Parâmetro funcional | Avaliar limites, governança e impacto. |
| Característica técnica | Comparar representação e dependências. |
| Capacidade | Avaliar disponibilidade/compatibilidade. |
| Função ou serviço | Comparar declaração, interface e consumidores. |
| Interface ou contrato | Avaliar compatibilidade técnica e participantes afetados. |
| Dependência funcional | Avaliar impacto local e sistêmico. |
| Mudança relevante para Evolution | Requer regra de relevância aprovada e fluxo governado; pode terminar sem reconfiguração. |
| Atualização da representação digital | Atualiza valor ou estrutura segundo escopo/autoridade; não equivale automaticamente a Evolution completa. |
| Reconfiguração local | Altera configuração ou dependência local quando necessária. |
| Reconfiguração sistêmica | Altera coordenação ou dependências entre participantes quando necessária. |

Telemetria, OEE ou Health degradados não implicam automaticamente Evolution ou reconfiguração. Quando acionado, o comparador produz exatamente `BASELINE`, `NO_CHANGE`, `CHANGED` ou `INDETERMINATE`; diferenças usam `ADDED`, `REMOVED` e `CHANGED`, e ambiguidade usa `AMBIGUOUS_IDENTITY_OR_RELOCATION`. `INDETERMINATE` é resultado funcional, não estado experimental. Comparação manual/acionada é distinta de detecção automática contínua, que não foi identificada de forma geral.

## 4. Evolution e AAS

O catálogo distingue AAS `ACTIVE`, `HISTORICAL` e `CANDIDATE`. Devem ser separados: identidade formal; versão/revisão da instância; versão do metamodelo; SHA-256 integral; hash funcional do snapshot normalizado; e escopo comparado. Igualdade funcional não comprova igualdade integral. O comparador cobre declarações extraídas, não todo o documento. Store, projeção por ciclo e API GET oferecem leitura correlacionada; demos/simulações são não operacionais.

Atualização de telemetria não cria revisão AAS. Atualização lógica de valores, alteração estrutural e promoção de revisão oficial são operações distintas. Versão do metamodelo não é versão/revisão da instância. AAS candidata não pode ser promovida por esta SPEC; ECLASS BASIC 16.0 e IRDIs aprovados permanecem inalterados.

Não foi identificado fluxo operacional completo de promoção. O fluxo normativo para revisão oficial, aprovado conceitualmente por DEC-SPEC04-004, quando necessário: avaliar impacto; obter aprovação específica; ativar a revisão autorizada; preservar a anterior; assegurar adoção consistente pelo CPS/ACSM; comunicar e verificar referências. Candidatas não serão promovidas nesta etapa.

## 5. Avaliação de impacto

A avaliação deve considerar identidade, características, capacidades/serviços, interfaces/contratos, bindings, dependências, compatibilidade funcional da SPEC-02, governança da SPEC-03 e recursos compartilhados. Deve declarar escopo local/sistêmico, participantes, evidência e incertezas, podendo concluir justificadamente ausência de impacto relevante ou de necessidade de reconfiguração.

Comparação funcional existente não equivale a avaliação completa de impacto. Não foi identificado mecanismo operacional que derive todos os consumidores/dependências e decida reconfiguração multi-CPS.

## 6. Governança de Evolution

Cada mudança exige autoridade e política específica de Evolution. Permissão de ajuste operacional não autoriza revisão AAS, contrato, binding ou estrutura. Escrita física e alteração de CLP são proibidas; alteração de AAS/catálogo operacional e promoção de candidatas não são autorizadas nesta etapa. Mutações lógicas experimentais isoladas poderão ser avaliadas futuramente mediante autorização específica. Preserva-se `ADJUST_TRANSPORT_SPEED`→legado `cps7`. Esta aprovação não autoriza execução.

## 7. Autorreconfiguração

Fluxo normativo: **detecção → interpretação → impacto → decisão governada → atualização → comunicação → reconfiguração → feedback**.

Devem ser distinguidas: atualização de dados; atualização da representação digital; reconfiguração lógica local; reconfiguração sistêmica; reconfiguração física. CPS responde por mudanças locais dentro da autoridade; ACSM coordena impactos sistêmicos sem se tornar controlador físico. Atualização de interface gráfica ou notificação não comprova reconfiguração.

Há propagação por eventos/read models, comparação AAS e coordenação experimental, mas autorreconfiguração operacional fim a fim e feedback multi-CPS não foram identificados como implementados.

## 8. Comunicação e consistência

Toda mudança deve correlacionar `cpsId`, ciclo PPU, perfil, evento, AAS/revisão/hash, timestamps e estado sistêmico. Mensagens duplicadas, atrasadas/fora de ordem, dados obsoletos, conflito de revisão, atualização parcial e falha de persistência devem ser detectados e registrados. Reconciliação não é presumida nem exige atomicidade distribuída como única solução.

O read model rejeita entradas obsoletas e recupera eventos PPU ordenados/deduplicados; stores de Evolution preservam snapshots/comparações. Cobertura de reconciliação entre todos os repositórios permanece pendente. MS Federation é composição manufatureira; DS Federation é infraestrutura federada e não integra esta validação.

## 9. Segurança

Adapters OPC UA permanecem `READ_ONLY`. Não alterar CLP, bindings, AAS, catálogo, políticas ou executor. `ALLOW` não autoriza atuação física. Serviços cognitivos e publicação federada permanecem inativos.

## 10. Avaliação científica

Métricas candidatas: tempos de origem→detecção, detecção→decisão, decisão→publicação, publicação→recepção, recepção→atualização e reconfiguração; disponibilidade, freshness, inconsistências detectadas/corrigidas, mudanças locais e sistêmicas. Relógios e timestamps de origem, detecção, decisão, publicação, recepção e atualização efetiva devem ser qualificados.

Não há valores observados nem limiares. H2/H3/H5 requerem referência equivalente, condições comuns, denominadores definidos e inclusão de falhas, perdas e observações incompletas. Para H3, observar menor tempo não basta: eventos equivalentes, relógios, significância prática, desenho e método estatístico devem ser aprovados. O protocolo transversal detalhado fica para SPEC-08.

## 11. Lacunas

| Lacuna | Classificação/impacto |
|---|---|
| Cobertura atual dos dados físicos dos três CPS | Dependência de SPEC-01; validação pendente. |
| Condições de freshness/disponibilidade | Decisão experimental pendente. |
| Classificador operacional de relevância para Evolution | Mecanismo parcialmente identificado; impeditivo para fluxo completo. |
| Promoção governada de candidata AAS | Não autorizada; o fluxo conceitual aprovado aplica-se à ativação de revisão oficial quando necessária, mas o mecanismo operacional não foi identificado. |
| Avaliação completa de impacto/dependências | Mecanismo não identificado; impeditivo. |
| Políticas específicas de Evolution | Decisão arquitetural/implementação pendente. |
| Autorreconfiguração local/sistêmica e feedback | Mecanismo fim a fim não identificado; impeditivo. |
| Reconciliação multi-store | Validação/mecanismo complementar pendente. |
| Comparadores H2/H3/H5, métricas/denominadores e significância prática de H3 | Definição prévia pendente para SPEC-08; DEC-SPEC04-006 confirma a necessidade, sem estabelecer protocolo/valores. |
