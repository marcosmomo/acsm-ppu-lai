# SPEC-08 — Persistência, qualidade da informação, desempenho e avaliação científica

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Escopo:** especificação transversal; não autoriza execução ou mutação.

## 1. Escopo, fontes e rastreabilidade

Esta especificação define como verificar persistência, consistência, qualidade, temporalidade, desempenho, evidências e hipóteses. Distingue norma aprovada, mecanismo identificado, verificação técnica ainda pendente e validação científica. Foram consultados README, Constitution, Baseline, os três documentos aprovados de SDD-02, fontes científicas, Capítulo 5 e SPEC-01 a SPEC-07. As sete SPEC anteriores têm metadados `APPROVED — Researcher Approved`, v1.0, RESEARCHER, 2026-12-15. Seus 133 experimentos e estados são preservados; não se atribuem resultados retrospectivos.

Associações centrais: REQ-PER-001/002 e REQ-QOS-001/002/003. Complementares: REQ-ARC-001/002; REQ-INT-001/002; REQ-AAS-001/002; REQ-PPU-001–005; REQ-GOV-001/002; REQ-MON-001/002; REQ-COG-001–005; REQ-DS-001–003; REQ-SEM-001–003 e REQ-SRV-001/002 quando aplicável. Relações seguem `scientific-traceability.md`, sem alterá-la.

OG-01, OE-01–OE-12, PRE-01–PRE-06, H1–H7, PROP-01–PROP-21 e PG-01–PG-09 mantêm as redações/significados originais em `scientific-foundation.md`, que por sua vez preserva as fontes da tese. PRE-01–06 não são propriedades P1–P21; PG-01–09 são consolidação do Quadro 10 e não renumeração das 21 propriedades do Quadro 4. A especificação não introduz propriedade nem hipótese nova.

| Tipo de elemento | Uso nesta SPEC |
|---|---|
| Objetivos científicos | OE-09/10/11/12 fundamentam verificação, avaliação, experimento e validação; demais objetivos entram pelas relações da matriz aprovada. |
| Premissas | PRE-01–06 são contexto científico, não evidência de resultado nem critério de aprovação do protótipo. |
| Hipóteses | H1–H7 são afirmações a avaliar; nenhuma é confirmada nesta etapa. |
| Propriedades/PG | Usadas como rastreabilidade científica e arquitetural, não como requisitos novos. |
| Requisitos | Normas aprovadas que especificações e AC operacionalizam; não reformuladas aqui. |
| AC/EXP/evidências | AC verifica condição observável; EXP organiza método; evidência sustenta resultado, sem equivalência automática entre eles. |

## 2. Persistência e autoridade por domínio

Não há fonte única presumida. Persistência primária, projeção/read model, spool, dead-letter, cache, réplica e sincronização devem ser identificados pelo papel efetivo e autoridade do domínio. Uma API ou projeção pode expor dado sanitizado sem ser registro primário; a presença de implementação não prova ativação nem dados vivos.

| Domínio/componente | Mecanismo identificado focalmente | Estado e limites conhecidos |
|---|---|---|
| CPS-LAI-01 operacional/PPU/HCM | MongoDB `cpslai1_db`: schema/coleções para registros operacionais, conhecimento cognitivo, eventos PPU, episódios e conhecimento HCM; ingestões separadas com spools/dead-letter, idempotência por identidade de domínio e query API read-only opcional. | Ingestões e API são opt-in/desativadas por padrão conforme config; runtime e retenção atuais não consultados. MySQL, migrations e Compose sob `cps-lai-01-persistence` são artefatos históricos inativos; README da persistência nativa afirma runtime Mongo. Não tratar MySQL como store operacional ativo. |
| CPS-LAI-02/03 | MongoDB por CPS (`cpslai2_db`, `cpslai3_db`), ingestões separadas operacional/cognitive/PPU/HCM e query APIs read-only; spools e dead-letter JSONL; estados locais JSON de sincronização HCM aparecem no repo. | Adapters/configs identificados; consumidores opt-in, bancos e reconciliação atuais não verificados. Não inferir HCM local soberana apenas de persistência/configuração. |
| ACSM operational read model | `AcsmOperationalReadModel` agrega registry, estados, OEE, temporalidade e knowledge snapshots; store JSON com gravação temp/fsync/rename e serialização; recuperação valida evidência de fase confirmada e invalida fase não comprovada. | Projeção sistêmica derivada de eventos/feeds, não autoridade física nem necessariamente fonte primária. Store ativo/configuração e reconciliação total não verificados. |
| ACSM ciclo/governança/PPU | Stores JSON (plug/play/governance/reservas) e `ppuOutbox`; eventos/outbox têm identidade, tentativas/estados e timestamps; HCM/analytics têm rotas e adapters Mongo opcionais. | Mongo foundation de ACSM é inactive-by-default; schema mode runtime exige coleções preprovisionadas; existência de store/outbox não demonstra entrega, consumo ou fechamento de ciclo. |
| ACSM analytics | JSON default com escrita serial/temp/fsync/rename; modo Mongo explícito, revisionado/CAS em documento de estado, com read model/result separados e tamanho limitado. | Não importa automaticamente arquivo JSON em Mongo; escolha do modo, serviço e dados vivos não verificados. Read model e resultado analítico são distintos. |
| AAS/catálogo | Instâncias oficiais, históricas e candidatas versionadas em arquivos/referências hash-bound; promoção oficial é separada. | AAS oficial não é cópia de telemetria, snapshot de read model nem store de persistência geral. Versões aprovadas permanecem conforme SPEC-02/04. |
| Evidência experimental | Logs, bancos, capturas, respostas, AAS e artefatos de execução são potenciais fontes. | Documentos metodológicos não são funcionalidade operacional; evidência histórica relatada precisa qualificação própria. |

Não se propõe migração, unificação de bancos, centralização de HCM ou mudança de retenção. Soberania CPS/HCM permanece; acesso read-only ou réplica não transfere propriedade/autoridade.

## 3. Integridade, consistência e recuperação

Para cada domínio/cenário, declarar qual registro é fonte, qual é projeção e quais relações devem ser preservadas. Integridade verificável inclui identidade do CPS/ativo/recurso, IDs de ciclo/episódio/evento, versões AAS, perfil/política, correlação, hashes/revisões se aplicáveis, e vínculo entre original e projeção. A ausência legítima de vínculo/campo deve ser diferenciada de inconsistência.

