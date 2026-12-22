# SPEC-05 — Cognição e HCM distribuída

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Etapa:** SDD-03.5  
**Escopo:** especificação funcional; nenhuma ativação ou operação autorizada por este documento.

## Registro de aprovação

Documentação aprovada pelo pesquisador responsável. Decisões registradas: DEC-SPEC05-001 a DEC-SPEC05-007, conforme deliberação do pesquisador nesta etapa. A aprovação documental não constitui validação experimental, autorização de execução ou confirmação de hipóteses. Próxima especificação: **SPEC-06 — Unplug e reintegração** (não iniciada).

## 1. Objetivo, fontes e rastreabilidade

Especificar capacidades cognitivas locais dos CPS e sistêmicas da ACSM, bem como a Hierarchical Cognitive Memory (HCM) distribuída, com base nos requisitos aprovados, no Capítulo 5 e na Baseline. Esta SPEC distingue norma, mecanismo identificado, lacuna e evidência experimental; não altera os 34 requisitos.

Requisitos diretamente centrais: REQ-COG-001 a REQ-COG-005. Relações complementares: REQ-ARC-001/002; REQ-PPU-003/004; REQ-GOV-001/002; REQ-MON-001/002; REQ-PER-001/002; REQ-QOS-001/003. REQ-DS-001 a 003 são dependências para compartilhamento federado aprofundado, tratado na SPEC-07, não pré-condição para HCM interna da MS Federation.

Hipóteses relacionadas: H1 (integração/autogerenciamento), H6 (distribuição de decisões e intervenções humanas) e H7 (rastreabilidade, recuperação e reutilização); H2/H3/H5 podem relacionar-se a proveniência e disponibilidade temporal dos dados usados. Nenhuma hipótese está confirmada. Cobertura documental não equivale a comportamento implementado ou evidência experimental.

As SPEC-01, SPEC-02, SPEC-03 e SPEC-04 constam nos arquivos como `APPROVED — Researcher Approved`, versão 1.0, aprovadas por `RESEARCHER` em 2026-12-15. Suas restrições permanecem aplicáveis: leitura física OPC UA, identidade/interoperabilidade, governança e Evolution, sem ampliar seus escopos.

## 2. Arquitetura cognitiva e responsabilidades

O Capítulo 5 organiza a cognição em camadas distintas: **Cognitive Layer** realiza capacidades cognitivas (análise, aprendizagem, raciocínio, recomendações e decisões); **Data & Knowledge Layer** preserva dados, conhecimento e episódios HCM; **Services Layer** fornece serviços computacionais que suportam essas capacidades. Camada, capacidade e serviço são conceitos distintos. HCM é memória cognitiva estruturada, não substituto da Cognitive Layer nem simples repositório de telemetria, logs ou documentos.

- **CPS:** percebe e interpreta contexto local, mantém conhecimento sob sua autoridade, realiza cognição local quando disponível e comunica seletivamente eventos/conhecimento relevantes. Preserva autonomia local governada.
- **ACSM:** correlaciona informação e conhecimento de vários CPS, mantém memória sistêmica e coordena questões de impacto sistêmico; não centraliza controle físico nem exige cópia integral do conhecimento local.
- **HCM local:** memória sob autoridade do CPS, recuperável no contexto local; registro centralizado de um item originado no CPS não prova, por si, HCM local soberana.
- **HCM sistêmica:** memória da ACSM para episódios sistêmicos, correlações e conhecimento compartilhado autorizado; não torna a ACSM proprietária de todo conhecimento CPS.
- **Serviços cognitivos:** executam operações de análise/recuperação e expõem contratos. Existência de serviço não prova disponibilidade, execução, aprendizagem ou eficácia.
- **Pessoas:** podem fornecer observação, conhecimento, recomendação, decisão/aprovação ou avaliação. Origem, autoria, papel e momento devem permanecer distinguíveis; contribuição humana não é aprendizagem automática.

A hierarquia cognitiva é lógica e não se confunde com hierarquia de controle. O fluxo CPS→ACSM e ACSM→CPS é seletivo, contextual, governado e rastreável; compartilhamento interno na MS Federation não é publicação/consumo federado via Data Space.