Avaliar duplicidade, ordem, mensagens tardias, repetição, conflito de identidade, gravação parcial e store divergente. Detecção ≠ registro do incidente ≠ tratamento ≠ recuperação/reconciliação demonstrada. Unicidade e idempotência são por contrato/coleção e não generalizam para todo o sistema. A outbox `PENDING/PUBLISHED/FAILED` e o spool podem sustentar retomada, mas `PUBLISHED` não prova recepção, persistência de destino ou aplicação. Não presumir atomicidade distribuída nem consistência imediata universal.

Consistência esperada depende do domínio: fato histórico mantém identidade e imutabilidade/versionamento previstos; projeção identifica sua origem e pode ser reconstruída/atualizada conforme mecanismo; AAS oficial só muda por promoção autorizada; HCM mantém owner, proveniência e correlação; estado físico não é substituído por fase lógica. Cenários devem observar divergência antes/depois e não alterar stores reais para provocá-la.

## 4. Qualidade de informação e indicadores

Dimensões independentes: completude, validade, consistência, atualidade/freshness, disponibilidade, precisão (somente com referência adequada), proveniência, integridade e aplicabilidade ao cenário. Registrar valor ausente como ausente, inválido ou indisponível conforme a fonte; não imputar silenciosamente nem declarar normalidade por falta de dado.

Qualificar em eixos separados: (a) origem: física, simulada, sintética ou default; (b) transformação: medição, derivação ou cálculo; (c) condição temporal: atual, histórica, reproduzida, obsoleta ou indisponível. Histórico de origem física continua físico; idade não muda sua origem. Default não é medição. Preservar taxonomia e critérios de confirmação da SPEC-01/04.

`OperationalData` contém snapshot/campos de operação; `OperationalState` é interpretação/projeção sistêmica e não estado do CLP; `Health` combina componente, comunicação, score/evidence e freshness conforme produtor; `OEE` é cálculo dependente de ciclos, tempos, contagens, período e evidência de qualidade. Entradas, derivações, defaults, versão de cálculo e janela temporal devem ser rastreados. Dados suficientes e válidos variam por CPS; não exigir igualdade de indicador entre CPS sem contrato/cobertura comum. Preservar níveis de integração SPEC-01; não recalcular indicadores nesta SPEC.

## 5. Qualificação temporal, disponibilidade e desempenho

Marcas temporais candidatas e semântica:

| Marca | Significado | Disponibilidade identificada |
|---|---|---|
| origem/ocorrência | Momento do evento/sensor (`sourceTimestamp`, `occurredAt`) | Presente em alguns contratos e eventos; qualidade do relógio depende da fonte. |
| aquisição/amostra | Instante de coleta/sample (`sampleTimestamp`) | Presente em persistência CPS-LAI-01 quando disponível. |
| publicação | Emissão do produtor (`publishedAt`) | Presente em alguns envelopes; não universal. |
| recepção | Chegada ao consumer (`receivedAt`) | Capturado em vários consumidores/persistências. |
| processamento | Validação/normalização/cálculo | Nem sempre marca explícita e uniforme. |
| persistência | Gravação confirmada pelo store | `recordedAt`/`computedAt` em domínios específicos; não universal. |
| projeção/atualização | Atualização do read model (`updatedAt`) | Existente em estruturas específicas; não prova fonte atual. |
| conclusão | Resultado funcional confirmado (ex. transição/ciclo) | Deve ser distinto de request, chamada, publicação ou ACK de transporte. |

Tempo de evento e tempo de processamento são distintos. Para subtrair marcas de sistemas diferentes, qualificar sincronização, fuso, resolução, offset, deriva e incerteza; relógio monotônico é preferível para duração dentro do mesmo processo, enquanto comparação entre sistemas requer relógios sincronizados e qualificados. Campos timestamp de nomes semelhantes não são semanticamente equivalentes sem contrato. Ausência de timestamp é limitação, não valor imputável. Caso relógios não sejam comparáveis, reportar ordem/valores locais observáveis sem latência absoluta. Freshness é definido prospectivamente por CPS, fonte, campo/tópico, frequência/contrato e perfil experimental, sem limiar arbitrário. Freshness não equivale a disponibilidade de comunicação: conexão pode estar viva com dado antigo. Registrar separadamente indisponibilidade, dado obsoleto, ausente, inválido e estado inconsistente. Preservar timeouts, perdas e tentativas incompletas; não inventar duração de conclusão para tentativa malsucedida. Quando duração não terminou no fim da observação, registrar censura temporal e regra de análise previamente aprovada.

Separar disponibilidade de OPC UA, MQTT/broker, API, store, Sidecar, túnel e Data Space. Catálogo disponível não significa recurso acessível. Métricas podem incluir sucesso de consulta, tempo disponível em janela qualificada, continuidade da aquisição, mensagens perdidas/duplicadas/fora de ordem, latência, freshness, recuperação e indisponibilidade parcial. Eventos malsucedidos permanecem no denominador definido.

Tempos PPU candidatos: integração/Plug, decisão/aprovação, entrada governada em Play, detecção/interpretação/impacto/atualização de Evolution, retirada lógica, fechamento confirmado, substituição e reintegração. Cada duração declara evento inicial/conclusão, ciclo e tentativas; duração de endpoint não substitui conclusão funcional. Separar espera humana, espera externa e processamento computacional.

Intervenções classificam aprovação humana obrigatória, segurança obrigatória, intervenção evitável, contribuição de conhecimento, execução manual do protocolo e decisão automática governada. Não contar protocolo manual ou intervenção de segurança como falha de autonomia sem análise equivalente.

## 6. Catálogo candidato de métricas

IDs são instrumentos metodológicos candidatos, não requisitos novos; fórmulas serão congeladas no protocolo aprovado antes da coleta. Usar `n/N` com universo elegível declarado, e reportar dados ausentes/falhas à parte, sem remoção silenciosa.

| ID / métrica | Regra/fórmula candidata e unidade | Fonte/eventos/denominador | Aplicabilidade/limite |
|---|---|---|---|
| MET-08-01 Completude | Objetivo: campos obrigatórios presentes. Unidade: proporção/campos. Fórmula: campos obrigatórios aplicáveis presentes ÷ total de campos obrigatórios aplicáveis. | Unidade experimental: mensagem/snapshot; fonte: contrato versionado; eventos: recepção→validação; numerador/denominador conforme fórmula; universo: observações elegíveis. | Preservar faltantes/rejeitados; denominador zero = não estimável. Limite: não mede validade. Comparação só com contrato e cenário equivalentes. |
| MET-08-02 Validade | Objetivo: conformidade com regras aprovadas. Unidade: proporção/registros. Fórmula: registros válidos ÷ recebidos; apresentar também contagens recebidos, aceitos e rejeitados. | Unidade: registro; fonte: ledger de ingestão/schema; origem: recepção, conclusão: validação. Universo inclui rejeitados e falhas de parsing quando observáveis. | Ausências classificadas, não imputadas. Denominador zero não estimável. Limite: regra/schema versionados; rejeição não apaga registro recebido. |
| MET-08-03 Inconsistência | Objetivo: caracterizar divergências. Unidades: número/taxa por relações comparáveis e duração. Fórmulas separadas: inconsistências detectadas ÷ relações elegíveis; duração detecção→resolução apenas se ambos eventos observáveis. | Unidade: relação/episódio de divergência; fonte: stores/IDs/revisões; universo definido por domínio e janela. | Preservar abertas, não resolvidas e censuradas; não chamar divergência de perda. Referência exige mesmo conjunto comparável. |
| MET-08-04 Duplicidade | Objetivo: distinguir transporte e persistência. Submétricas separadas: retransmissões; entregas duplicadas; registros indevidamente duplicados ÷ universo elegível correspondente. | Unidade: evento, entrega ou registro; fonte: eventId, dedupeKey, tentativa e store; janela/proveniência registradas. | Retry idempotente não é automaticamente duplicação indevida. Falhas e colisões preservadas; comparabilidade por contrato. |
| MET-08-05 Freshness | Objetivo: idade e obsolescência. Submétricas: idade (timestamp de referência qualificado→observação, ms/s) e observações obsoletas ÷ observações elegíveis. | Unidade: campo/tópico/observação; eventos: origem→recepção/projeção; universo esperado definido prospectivamente por fonte/campo/tópico/cenário. | Limite de obsolescência aprovado antes da coleta; ausente/ inválido separado. Relógio não qualificado impede latência absoluta. |
| MET-08-06 Disponibilidade | Objetivo: disponibilidade temporal e sucesso de consulta separados. Fórmulas: tempo disponível ÷ janela monitorada qualificada; consultas bem-sucedidas ÷ consultas elegíveis. | Unidade: camada e janela; fontes/probes por OPC UA, MQTT, API, store, Sidecar ou DS; falhas/intervalos explícitos. | Consultas esparsas estimam apenas sucesso amostrado, não disponibilidade contínua. Denominador zero não estimável; camadas não intercambiáveis. |
| MET-08-07 Perda e atraso | Objetivo: distinguir evento perdido de tardio. Fórmulas separadas: eventos ausentes após deadline ÷ esperados; eventos recebidos após deadline ÷ esperados. | Unidade: evento/sequência; fonte: IDs/ordem; deadline de observação definido antes; fim: chegada ou encerramento da janela. | Preservar pendentes/censurados, perdas, duplicatas e timeouts. Não inventar conclusão; prazo depende do cenário e contrato. |
| MET-08-08 Latência | Objetivo: medir etapas separadas. Fórmulas: origem→recepção; origem→projeção; origem→conclusão funcional, cada uma como diferença de timestamps qualificados. | Unidade: evento correlacionado/operação; fonte e relógios declarados; eventos de origem e conclusão específicos. | Não misturar etapas; ausências/fracassos listados e duração de falha não fabricada. Comparação exige relógios e semântica equivalentes. |
| MET-08-09 Recuperação | Objetivo: recuperação e reconciliação. Submétricas: tempo detecção→consistência confirmada; divergências detectadas (n); corrigidas ÷ corrigíveis detectadas. | Unidade: incidente/divergência; fonte: estado antes/depois, logs e store; universo de divergências elegíveis. | Separar detecção, registro, tratamento e recuperação; não resolvidas ficam no denominador aplicável. Sem evidência final, não há recuperação. |
| MET-08-10 Tempos PPU | Objetivo: duração funcional por operação. Submétricas distintas: integração, retirada, substituição, reintegração; etapas de aprovação/Play quando fizerem parte do término. | Unidade: CPS/ciclo/operação; origem e conclusão funcional explicitadas em cada protocolo; tentativa correlacionada. | Preservar falhas/incompletas como tais, sem tempo de conclusão inventado. H4 comparabilidade exige critérios funcionais equivalentes. |
| MET-08-11 Trilha | Objetivo: completude versus validade de correlação. Submétricas: campos aplicáveis presentes ÷ obrigatórios aplicáveis; correlações válidas ÷ relações testadas. | Unidade: episódio/ciclo; fonte: IDs CPS/ciclo/evento/ator/política/decisão/resultado; elegibilidade definida. | Ausência legítima distinta de incompletude e inconsistência. Denominador zero não estimável. |
| MET-08-12 Recuperação HCM | Objetivo: avaliar consultas e pertinência. Submétricas: consultas com pelo menos um item pertinente ÷ consultas avaliáveis; itens pertinentes ÷ itens recuperados, conforme critério prévio. | Unidade: consulta e item; contexto/consulta e rubrica de pertinência aprovados antes; origem→resultado. | Apresentação não é uso. Consultas sem resposta preservadas; denominador zero não estimável. |
| MET-08-13 Reutilização HCM | Objetivo: contribuição em novo episódio. Fórmula: novos episódios avaliáveis com contribuição rastreável do conhecimento recuperado ÷ novos episódios avaliáveis. | Unidade: par de episódios; evidência liga conhecimento a análise/raciocínio/decisão subsequente; critérios prévios. | Contribuição pode fundamentar, reforçar, alterar, reduzir incerteza ou descartar alternativa. Não exige mudar decisão nem prova causalidade. |
| MET-08-14 Feedback/efetividade | Objetivo: separar disponibilidade, avaliação e efetividade. Submétricas: resultados com feedback recuperável ÷ aplicáveis; avaliações realizadas ÷ elegíveis; efetividade demonstrada sob critério prévio ÷ avaliadas. | Unidade: decisão/episódio; fonte: resultado, feedback, avaliação e critério versionado. | Ausência de feedback ≠ efeito nulo; sem referência causal adequada não alegar atribuição causal. Denominadores separados. |
| MET-08-15 Intervenções | Objetivo: caracterizar esforço humano e autonomia sem perder sucesso. Contagens/duração por categoria normalizadas por tarefa, ciclo ou oportunidade equivalente; taxa de conclusão da tarefa em paralelo. | Unidade: tarefa/ciclo/oportunidade; fonte: ator, motivo, decisão, início/fim e resultado. | Separar obrigatória, segurança, evitável, contribuição de conhecimento e execução do protocolo. Definição/tarefa equivalentes; falha da tarefa não é ganho de autonomia. |
| MET-08-16 Plano de controle federado | Objetivo: medir fases reais separadamente. Submétricas: discovery, negociação, contrato e autorização, cada qual origem→evento terminal observado. | Unidade: solicitação/transação; fonte: timestamps/eventos reais e classificação do tempo humano. | Não supor estados/endpoints; eventos ausentes não recebem duração. Comparação só se fluxo e participação humana equivalentes. |
| MET-08-17 Plano de acesso federado | Objetivo: separar latência, sucesso autorizado e rejeição legítima. Submétricas: tempo requisição→resposta; acessos autorizados completos ÷ tentativas autorizadas; rejeições corretas ÷ tentativas não autorizadas. | Unidade: recurso/equipamento/consumidor; fonte: Sidecar, origem e decisão de acesso; escopo de token/contrato. | Falha de rede/proxy/fonte não é rejeição de autorização. Segredos não expostos; não confundir acesso com uso. |
| MET-08-18 Proveniência por transferência | Objetivo: preservação dos campos aplicáveis. Fórmula: transferências com proveniência aplicável preservada ÷ transferências elegíveis. | Unidade: transferência/recurso; owner, origem, transformação, tempo e contexto segundo contrato. | Seleção e ausência legítima documentadas; denominador zero não estimável; transferência não implica reutilização HCM. |
| MET-08-19 Indicadores | Objetivo: separar cobertura, validade de cálculo e exatidão. Submétricas: indicadores com evidências requeridas ÷ publicados; cálculos conformes à fórmula/entradas ÷ calculados; erro frente a referência qualificada, somente quando existir. | Unidade: indicador/janela/CPS; fontes OperationalData/State/Health/OEE, versões, unidade e regra. | Indicadores não equivalentes entre CPS sem base. Sem ground truth, exatidão não estimável; default não é medição. |