## 3. Capacidades cognitivas e distinções

A especificação contempla análise de dados/contexto, reconhecimento de padrões, aprendizagem, raciocínio, predição quando aplicável, recomendação, decisão, adaptação e avaliação de resultado. Para cada resultado, registrar, quando disponível, entradas/evidências, contexto, método/modelo e versão, nível responsável, saída, incerteza/limites, recomendação, decisão, autorização, execução e feedback.

Indicador calculado (por exemplo OEE/Health), regra fixa, análise estatística, reconhecimento de padrão, aprendizagem, raciocínio/inferência, predição, recomendação e decisão são categorias distintas. Regras podem realizar inferência ou detectar padrões, mas isso não demonstra aprendizagem. Aprendizagem requer evidência de aquisição ou atualização de conhecimento com base em dados/experiências; não exige treinamento de redes neurais. Rótulos `learning`/`reasoning`, armazenamento ou tendência histórica não comprovam capacidade cognitiva. Gerar predição também não comprova sua qualidade: esta deve ser avaliada contra observações de referência, conforme protocolo aprovado. Não se exige IA generativa nem tecnologia não fundamentada.

## 4. Serviço cognitivo experimental CPS-LAI-01

Foi identificado `services/cps-lai-01-cognitive/`, com `temporalCognitiveAnalysis.js` e `offlineExperiment.mjs`. O serviço é opt-in, desativado por padrão (`CPSLAI1_COGNITIVE_ENABLED`, default `false`); não foi iniciado nesta etapa. O código aceita fluxos MQTT operacionais (incluindo OEE/status/data/intervention conforme configuração) e pode pré-carregar histórico OEE/PPU por endpoint configurado. Janela temporal, amostras mínimas/máximas e horizonte são parâmetros configuráveis, não resultados validados.

A análise temporal implementa saídas estatísticas/regradas para tendência, deriva/anomalia, lacunas/janelas inconsistentes, predição linear limitada e comparação antes/depois de evento PPU. Sinaliza evidência insuficiente ou dados parciais e produz recomendação consultiva; quando governança é requerida, a saída não autoriza execução (`execution` não autorizada). Publica envelope cognitivo por MQTT; persistência é responsabilidade de componentes consumidores/HCM, não do serviço analítico isolado.

`offlineExperiment.mjs` descreve uma execução offline contra histórico configurado, mas não foi executado. Como referência histórica pendente de qualificação, foram relatados 11.109 registros de OEE, dos quais 7.734 completos e 3.375 parciais, no período de 12 a 14 de outubro de 2026. Não foi confirmado artefato original acessível e qualificado nesta revisão; os números relatados não constituem evidência suficiente, PASS ou resultado reproduzível. A análise é limitada ao CPS-LAI-01 e não se generaliza ao CPS-LAI-02/03.

Há risco de duplicidade no caminho de ingestão HCM via `CPSContext`: a propriedade `ACSM_COGNITIVE_HCM_INGESTION_OWNER` escolhe `frontend` ou `backend`; o despacho de registro de conhecimento pelo frontend é condicionado ao owner, mas a consistência ponta a ponta e todas as rotas/eventos devem ser verificadas antes de alegar ausência de duplicidade. Não alterar a configuração nesta SPEC.

## 5. HCM e episódio cognitivo

Um episódio deve permitir, conforme aplicável e efetivamente observado, identidade do episódio/CPS/ciclo; contexto e evento; referências e proveniência de evidências; resultados analíticos/conhecimento aprendido e recuperado; raciocínio/justificativa disponível; recomendação; política/autorização; decisão/ator; contribuição humana; ação executada (distinta de autorizada); feedback; avaliação de efetividade; timestamps e versões. Campo ausente pode tornar o episódio incompleto, sem automaticamente torná-lo inconsistente; valores contraditórios ou identidade/correlação inválida exigem classificação de inconsistência. Não inventar conteúdo para preencher lacunas nem impor novo schema nesta etapa.

Qualificar cada evidência separando origem (física, simulada, sintética ou default), transformação (medição, derivada ou calculada), condição temporal (atual, histórica, reproduzida, obsoleta ou indisponível), qualidade e contexto, conforme SPEC-01/04. Deduplicação não deve eliminar ocorrências, identidades, referências ou proveniência distintas aplicáveis. Ausência legítima de campo, episódio incompleto e inconsistência são condições diferentes.