**Esquema obrigatório de especificação de cada submétrica:** além da regra acima, o protocolo registra objetivo, REQ/H pertinentes, unidade, fonte, unidade experimental, evento de origem/conclusão, numerador, denominador, universo elegível, falhas/ausências, aplicabilidade, limitações e referência comparativa quando exigida. Denominador zero resulta em indefinido/não estimável, nunca zero ou 100%; dados ausentes não são imputados silenciosamente.

Para conjuntos quantitativos, sumarizar N, ausentes/falhas, mediana, média, dispersão, percentis e intervalos de confiança quando adequados ao desenho/distribuição. Nenhuma fórmula estatística, limiar, tamanho amostral ou significância é fixado sem decisão metodológica. H3 requer especificamente método estatístico e relevância prática aprovados antes da coleta.

## 7. Referências comparativas

H2–H7 são comparativas/aumento-redução segundo matriz aprovada e requerem referência adequada; H1 requer avaliação integrada e não se reduz a média de PASS. Para cada comparação, caracterizar como **implementada**, **a construir como referência experimental**, ou **inviável no cenário atual**. A Baseline não comprova existência de um sistema convencional operacional de referência.

| Hipótese | Tarefa/unidade e resposta | Referência candidata e modelo proposto | Equivalência, término e confundidores | Situação/limite |
|---|---|---|---|---|
| H2 | Atualização de estado por ciclo/evento; inconsistências e dados obsoletos são respostas separadas. | Referência convencional caracterizada versus fluxo PPU proposto. | Mesmo CPS/dados/eventos/janela/políticas; conclusão: estado persistido/projetado conforme definição prévia; considerar carga, perdas, bindings e clocks. | Referência operacional não presumida; se ausente, construir referência experimental ou declarar inviável. |
| H3 | Atualização por evento/ciclo independente; latência origem→projeção/conclusão. | Processo centralizado dependente de intervenção humana caracterizado versus modelo distribuído. | Eventos e conclusão funcional equivalentes, relógios qualificados, condições/políticas comuns; fatores: variabilidade temporal, carga, dependência entre eventos. Repetições/unidade independentes definidas antes. | H3 preserva “significativamente menor”; sem cenário equivalente, somente descrição. Plano estatístico e relevância prática pendentes. |
| H4 | CPS/ciclo e cada operação separadamente: integração, retirada, substituição, reintegração; tempos e conclusão funcional. | Procedimento convencional comparável versus PPU proposto. | Mesmas pré-condições, identidade/necessidade, aprovação e critérios de conclusão; SPEC-03 integra-se quando aprovação/Play compõem o término. | Não inferir H4 por tempo Evolution ou chamada API; referência pode ser construída ou comparação inviável. |
| H5 | Janela/fonte operacional; disponibilidade, freshness e qualidade como respostas distintas. | Monitoramento de referência equivalente versus fluxo proposto. | Mesmas fontes, janelas, frequência, definição de obsolescência e condições de comunicação; controlar outage e relógios. | Conexão não prova informação atual. Nenhuma referência operacional presumida. |
| H6 | Tarefa/ciclo/oportunidade com resultado de tarefa e responsabilidade decisória; classes de intervenção como respostas. | Processo de referência com mesmas tarefas/políticas versus decisão distribuída proposta. | Mesmas políticas, tarefas, CPS e exigências de segurança; distinguir obrigatória, segurança, evitável, contribuição humana e ação de protocolo. | Não remover controles nem comparar tarefa completa com API; referência pode ser inviável. |
| H7 | Par de episódios/situações; rastreabilidade, recuperação pertinente, reutilização efetiva e feedback separados. | Situação comparável sem uso de HCM versus uso de HCM, mantendo dados/contexto/políticas. | Unidade é episódio/situação, não mensagem; critérios de pertinência e evidência prévios; resultado pode fundamentar/reduzir incerteza sem mudar decisão. | SPEC-07 só se houver compartilhamento federado real; sem equivalente, demonstrar mecanismo sem alegar melhora comparativa. |

Em cada linha, o pesquisador ainda deve definir número de repetições, unidade independente, variáveis de resposta/controladas, exclusões, fatores de confusão e condições de validade. Não há sistema convencional operacional presumido. Referência implementada, referência experimental a construir e comparação inviável são categorias distintas; a última não recebe PASS de equivalência, embora permita evidência técnica descritiva. Não remover segurança/governança nem criar referência artificialmente desfavorável.

## 8. Avaliação das hipóteses (textos oficiais)

| ID | Afirmação oficial | Dimensões, requisitos/SPEC e evidências candidatas | Comparação e interpretação/limitações |
|---|---|---|---|
| H1 (geral) | Um modelo arquitetural baseado em CPS cognitivos, com níveis de autonomia e governança, interoperabilidade padronizada, mecanismos distribuídos de compartilhamento e soberania de dados permite o autogerenciamento distribuído do ciclo de vida de sistemas de manufatura. | Cobertura integrada, comportamentos locais/sistêmicos, governança, interoperabilidade, ciclo PPU e evidência observável. REQ-ARC/INT/AAS/SEM/PPU/SRV/GOV/COG/DS/QOS; SPEC-01–07, EXP correspondentes. | Avaliação integrada por componentes/cenários, não média simples de critérios; comparação quantitativa não é condição universal, mas autonomia/integração precisam evidência efetiva. |
| H2 | O autogerenciamento baseado em CPS reduz a ocorrência de inconsistências e desatualizações nos registros do estado operacional dos ativos quando comparado às abordagens convencionais de gerenciamento. | Contagens/taxas de inconsistência e desatualização separadas, duração em inconsistência; REQ-PER-001/QOS-001 e MON/PER; SPEC-01/04/06/08. | Referência equivalente, mesmos eventos e definição; preservar também erros e incompletude. |
| H3 | O tempo necessário para atualizar as informações sobre o estado operacional dos ativos é significativamente menor em um modelo de autogerenciamento distribuído do que em processos convencionais dependentes de intervenção humana e centralizados. | Latências evento→recepção→projeção/atualização, falhas/perdas; REQ-QOS-002/001 e MON-002; SPEC-01/04/08. | Eventos equivalentes, relógios qualificados, referência central/manual caracterizada, relevância prática e método estatístico aprovados previamente; diferença de médias não prova significância. |
| H4 | Sistemas de manufatura suportados por mecanismos de autogerenciamento distribuído reduzem o tempo necessário para realizar a integração, remoção, substituição e reintegração de ativos industriais ao longo de seu ciclo de vida. | Quatro tempos e etapas distintos, tentativas/falhas/retrabalho; REQ-PPU-001/002/005, PER-001, QOS-002; SPEC-02/06/08. | Comparar início/fim funcional equivalentes e pré-condições; medir Evolution isolada não confirma H4. |
| H5 | O autogerenciamento distribuído do ciclo de vida aumenta a disponibilidade e a atualidade das informações operacionais necessárias ao monitoramento em tempo real de um sistema de manufatura. | Disponibilidade e freshness separadas, completude e janelas sem dado; REQ-QOS-001/003, MON-001/002; SPEC-01/04/08. | Referência equivalente, mesma janela e fontes; conexão ativa não equivale a dado atual; contexto limitado ao LAI. |
| H6 | A distribuição das capacidades de decisão entre CPS e ACSM permite reduzir a necessidade de intervenções humanas nas atividades de gerenciamento do ciclo de vida do sistema de manufatura. | Decisões locais/sistêmicas/humanas; intervenções obrigatórias, segurança e evitáveis; REQ-GOV-001/002, PPU-003, QOS-003; SPEC-03/05/08. | Políticas e tarefas equivalentes e mesma definição de intervenção; não tratar participação do pesquisador em protocolo como intervenção operacional nem retirar controle obrigatório. |
| H7 | A utilização de mecanismos de memória cognitiva entre os níveis local dos CPS e sistêmico da ACSM aumenta a rastreabilidade das decisões e permite reutilizar conhecimentos e experiências resultantes de ações anteriores para apoiar processos de aprendizagem, raciocínio, decisão e adaptação ao longo do ciclo de vida do sistema de manufatura. | Rastreabilidade, recuperação pertinente, reutilização efetiva e feedback/efetividade separados; REQ-PER-001/002, COG-001–005, QOS-003; SPEC-05/08. | Comparar situação equivalente com/sem uso da HCM, mesmas informações/políticas/contexto; não exigir mudança de decisão e não inferir causalidade por mera correlação. |

### Mapa H → dimensão → métrica → SPEC/AC/EXP → evidência candidata

| H | Dimensões interpretadas independentemente | MET | SPEC/AC/EXP candidatos | Evidência candidata |
|---|---|---|---|---|
| H1 | arquitetura; autonomia local; coordenação sistêmica; governança; interoperabilidade; ciclo PPU | MET-08-10/15/16/18, quando aplicáveis | SPEC-02/03/05/07; AC-08-030; EXP-08-023 | Cenários integrados com identidade, autoridade, decisão, comunicação e resultado observáveis; não média de PASS. |
| H2 | ocorrência de inconsistência; desatualização; duração de divergência | MET-08-03/05/09 | SPEC-01/04/06; AC-08-006/009/012; EXP-08-006/008/009/012 | Registros esperados/observados, divergências e estado final com timestamps qualificados. |
| H3 | magnitude da redução; relevância prática; evidência estatística | MET-08-08 | SPEC-01/04; AC-08-014/015/031; EXP-08-014/016 | Eventos equivalentes, relógios qualificados, tentativas/falhas e plano estatístico prévio; não pseudorreplicar mensagens do mesmo ciclo. |
| H4 | integração, retirada, substituição e reintegração, separadamente | MET-08-10 | SPEC-02/03/06; AC-08-018; EXP-08-017 | Tentativas/ciclos com eventos funcionais iniciais e finais equivalentes; aprovação/Play incluídos quando aplicáveis. |
| H5 | disponibilidade; atualidade; qualidade da informação | MET-08-01/02/05/06/07/19 | SPEC-01/04/07; AC-08-011/012/013/016/017; EXP-08-011/012/013/015/016 | Janela e universo elegível, origem, comunicação, ausência, validade e freshness por fonte. |
| H6 | intervenções obrigatórias; segurança; evitáveis; conhecimento humano; resultado da tarefa | MET-08-15 | SPEC-03/05; AC-08-019; EXP-08-018 | Tarefa/ciclo, ator/autoridade, motivo, política, intervenção classificada e sucesso/conclusão. |
| H7 | rastreabilidade; recuperação pertinente; reutilização; feedback/efetividade | MET-08-11/12/13/14/18 | SPEC-05; SPEC-07 somente em compartilhamento federado; AC-08-020/021/022; EXP-08-019/020 | Trilha de episódio→conhecimento recuperado→contribuição no novo episódio→resultado/feedback. |