Mecanismos centrais foram identificados em `app/api/hcm`, `services/memory/cognitiveEpisodicMemoryService.js` e `lib/hcm/`: operações de episódios, eventos, decisões, efetividade, conhecimento, associações, recuperação de experiências e recomendação ciente de experiência. Stores JSON e MongoDB coexistem. A interface `/hcm` e APIs sistêmicas não comprovam autonomia de memória em cada CPS; projeções do read model e histórico operacional também não são HCM por si sós.

### 5.1 HCM local por CPS

Para CPS-LAI-01, CPS-LAI-02 e CPS-LAI-03, foi identificada **infraestrutura de persistência/integração HCM; autonomia cognitiva da memória local ainda não demonstrada**. Adapters/sincronizadores e persistência associada ao serviço mostram integração, mas não provam isoladamente memória local autônoma. Avaliar individualmente: (1) autoridade do CPS sobre o conhecimento; (2) persistência; (3) recuperação contextual local; (4) reutilização local em processo cognitivo; (5) compartilhamento seletivo com preservação de políticas e proveniência. Soberania não exige servidor físico ou banco exclusivo: autoridade, separação lógica, persistência e autonomia demonstradas podem ser suficientes. Interfaces de telemetria não bastam. Não propor/criar serviços ou bancos nesta SPEC.

### 5.2 HCM sistêmica

O serviço episódico e APIs fornecem registro de episódio/evento/decisão/feedback/efetividade e conhecimento, além de recuperação e projeções. `systemicKnowledge.mjs` projeta conhecimento explicitamente associado a episódio encerrado, preservando referências e elementos humanos; `experienceRetrieval.mjs` avalia contexto/similaridade e qualidade de evidência; `experienceAwareRecommendation.mjs` mantém recomendação original, reporta proveniência/limitações e declara não executar ações nem alterar recomendação. Isso demonstra mecanismos de recuperação/apresentação informativa, não prova que conhecimento recuperado influenciou cognitivamente nova decisão, nem aprendizagem organizacional ou efetividade causal.

Deduplicação, versionamento e reconciliação entre stores dependem do mecanismo/rota específica e devem ser verificados; não se presume consistência total entre JSON e MongoDB. Na HCM local dos três CPS, a lacuna impeditiva para aceitação integral de REQ-COG-001 recai nas dimensões de autoridade/autonomia, recuperação e reutilização ainda não demonstradas, não na inexistência de toda infraestrutura de persistência/integração.

## 6. Compartilhamento, pessoas, governança e Evolution

Compartilhamento **CPS→ACSM** deve transportar somente conhecimento/episódios relevantes e autorizados com identidade, contexto, propriedade e proveniência; **ACSM→CPS** deve disponibilizar conhecimento sistêmico pertinente e autorizado, distinguindo entrega, recuperação e uso. Os mecanismos identificados privilegiam ingestão/projeção para a ACSM; retorno sistêmico e uso local não estão demonstrados ponta a ponta. Qualquer publicação/negociação/acesso federado via Data Space fica para SPEC-07.

Registrar separadamente conhecimento humano, observação, recomendação, aprovação, decisão e feedback, com autoria e proveniência. Mecanismos HCM possuem eventos/contribuições humanas; cobertura, recuperação e utilização precisam de validação. Nem toda contribuição humana é intervenção operacional: contabilizar como intervenção somente conforme definição aprovada na SPEC-03.

Cognição não substitui governança: análise → recomendação → decisão → autorização → execução → resultado são estágios distintos. Recomendações nunca superam política, gate ou segurança física. Mantêm-se OPC UA `READ_ONLY`, proibição de escrita nos CLPs e bloqueio do executor operacional descrito na SPEC-03 (associação legada da ação de transporte a `cps7` e ausência de bindings LAI autorizados para as demais ações). Esta SPEC não permite execução governada ou atuação física.