Cada dimensão é interpretada independentemente; evidência favorável parcial não confirma a hipótese integral. Resultados possíveis: favorável, desfavorável, misto ou insuficiente. Nenhuma hipótese é confirmada nesta SPEC.

Todas permanecem **não confirmadas**. Interpretação futura poderá ser favorável, desfavorável, mista ou insuficiente, conforme evidências e ameaças à validade.

## 9. Matrizes científicas e experimento transversal

| Rastreabilidade | Referência canônica e articulação nesta SPEC |
|---|---|
| Requisito → SPEC → AC → EXP | REQ-PER/QOS são nucleares; matrizes por requisito nos `acceptance-criteria.md` e `validation-procedure.md`. AC não altera requisitos. |
| H → dimensão → métrica → experimento | Tabela H1–H7 acima e mapa EXP-08; H2–H7 dependem de comparação quando a afirmação assim exige. |
| PROP → requisito | Usar associação da matriz B de `scientific-traceability.md`; mapa candidato de AC/EXP abaixo. |
| PG → mecanismo | Usar matriz C e D aprovada; associação documental não é evidência de mecanismo ou atendimento. |

| Propriedades Quadro 4 (texto/nome preservado em foundation) | Requisitos da matriz aprovada; AC/EXP candidatos | Evidência candidata; lacuna |
|---|---|---|
| PROP-01 ciclo PPU explícito | PPU-001–005, PER-001, QOS-002; SPEC-02 AC-02-019, SPEC-03 AC-03-015, SPEC-06 AC-06-009; AC-08-005/018; EXP-02-012, EXP-03-004, EXP-06-003/004, EXP-08-017 | Contribuição direta por SPEC PPU; tempos e correlação nesta SPEC são parciais; reintegração/fechamento ainda não validados. |
| PROP-02 CPS cognitivos | ARC-001, COG-001/003–005; SPEC-05 AC-05-001/004/005/013/018/024, EXP-05-003/005/006/013/018; AC-08-020/021; EXP-08-019/023 | SPEC-05 é evidência cognitiva primária; SPEC-08 contribui com trilha/reutilização, não prova cognição isoladamente. |
| PROP-03 padrões abertos/RAMI | ARC-002/003, AAS-001, SEM-001/003; SPEC-02 AC-02-005/006, SPEC-07 AC-07-011; AC-08-026/027; EXP-02-002/005, EXP-07-007, EXP-08-023/024 | Versões/contratos; conformidade total não presumida. |
| PROP-04 integração federada | INT-001, PPU-001/002, SRV-002, DS-001/002; SPEC-07 AC-07-001/002/015/018/021, EXP-07-004/012/016; AC-08-022; EXP-08-020 | Evidência separada dos planos; SPEC-08 classifica métricas, não valida acesso federado. |
| PROP-05 autogerenciamento | ARC-001, GOV-001, MON-001/002, QOS-001; SPEC-03 AC-03-017/020/022, SPEC-04 AC-04-022/023, SPEC-05 AC-05-024; EXP-03-014/017, EXP-04-015/016, EXP-05-018; AC-08-030; EXP-08-023 | Só avaliação integrada de autonomia/coordenação; AC-08-031 é método estatístico, não prova de autogerenciamento. |
| PROP-06 semântica contextual | SEM-001–003, SRV-002; SPEC-02 AC-02-005/006/007/011, EXP-02-002/005/006/007; SPEC-07 AC-07-011; AC-08-026; EXP-08-023 | Interpretação semântica exige evidência própria; EXP-08-007 de idempotência não é evidência semântica. |
| PROP-07 descoberta | PPU-001, SRV-002, DS-002; SPEC-02 AC-02-009/010, SPEC-07 AC-07-009/010; AC-08-022/026; EXP-02-009/010, EXP-07-008/009, EXP-08-020 | Discovery separada de autorização. |
| PROP-08 autorreconfiguração | AAS-002, PPU-004, COG-003; SPEC-04 AC-04-014/015/022/023, SPEC-05 AC-05-025/026; AC-08-006/009; EXP-04-012/013/015/016, EXP-05-020, EXP-08-009 | Mudança/impacto/reconfiguração são estágios distintos; operacional ainda pendente. |
| PROP-09 controle descentralizado/brownfield | ARC-001/003, INT-001, GOV-001; SPEC-03 AC-03-017/020/022, SPEC-05 AC-05-013/024; EXP-03-014/017, EXP-05-006/018; AC-08-030; EXP-08-023 | Autoridade local e coordenação; AC-08-031 não comprova descentralização; telemetria não basta. |
| PROP-10 integração desacoplada/escalável | ARC-002, INT-001, SEM-003, DS-003; SPEC-01 AC-01-017/021, SPEC-07 AC-07-001/003; AC-08-002/026; EXP-01-011/012/013, EXP-07-001/020, EXP-08-023 | Interfaces e mensagens; generalização industrial não autorizada pela amostra LAI. |
| PROP-11 modularidade | ARC-002, SRV-001; SPEC-01 AC-01-001/017, SPEC-02 AC-02-019; AC-08-002/026; EXP-01-001/011, EXP-02-012, EXP-08-001 | Contratos/dependências; associação sobretudo documental. |
| PROP-12 orientação a serviços | SRV-001/002; SPEC-02 AC-02-009/010, SPEC-07 AC-07-009/010; AC-08-026; EXP-02-009/010, EXP-07-008/009, EXP-08-020 | API/contrato e resultado; disponibilidade não verificada. |
| PROP-13 ecossistema aberto | DS-001/002; SPEC-07 AC-07-003/009/010/015; AC-08-022; EXP-07-003/008/009/012, EXP-08-020 | Participantes e compartilhamento; depende de validação federada externa. |
| PROP-14 compartilhamento distribuído | COG-002, DS-001–003; SPEC-05 AC-05-021/022/023, EXP-05-016/017; SPEC-07 AC-07-004/006/018/025, EXP-07-012/019; AC-08-022; EXP-08-020 | Autoridade, seleção, transferência, recuperação e reutilização separados; acesso não prova uso. |
| PROP-15 AAS padronizada | AAS-001/002, SEM-001–003, PER-001; SPEC-02 AC-02-002/003/005/006, SPEC-04 AC-04-009/018; AC-08-004/026; EXP-02-002/003/004, EXP-04-008/009, EXP-08-004 | AAS/revisão/hash autorizado; igualdade integral e funcional distintas. |
| PROP-16 rastreabilidade ciclo | PER-001/002, QOS-001–003; SPEC-03 AC-03-021/023, SPEC-06 AC-06-025/030; AC-08-005/020/027/028; EXP-03-020, EXP-06-008/020, EXP-08-005/024 | Correlações e artefatos; reconciliação integral pendente. |
| PROP-17 monitoramento distribuído | INT-002, MON-001/002, QOS-001; SPEC-01 AC-01-008/009/013/017, SPEC-04 AC-04-001/002/028; AC-08-010/012/013/016/017; EXP-01-005/007/009, EXP-04-001/002/003/005, EXP-08-010–016 | CPS→ACSM e origem temporal; cobertura varia por CPS. |
| PROP-18 histórico operacional | PPU-005, PER-001/002, COG-001; SPEC-06 AC-06-015/016/017, SPEC-05 AC-05-011/014; AC-08-003/020; EXP-06-010/011/015, EXP-05-008, EXP-08-003/019 | Histórico recuperável e owner; não confundir com HCM. |
| PROP-19 atualização contínua | MON-001/002, QOS-001–003; SPEC-01 AC-01-013, SPEC-04 AC-04-004/021/026; AC-08-012/014/016/017/018; EXP-01-010, EXP-04-003/026, EXP-08-012/014–017 | Freshness/latência por fonte; limites e relógios pendentes. |
| PROP-20 Analytics | MON-001/002, COG-001–005, QOS-003; SPEC-04 AC-04-028, SPEC-05 AC-05-003/004/005/007/018; AC-08-013/019/021; EXP-04-002/028, EXP-05-003/004/005/007/013; EXP-08-013/018/019 | Indicadores, análise, padrão, aprendizagem, predição e reutilização são distintos; resultados históricos precisam qualificação. |
| PROP-21 integração horizontal/vertical | ARC-003, INT-001, MON-002, DS-001/003; SPEC-01 AC-01-021, SPEC-07 AC-07-001/002/026; AC-08-022/026; EXP-01-012/013, EXP-07-001/020, EXP-08-020/023 | Fluxos por nível/plano; ponta a ponta pendente. |