Para Evolution (SPEC-04), cognição pode reconhecer mudança, interpretar contexto, recuperar experiência, apoiar impacto e recomendar resposta, sob governança. Isso não significa Evolution ou reconfiguração efetivamente realizada; evitar duplicar avaliação de compatibilidade/impacto já especificada nas SPEC-02/04.

## 7. Reutilização de experiências

O cenário mínimo requer dois episódios relacionados: (1) experiência válida é produzida, registrada e qualificada; (2) em nova situação, é recuperada como pertinente segundo evidências/critérios definidos antes da avaliação; (3) sua contribuição observável é explicitamente usada em análise/raciocínio/decisão; (4) a contribuição é rastreável; (5) a decisão continua governada; (6) resultado/feedback é registrado. A experiência pode fundamentar, reforçar ou alterar decisão, reduzir incerteza ou descartar alternativa; não é necessário que altere a decisão. Consulta, associação, exibição ou recomendação contextualizada não bastam. Avaliar separadamente pertinência, reutilização, resultado e efetividade, sem inferir causalidade. Tratar conhecimento inaplicável, desatualizado, conflitante ou insuficiente sem forçar influência.

## 8. Avaliação científica e níveis auxiliares

Métricas candidatas: rastreabilidade das decisões; episódios recuperáveis; recuperações pertinentes; reutilização efetiva e contribuição observável; resultados e efetividade. Para H7, propor cenário comparativo equivalente com e sem uso da HCM, preservando dados, condições e políticas de governança; definir denominadores e método antes da coleta. Rastreabilidade, recuperação, reutilização, resultado e efetividade são dimensões distintas. Para H6, preservar distinção entre intervenções obrigatórias e evitáveis da SPEC-03. H1 requer avaliação integrada do autogerenciamento distribuído, não necessariamente comparação quantitativa para toda evidência. Detalhamento transversal cabe à SPEC-08. Sem limiares ou resultados presumidos.

Níveis auxiliares de demonstração (não são propriedades científicas novas): (1) análise e reconhecimento de padrões; (2) aprendizagem e raciocínio fundamentados; (3) HCM e reutilização de experiências; (4) autogerenciamento cognitivo distribuído e governado. Avaliar cada nível separadamente; nível 4 não decorre de análise isolada, consulta HCM ou aprovação humana.

## 9. Lacunas e classificação da Baseline

| Capacidade | Situação conhecida | Lacuna/condição |
|---|---|---|
| Serviço CPS-LAI-01 | Implementado experimentalmente, opt-in; consumer cognitivo identificado | Verificação/validação pendente; evidências offline qualificadas não confirmadas; não executar nesta SPEC |
| Analytics ACSM | Serviços e lógica de análise/regras identificados em `CPSContext`/analytics | Saídas rotuladas learning/reasoning não provam aprendizagem; integração cognitiva local-sistêmica não validada |
| HCM sistêmica | APIs, serviço de episódios, conhecimento, decisões, recuperação/recomendação existentes | Persistência híbrida; reconciliação e completude pendentes; influência efetiva de conhecimento em decisão não demonstrada |
| HCM local CPS-LAI-01 | Infraestrutura de persistência/integração HCM identificada | Autonomia cognitiva da memória local ainda não demonstrada nas cinco dimensões |
| HCM local CPS-LAI-02 | Infraestrutura de persistência/integração HCM identificada | Autonomia cognitiva da memória local ainda não demonstrada nas cinco dimensões |
| HCM local CPS-LAI-03 | Infraestrutura de persistência/integração HCM identificada | Autonomia cognitiva da memória local ainda não demonstrada nas cinco dimensões |
| Compartilhamento bidirecional | Ingestão/projeção CPS→ACSM parcialmente identificada | Retorno e utilização pelo CPS não demonstrados; Data Space fica para SPEC-07 |
| Reutilização e efetividade | Recuperação e recomendação informativa identificadas | Contribuição observável da experiência na nova situação e avaliação de efetividade pendentes; não presumir causalidade |
| Human-in-the-loop | Contratos/eventos HCM e governança existentes | Autoria, recuperação e uso coerente por fluxo requerem validação |

Classificar ações futuras como análise, configuração, verificação, validação ou possível implementação; esta SPEC não converte lacunas em solicitação automática de desenvolvimento.