| Princípio geral Quadro 10 (nome/texto preservado em foundation) | Mecanismo/requisitos relacionados; AC/EXP pertinentes | Evidência candidata e limite |
|---|---|---|
| PG-01 Self-contained | ARC-001, SRV-001, COG-001; SPEC-01 AC-01-017, SPEC-05 AC-05-013; EXP-01-011, EXP-05-006/008 | Autoridade/continuidade local por CPS; armazenamento não demonstra autonomia. |
| PG-02 Modularidade e Plug and Play | ARC-002, AAS-002, PPU-001/004/005, QOS-002; SPEC-02 AC-02-019/020, SPEC-06 AC-06-009/015/016; EXP-02-012, EXP-06-003/015 | Operações e tempos funcionais; apenas SPEC-08 sem execução não valida. |
| PG-03 Orientação a serviços | ARC-002, SEM-003, SRV-001/002, COG-004; SPEC-02 AC-02-009/010, SPEC-07 AC-07-009/010; EXP-02-009/010, EXP-07-008/009 | Contrato e resposta não inferem integração/uso. |
| PG-04 Arquitetura aberta/interoperabilidade semântica | ARC-002/003, AAS-001, SEM-001–003, DS-003; SPEC-02 AC-02-005/006/007/011, SPEC-07 AC-07-011; EXP-02-002/005/006, EXP-07-007 | Sintaxe, estrutura e semântica separadas. |
| PG-05 Autonomia, inteligência e autogerenciamento distribuído | ARC-001/003, PPU-002–005, GOV/MON/COG/QOS; SPEC-03 AC-03-017/020/022, SPEC-05 AC-05-005/013/018/024; EXP-03-014/017, EXP-05-005/018; AC-08-030; EXP-08-023 | Integração observável, autoridade por nível; não inferir execução de regra/telemetria. |
| PG-06 Governance-aware | GOV-001/002, PER-002, DS-002, QOS-003; SPEC-03 AC-03-002/003/006/009/010/011, SPEC-07 AC-07-007/015/020; EXP-03-003/005/006, EXP-07-010/011 | Decisão, ator, autorização e intervenção rastreados. |
| PG-07 Soberania/compartilhamento federado | COG-002, DS-001–003; SPEC-05 AC-05-021/022/023, SPEC-07 AC-07-004/006/018/025; EXP-05-016/017, EXP-07-012/019; AC-08-022; EXP-08-020 | Owner/seleção/acesso e uso separados; transferência não prova reutilização. |
| PG-08 Integração brownfield | INT-001/002, GOV-002; SPEC-01 AC-01-004/005/017, SPEC-03 AC-03-014, SPEC-04 AC-04-005; EXP-01-003/004/011, EXP-03-013 | Bindings e estados; confirmação presencial do LAI condiciona aplicabilidade. |
| PG-09 HCM hierárquica | PER-001/002, COG-001–005; SPEC-05 AC-05-013/014/015/018/021/022/024; EXP-05-006/008/010/013/014/016/018; AC-08-020/021; EXP-08-019 | Evidência local/sistêmica, recuperação/reuso; telemetria não equivale a HCM. |

Essas tabelas são associações candidatas fundamentadas nas matrizes aprovadas. Cobertura documental não equivale a comportamento verificável; comportamento verificável não equivale a evidência experimental.

### Protocolo comum e evidências

Cada EXP futuro deve registrar ID, objetivo, REQ/AC/H, cenário/unidade, ambiente, versão/configuração sanitizada, CPS, pré-condições, variáveis, procedimento, repetições aprovadas, métrica/fonte/denominador, falhas, resultado, limitação e decisão do pesquisador. Referenciar EXP-01-001..014, EXP-02-001..016, EXP-03-001..020, EXP-04-001..021, EXP-05-001..021, EXP-06-001..020 e EXP-07-001..021 — total 133 — sem duplicá-los nem modificar estados.

Convenção candidata `EVD-<SPEC>-<EXP>-<execução>-<artefato>` (compatível com a referência legada `EVD-08-001-001` enquanto índice único); manter identificadores distintos para EXP, execução/tentativa e cada artefato, sem colisão entre repetições. O índice relaciona EXP, AC, requisito, versão, contexto, origem, status e checksum quando disponível. Preservar artefato original, versão, contexto, proveniência, exclusões, desvios, falhas e limitações. Distinguir piloto, coleta confirmatória, execução atual e reexecução histórica. Evidências possíveis: logs, screenshots sanitizadas, eventos MQTT, consultas autorizadas, registros persistidos, respostas API, AAS versionada, séries temporais e relatórios de cálculo. Evidência histórica não recebe PASS automaticamente; mesma evidência não conta como repetição independente.

## 10. Ameaças à validade, lacunas e limites

Ameaças: três CPS e laboratório limitado; heterogeneidade/bindings incompletos; dados físicos incompletos/default/sintéticos; relógios não qualificados; referência comparativa ausente/não equivalente; dependência de broker/Mongo/Sidecar/Data Space; atuação manual do pesquisador; baixa repetição; efeitos de fixture; seleção de apenas execuções bem-sucedidas; generalização além do cenário. Avaliar validade interna, externa, de constructo e de conclusão no protocolo final, sem alegar garantias.

| Classe | Lacunas observadas / decisão |
|---|---|
| Mecanismo existente | Stores Mongo por CPS, JSON/read model, outbox/spools, contratos de evento, indicadores/freshness e analytics configurável; funcionamento vivo não inferido. |
| Verificação técnica pendente | Fonte primária por domínio, runtime/retention, integridade inter-store, APIs de recuperação, clocks, perda/duplicidade/reconciliação e cobertura de métricas. |
| Validação pendente | Recovery, consistência, freshness, disponibilidade, desempenho, HCM reutilizada, federated access e atendimento de requisitos/propriedades. |
| Configuração pendente | Stores/consumers opt-in, broker, credenciais (sem expô-las), perfil Mongo/JSON e deployment; sem iniciar/configurar nesta SPEC. |
| Decisão arquitetural pendente | Semântica oficial por domínio de autoridade, retenção, consistência permitida e critérios de reconciliação; não propor centralização. |
| Decisão metodológica pendente | Unidade, denominadores, janela/freshness por CPS/tópico, relógios, repetições, referência comparativa, significância/relevância prática de H3 e estatística. |
| Mecanismo não identificado | Fonte de verdade única cross-store; relógio qualificado uniforme; referência convencional implementada; critério de efetividade causal de HCM. |

Resultados usam `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`. Diferenciar critério, experimento, requisito, propriedade, hipótese e evidência; não confirmar hipóteses por média simples ou por ausência de falhas. Não iniciar implementação nem consolidação definitiva das SPEC anteriores.

## Registro de aprovação e decisões — SDD-03.8.2

**Aprovação:** APPROVED — Researcher Approved · **versão:** 1.0 · **data efetiva:** 2026-12-15 · **autoridade:** RESEARCHER.

O pesquisador aprovou e determinou preservar as seguintes decisões:

- **DEC-SPEC08-001 — Persistência e autoridade:** arquitetura distribuída e autoridade por domínio; MongoDB por CPS, stores JSON e MongoDB ACSM opcional, MySQL histórico do CPS-LAI-01; sem centralização, migração ou atomicidade distribuída; distinguir detecção, registro, tratamento e recuperação demonstrada.
- **DEC-SPEC08-002 — Qualidade da informação:** dimensões avaliadas independentemente, taxonomia de origem/transformação/condição temporal preservada, sem tratar default como medição ou imputar ausência silenciosamente; qualificação de indicadores distingue cobertura, validade e exatidão.
- **DEC-SPEC08-003 — Qualificação temporal:** marcas e relógios qualificados; relógio monotônico para duração local e sincronização qualificada entre sistemas; freshness prospectiva sem limiar universal; chamada API não substitui conclusão funcional.
- **DEC-SPEC08-004 — Famílias de métricas:** MET-08-01 a MET-08-19 aprovadas como famílias candidatas, preservando submétricas e definições; falhas e ausências permanecem; denominador zero é não estimável; definições finais aprovadas antes da coleta confirmatória.
- **DEC-SPEC08-005 — Referências comparativas:** H2–H7 requerem referência equivalente para alegações comparativas; distinguir referência implementada, a construir e comparação inviável; sem equivalência, permitir somente descrição; preservar segurança e governança.
- **DEC-SPEC08-006 — Hipóteses:** textos H1–H7 preservados; avaliação individualizada conforme dimensões aprovadas, incluindo “significativamente menor” em H3; nenhuma hipótese confirmada.
- **DEC-SPEC08-007 — Rastreabilidade e evidências:** preservar 34 requisitos, 21 PROP, nove PG e fontes científicas; matrizes são candidatas e não forçam cobertura; distinguir associação documental, implementação, verificação e atendimento experimental; preservar proveniência e qualificação de EVD.
- **DEC-SPEC08-008 — Integração experimental:** preservar critérios e experimentos das oito SPEC; compartilhamento de evidência somente sob equivalência demonstrada e sem contar artefato repetido como repetição independente; consolidação posterior mediante aprovação.
- **DEC-SPEC08-009 — Pendências metodológicas:** desenho comparativo, unidade/repetições, independência, variáveis, freshness, janelas, denominadores, falhas, relevância prática, estatística e qualificação histórica permanecem prospectivos; evitar pseudorreplicação e distinguir piloto de coleta confirmatória.

A aprovação documental não constitui validação experimental, autorização operacional ou confirmação de hipóteses. A documentação conclui a etapa **SDD-03**. Próxima etapa registrada: **SDD-04 — Consolidação das lacunas e planejamento integrado**, não iniciada.

Quantidades preservadas: 31 critérios, 24 experimentos (todos `NOT_EXECUTED`), 19 famílias de métricas; SPEC-01 a SPEC-07 mantêm 194 critérios e 133 experimentos, com estados documentados. Total consolidado: oito especificações, 24 documentos, 34 requisitos, 225 critérios e 157 experimentos.
