# Requisitos científicos, funcionais e arquiteturais do modelo PPU

**Status:** APPROVED — Researcher Approved  
**Versão documental:** 1.0  
**Etapa:** SDD-02 — Requirements  
**Data:** 2026-12-15  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade de aprovação:** RESEARCHER  
**Histórico:** SDD-02 e SDD-02.1 concluídas. A versão 1.0 foi formalmente aprovada pelo pesquisador em 2026-12-15 como referência científica e técnica para as próximas etapas do SDD. A aprovação não comprova implementação, verificação, validação experimental ou confirmação das hipóteses.  
**Próxima etapa:** SDD-03 — Functional Specifications (não iniciada).

## 1. Critério de derivação e leitura

Os requisitos foram derivados da tese e restringidos pela Constitution; a Baseline foi usada somente para registrar estado conhecido. A quantidade decorre de obrigações observáveis distintas, sem meta numérica prévia. Hipóteses são proposições a avaliar, não requisitos nem resultados confirmados.

Cada registro contém: ID e título; descrição normativa; tipo; fonte; objetivos (OE); propriedades do Quadro 4 (PROP), propriedades gerais do Quadro 10 (PG), Constitution (CONST) e hipóteses; responsável; justificativa; resultado observável; verificação preliminar; cenário possível; evidências; limitações; estado conhecido na Baseline. `Compartilhada` identifica as entidades participantes no próprio requisito.

## 2. REQ-ARC — Arquitetura e responsabilidades distribuídas

### REQ-ARC-001 — Separação de responsabilidades

- **Norma/tipo/fonte:** O modelo deve separar autonomia e gerenciamento local do CPS, coordenação sistêmica da ACSM e infraestrutura federada do Data Space. Cada CPS deve encapsular funcionalidades, dados, serviços, capacidades e mecanismos locais, atuando como entidade autocontida e relativamente independente, sem a ACSM substituir seu controlador ou lógica local. **Arquitetural e científico.** Tese 5.3, 5.4, 5.7 e Quadro 10.
- **Rastreabilidade:** OE-01, OE-02, OE-03, OE-08; PROP-02, PROP-05, PROP-09; PG-01, PG-05; CONST-01, CONST-07; H1, H6.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM, Data Space). Materializa autogerenciamento distribuído preservando a independência relativa. Esperam-se autoridade, estados e interfaces distinguíveis por entidade e continuidade dos demais participantes diante da entrada ou retirada de um CPS.
- **Verificação/cenário/evidências/limites/Baseline:** Inspeção de contratos, estados e fluxos; observar evento local/sistêmico e entrada/retirada de CPS, registrando efeitos e indisponibilidades nos demais participantes. Evidências de decisão, proveniência e isolamento. Não autoriza atuação física nem permite inferir escalabilidade industrial de cenário limitado a três CPS. Baseline: separação existe, `IMPLEMENTED/PARTIALLY_VERIFIED`, validação pendente.

### REQ-ARC-002 — Organização modular, aberta e desacoplada

- **Norma/tipo/fonte:** ACSM e CPS devem organizar responsabilidades em componentes modulares, relativamente independentes e fracamente acoplados, usando interfaces e eventos padronizados para permitir integração incremental, evolução, entrada, retirada ou substituição sem reestruturação integral. **Arquitetural.** Tese 5.4; Quadros 4 e 10.
- **Rastreabilidade:** OE-02, OE-03, OE-06; PROP-03, PROP-10, PROP-11, PROP-12; PG-02, PG-03, PG-04; CONST-03, CONST-13; H1.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Reduz acoplamento e suporta heterogeneidade e integração incremental. Esperam-se módulos, contratos e dependências explicitados, com impacto observável da entrada/retirada sobre participantes já integrados.
- **Verificação/cenário/evidências/limites/Baseline:** Análise arquitetural, integração incremental e substituição simulada de adapter; contratos, diagramas, logs e comportamento dos demais CPS antes/depois. Não exige tecnologia única e não sustenta alegação de escalabilidade industrial apenas com três CPS. Baseline: módulos, REST/MQTT/OPC UA/SSE identificados; integração total não verificada.

### REQ-ARC-003 — Enquadramento RAMI 4.0 e fronteira científica

- **Norma/tipo/fonte:** A arquitetura deve mapear responsabilidades aos eixos `Layers`, `Hierarchy Levels` e `Life Cycle & Value Stream`, situar PPU em `Instance` e excluir planejamento, scheduling e controle da produção. **Científico e arquitetural.** Tese 5.1, 5.3 e 5.5.
- **Rastreabilidade:** OE-01, OE-02, OE-03; PROP-03, PROP-09, PROP-21; PG-04, PG-05; CONST-02, CONST-07; H1.
- **Responsável/justificativa/resultado:** Compartilhada. Preserva a delimitação da contribuição. Espera-se mapeamento sem ampliar RAMI 4.0 nem o escopo produtivo.
- **Verificação/cenário/evidências/limites/Baseline:** Revisão documental de componentes e casos de uso; matriz RAMI e lista de exclusões. Baseline contém MES sintético, mas não demonstra que PPU assuma planejamento; requer análise de fronteiras.

## 3. REQ-INT — Integração física e brownfield

### REQ-INT-001 — Encapsulamento brownfield

- **Norma/tipo/fonte:** Cada ativo legado deve poder ser encapsulado por um CPS/adapter que abstraia interfaces nativas e exponha dados, estados, capacidades e serviços padronizados. **Funcional e arquitetural.** Tese 5.1, 5.4.2 e 5.5.1.
- **Rastreabilidade:** OE-03, OE-04, OE-06; PROP-04, PROP-09, PROP-10, PROP-21; PG-04, PG-08; CONST-01, CONST-07, CONST-08; H1, H4.
- **Responsável/justificativa/resultado:** CPS. Viabiliza heterogeneidade e brownfield. Espera-se ativo identificado e observável sem expor peculiaridades ao nível sistêmico.
- **Verificação/cenário/evidências/limites/Baseline:** Inspeção de adapter e ensaio read-only com ativo; mappings, mensagens e proveniência. Escrita física exige autorização separada. Baseline: CPS-LAI-01 parcial; CPS-LAI-02/03 com bindings pendentes.

### REQ-INT-002 — Separação entre estado lógico e físico

- **Norma/tipo/fonte:** O sistema deve distinguir estado ACSM, estado lógico do CPS e estado físico do ativo/CLP, sem inferir equivalência ou execução física sem confirmação correspondente. **Arquitetural e qualidade.** Tese 5.1, 5.7; Constitution.
- **Rastreabilidade:** OE-04, OE-09; PROP-05, PROP-16, PROP-17; PG-05, PG-06, PG-08; CONST-03, CONST-07, CONST-08; H2, H5.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Evita falsa atualização e risco. Esperam-se fonte, timestamp e estado de confirmação explícitos.
- **Verificação/cenário/evidências/limites/Baseline:** Comparar transição lógica com confirmação física; eventos correlacionados e registros do adapter. Baseline reconhece a separação, mas a confirmação física varia por CPS.

## 4. REQ-AAS — Representação digital

### REQ-AAS-001 — AAS oficial estruturada e íntegra

- **Norma/tipo/fonte:** Cada CPS participante deve possuir AAS oficial identificável, versionada e íntegra, estruturando identidade, características, interfaces, capacidades, serviços, estado e histórico necessários ao PPU. **Arquitetural e funcional.** Tese 5.3 e 5.6.
- **Rastreabilidade:** OE-03, OE-04, OE-06; PROP-03, PROP-15, PROP-16; PG-04; CONST-04, CONST-13; H1, H2.
- **Responsável/justificativa/resultado:** CPS, com resolução pela ACSM. AAS é a interface digital padronizada. Espera-se resolução inequívoca da representação autorizada.
- **Verificação/cenário/evidências/limites/Baseline:** Validar IDs, versão, revisão, esquema e integridade no Plug; AAS e catálogo. Baseline: catálogo hash-bound verificado documentalmente para três CPS; validação operacional pendente.

### REQ-AAS-002 — Atualização da representação durante o ciclo

- **Norma/tipo/fonte:** Dados dinâmicos confirmados devem atualizar valores/estado sem exigir nova revisão oficial da AAS; mudanças na representação lógica devem atualizar a projeção correspondente; alterações estruturais de identidade, submodelos, capacidades, serviços ou interfaces devem seguir versionamento, integridade e aprovação aplicáveis. Mudanças relevantes devem ser comunicadas à ACSM com proveniência e correlação ao ciclo. **Funcional e arquitetural.** Tese 5.6, 5.7 e 5.11.
- **Rastreabilidade:** OE-04, OE-06; PROP-01, PROP-08, PROP-15, PROP-16; PG-02, PG-05; CONST-03, CONST-04, CONST-13; H2, H3, H5.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Mantém alinhamento físico-digital sem confundir telemetria, projeção lógica e estrutura oficial. Esperam-se valor dinâmico atual, representação lógica coerente e, somente quando aplicável, nova versão/revisão estrutural aprovada.
- **Verificação/cenário/evidências/limites/Baseline:** Observar separadamente atualização de telemetria, transição lógica e alteração estrutural controlada em Play; snapshots, eventos, timestamps, versão e aprovação. Não atualizar a partir de inferência não qualificada. Baseline: catálogo e Evolution experimental; fluxo integral necessita validação.

## 5. REQ-SEM — Interoperabilidade semântica

### REQ-SEM-001 — Referências ECLASS verificadas

- **Norma/tipo/fonte:** Elementos relevantes da AAS devem usar referências ECLASS cuja validade, fonte, versão e status possam ser verificados, quando houver aplicação concreta; referências desconhecidas devem permanecer pendentes. Separadamente, os participantes devem demonstrar interpretação e utilização coerentes do significado dentro do escopo semântico declarado. **Arquitetural, funcional e qualidade.** Tese 5.6.
- **Rastreabilidade:** OE-03, OE-06; PROP-03, PROP-06, PROP-15; PG-04; CONST-05; H1.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM e participante consumidor aplicável). Evita confundir referência válida com interoperabilidade efetiva. Espera-se que participantes distintos atribuam e utilizem significado compatível no escopo declarado.
- **Verificação/cenário/evidências/limites/Baseline:** (1) validar `semanticId`/IRDI e vocabulário; (2) apresentar a mesma propriedade/capacidade a participantes distintos e observar interpretação/uso compatíveis. Evidências: AAS, fonte ECLASS, resultados interpretados e relatório. Não criar IRDIs nem enriquecer indiscriminadamente. Baseline: três classificações funcionais verificadas em escopo restrito; interpretação multi-participante não validada.

### REQ-SEM-002 — Descrição não implica operacionalização

- **Norma/tipo/fonte:** A descrição semântica de função, capacidade ou serviço deve permanecer distinta do binding e da execução correspondente; descoberta não deve autorizar Play ou atuação física. **Arquitetural e funcional.** Tese 5.6.
- **Rastreabilidade:** OE-04, OE-06; PROP-06, PROP-07, PROP-15; PG-04, PG-06; CONST-05, CONST-06, CONST-08; H1, H4.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Descrição não comprova disponibilidade física. Esperam-se estados separados de descrição, compatibilidade, binding e autorização.
- **Verificação/cenário/evidências/limites/Baseline:** Descobrir capacidade com binding pendente e confirmar bloqueio; decisão e logs. Baseline implementa reconhecimento informativo e não autorização automática; compatibilidade funcional permanece lacuna.

### REQ-SEM-003 — Interoperabilidade sintática e estrutural

- **Norma/tipo/fonte:** As trocas entre CPS, ACSM e participantes aplicáveis devem utilizar contratos sintáticos explícitos e estruturas de informação compatíveis com as interfaces e submodelos declarados, permitindo validar formato, tipos, campos obrigatórios, unidades, versão e estrutura antes da interpretação semântica. Incompatibilidades devem ser detectadas e registradas sem serem apresentadas como interoperabilidade semântica. **Funcional, arquitetural e qualidade.** Tese 5.3, 5.4, 5.6; OE-06.
- **Rastreabilidade:** OE-06; PROP-03, PROP-04, PROP-06, PROP-10, PROP-15; PG-03, PG-04; CONST-03, CONST-04, CONST-05, CONST-13; H1.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM e participante consumidor aplicável). O requisito complementa SEM-001/002 porque referência semântica válida não comprova compatibilidade de formato ou estrutura. Esperam-se mensagens/documentos aceitos quando conformes e rejeitados/qualificados quando incompatíveis.
- **Verificação/cenário/evidências/limites/Baseline:** Trocar payload/AAS conforme e variantes com erro sintático, campo obrigatório ausente, tipo/unidade/versão incompatível; contratos, validações e erros correlacionados. Não exige formato único além dos contratos aprovados. Baseline: REST/MQTT/OPC UA, AAS e extractors identificados, mas interoperabilidade sintática/estrutural entre todos os participantes não foi validada.

## 6. REQ-PPU — Gerenciamento do ciclo de vida

### REQ-PPU-001 — Identificação, descoberta e compatibilidade no Plug

- **Norma/tipo/fonte:** O Plug deve executar e registrar etapas distinguíveis de: (1) identificação do CPS e resolução da AAS; (2) reconhecimento semântico; (3) descoberta de capacidades, serviços e interfaces; (4) avaliação da compatibilidade entre necessidades declaradas do sistema e características disponibilizadas pelo CPS; e (5) autorização governada antes da admissão. **Funcional.** Tese 5.6 e 5.11.
- **Rastreabilidade:** OE-01, OE-04, OE-08; PROP-01, PROP-04, PROP-07, PROP-15; PG-02, PG-04, PG-06; CONST-02, CONST-04, CONST-06; H1, H4.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Impede que identidade, semântica, descoberta, compatibilidade ou autorização sejam tratadas como equivalentes. Espera-se resultado e proveniência próprios por etapa, com decisão de compatibilidade explicável.
- **Verificação/cenário/evidências/limites/Baseline:** Plug com características que atendam e não atendam a uma necessidade declarada; AAS, necessidade, resultados intermediários, critérios e decisão governada. Os critérios detalhados de compatibilidade permanecem pendentes de especificação pelo pesquisador. Baseline: identidade/descoberta implementadas; compatibilidade funcional não comprovada — possível implementação futura após análise.

### REQ-PPU-002 — Admissão governada e atualização da MS Federation

- **Norma/tipo/fonte:** Após compatibilidade e autorização, o Plug deve manter consistentes a composição da MS Federation e os registros de ciclo, preservar sua integridade, permitir recuperação ou reconciliação após falhas e impedir participações parciais não rastreadas. A solução tecnológica pode empregar transações, compensação, reconciliação ou mecanismo equivalente verificável. **Funcional e arquitetural.** Tese 5.3, 5.7 e 5.11.
- **Rastreabilidade:** OE-02, OE-04; PROP-01, PROP-04, PROP-05, PROP-16; PG-05, PG-06; CONST-02, CONST-06, CONST-13; H1, H2, H4.
- **Responsável/justificativa/resultado:** ACSM, com CPS. Mantém coerência sistêmica sem impor atomicidade distribuída como única arquitetura. Esperam-se ciclo correlacionado, composição consistente e estado recuperável/explicável após falha.
- **Verificação/cenário/evidências/limites/Baseline:** Plug bem-sucedido e falhas em pontos intermediários; observar ciclo, outbox, perfil, read model, compensação/reconciliação e ausência de participação órfã. Baseline: ciclo transacional Plug/Unplug implementado e parcialmente verificado.

### REQ-PPU-003 — Participação operacional em Play

- **Norma/tipo/fonte:** Em Play, o CPS deve manter e compartilhar estado, capacidades e condições operacionais, tratar eventos locais dentro da autonomia e comunicar impactos sistêmicos à ACSM. **Científico e funcional.** Tese 5.7 e 5.11.
- **Rastreabilidade:** OE-01, OE-04; PROP-01, PROP-05, PROP-17, PROP-19; PG-05, PG-06; CONST-01, CONST-02, CONST-06; H1, H3, H5, H6.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Materializa operação distribuída. Esperam-se decisões locais e coordenação sistêmica distinguíveis.
- **Verificação/cenário/evidências/limites/Baseline:** Evento local e evento global durante Play; mensagens, decisões e atualização sistêmica. Baseline: gate de Play e read model existem; distribuição efetiva requer validação.

### REQ-PPU-004 — Evolution dentro de Play

- **Norma/tipo/fonte:** Durante Play/Evolution, mudanças confirmadas em características, parâmetros, funções, serviços ou capacidades devem atualizar as informações correspondentes e desencadear avaliação de impactos. Quando a mudança exigir adaptação lógica ou funcional, a autorreconfiguração deve ocorrer somente dentro dos limites de autonomia, governança e segurança operacional, atualizando dependências e visão sistêmica sem criar quarta fase. **Funcional e científico.** Tese 5.5.3, 5.7 e 5.11.
- **Rastreabilidade:** OE-04; PROP-01, PROP-08, PROP-16; PG-02, PG-05; CONST-02, CONST-04, CONST-13; H2, H4.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Distingue atualização informacional de adaptação/autorreconfiguração. Esperam-se histórico antes/depois, impacto avaliado, adaptação autorizada quando necessária e permanência semântica em Play.
- **Verificação/cenário/evidências/limites/Baseline:** Observar (a) mudança apenas informacional e (b) mudança que exija adaptação lógica/funcional; eventos, AAS, dependências, avaliação de impacto, política e resultado. Atuação física continua sujeita a gate separado. Baseline: fluxos Evolution experimentais e sem validação integral — necessidade de verificação/possível implementação futura.

### REQ-PPU-005 — Unplug e reintegração por novo Plug

- **Norma/tipo/fonte:** O Unplug deve: registrar a retirada temporária ou definitiva; encerrar ou transicionar o ciclo aplicável; atualizar estado, representação e composição da MS Federation; coordenar impactos; e preservar o histórico. A reintegração do mesmo ativo deve ocorrer por novo Plug e nova verificação. A substituição por outro ativo deve ser tratada como retirada e integração de identidade distinta, ainda que desempenhe função equivalente. **Funcional.** Tese 5.5.3 e 5.11.
- **Rastreabilidade:** OE-04; PROP-01, PROP-08, PROP-16, PROP-18; PG-02, PG-05; CONST-02, CONST-13; H2, H4.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Garante resultados observáveis separados: retirada registrada, ciclo encerrado/transicionado, histórico preservado e, se houver retorno, nova avaliação. Reintegração e substituição não são equivalentes.
- **Verificação/cenário/evidências/limites/Baseline:** Cenários distintos de retirada definitiva, retirada temporária seguida de novo Plug do mesmo ativo e substituição por outro; evidências de composição, ciclo, identidade, histórico e nova verificação. Não se presume mecanismo de correlação ainda inexistente; sua regra permanece pendente. Baseline: Unplug transacional existe; reintegração/correlação anterior não demonstradas.

## 7. REQ-SRV — Serviços e descoberta

### REQ-SRV-001 — Serviços em três níveis

- **Norma/tipo/fonte:** ACSM e CPS devem disponibilizar `Supporting`, `Basic` e `High-Level Services` coerentes com suas responsabilidades, por interfaces fracamente acopladas. **Arquitetural.** Tese 5.4.1 e 5.4.2; Quadros 8 e 9.
- **Rastreabilidade:** OE-02, OE-03; PROP-10, PROP-11, PROP-12; PG-01, PG-03; CONST-01, CONST-07; H1.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Separa suporte, ciclo e capacidades de alto nível. Esperam-se contratos e responsabilidades classificáveis.
- **Verificação/cenário/evidências/limites/Baseline:** Inspeção de catálogo e chamadas; contratos, endpoints e eventos. Analytics/aprendizagem/raciocínio não devem ser rotulados como serviços da Cognitive Layer. Baseline: diversos serviços identificados, classificação completa pendente.

### REQ-SRV-002 — Descoberta interoperável de capacidades e serviços

- **Norma/tipo/fonte:** A ACSM deve descobrir a partir da representação autorizada as capacidades, funções e serviços disponíveis e suas restrições, sem depender de integração point-to-point específica. **Funcional.** Tese 5.3, 5.6 e 5.11.
- **Rastreabilidade:** OE-04, OE-06; PROP-04, PROP-06, PROP-07, PROP-12; PG-03, PG-04; CONST-04, CONST-05; H1, H4.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Habilita integração dinâmica. Espera-se catálogo descoberto com origem e limites.
- **Verificação/cenário/evidências/limites/Baseline:** Descobrir capacidades dos três CPS; AAS, resultado e restrições. Baseline: extração implementada para formatos suportados, parcialmente verificada.

## 8. REQ-GOV — Autonomia e governança

### REQ-GOV-001 — Autonomia local governada

- **Norma/tipo/fonte:** Toda decisão ou ação deve respeitar nível de autonomia, política, permissão e limite aplicável. `ALLOW` deve liberar apenas a ação lógica coberta pela política; `HUMAN_APPROVAL` deve manter a ação e, quando aplicável, o ingresso em Play bloqueados até decisão humana válida; `DENY` deve impedir a ação e registrar o motivo. Decisão local do CPS, coordenação sistêmica da ACSM e intervenção humana devem permanecer distinguíveis. **Científico e funcional.** Tese 5.7 e 5.8.
- **Rastreabilidade:** OE-03, OE-04; PROP-02, PROP-05, PROP-09; PG-05, PG-06; CONST-01, CONST-06, CONST-11; H1, H6.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM e humano quando requerido). Preserva autonomia com autoridade explícita. Esperam-se ação lógica liberada, pendência bloqueada ou negação efetiva, com ator e nível decisório identificados.
- **Verificação/cenário/evidências/limites/Baseline:** Exercitar `ALLOW`, `HUMAN_APPROVAL` pendente/aprovado/rejeitado e `DENY`, incluindo tentativa de Play pendente; perfil, policy, decisão, ator e bloqueio. Recomendação cognitiva não autoriza ação, e autorização lógica não autoriza atuação física. Baseline: perfis e gates implementados, estado vivo não verificado.

### REQ-GOV-002 — Gate lógico separado do gate físico

- **Norma/tipo/fonte:** A autorização lógica de Play deve ser distinta da autorização para escrever ou comandar CLP; atuação física requer binding confirmado, segurança, governança e autorização explícita. **Arquitetural e qualidade.** Tese 5.7; Constitution.
- **Rastreabilidade:** OE-04, OE-09; PROP-05, PROP-09; PG-05, PG-06, PG-08; CONST-06, CONST-07, CONST-08; H6.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Evita que admissão implique comando físico. Espera-se Play lógico possível com escrita bloqueada.
- **Verificação/cenário/evidências/limites/Baseline:** Autorizar Play com adapter read-only; logs dos dois gates. Baseline: escrita desabilitada/pending para CPS-LAI-02/03 e bindings de comando pendentes no CPS-LAI-01.

## 9. REQ-MON — Monitoramento operacional

### REQ-MON-001 — Monitoramento e interpretação local

- **Norma/tipo/fonte:** Cada CPS deve coletar, contextualizar, manter e interpretar continuamente dados sobre estado, capacidades e condições locais, qualificando fonte, temporalidade e qualidade. **Funcional e científico.** Tese 5.4.2, 5.7 e 5.8.
- **Rastreabilidade:** OE-03, OE-04; PROP-02, PROP-05, PROP-17, PROP-19, PROP-20; PG-05; CONST-03, CONST-12; H2, H3, H5.
- **Responsável/justificativa/resultado:** CPS. Sustenta decisão local e atualidade. Esperam-se observações interpretáveis com freshness e proveniência.
- **Verificação/cenário/evidências/limites/Baseline:** Variar condição observável e medir propagação; dados, timestamps e interpretação. Baseline: MQTT/Mongo/read models existem, cobertura física desigual.

### REQ-MON-002 — Visão sistêmica atualizada

- **Norma/tipo/fonte:** A ACSM deve correlacionar informações dos CPS e manter visão rastreável da composição, disponibilidade, estados e capacidades da MS Federation sem apagar a proveniência local. **Funcional.** Tese 5.3, 5.7.
- **Rastreabilidade:** OE-02, OE-04; PROP-05, PROP-16, PROP-17, PROP-19, PROP-21; PG-05; CONST-03, CONST-07, CONST-13; H2, H3, H5.
- **Responsável/justificativa/resultado:** ACSM. Viabiliza coordenação global. Espera-se read model coerente e explicável.
- **Verificação/cenário/evidências/limites/Baseline:** Eventos concorrentes de dois CPS; read model e correlações. Baseline: read model implementado, ambiente vivo não consultado.

## 10. REQ-PER — Persistência e rastreabilidade

### REQ-PER-001 — Histórico do ciclo de vida

- **Norma/tipo/fonte:** O sistema deve persistir identidade, versões, configuração, capacidades, estados, eventos, transições, intervenções e alterações ao longo das participações PPU. **Funcional.** Tese 5.3 e 5.11.
- **Rastreabilidade:** OE-04, OE-09, OE-11; PROP-15, PROP-16, PROP-18; PG-09; CONST-03, CONST-12, CONST-13; H2, H4, H7.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Suporta auditoria e correlação histórica. Espera-se reconstrução temporal do ciclo.
- **Verificação/cenário/evidências/limites/Baseline:** Reconstruir Plug–Play–Unplug; eventos, ciclos, AAS e atores. Baseline: JSON, MongoDB e logs coexistem; reconciliação total não demonstrada.

### REQ-PER-002 — Proveniência e qualificação de evidências

- **Norma/tipo/fonte:** Dados operacionais devem registrar proveniência, distinguindo, em dimensões separadas quando aplicável, (a) origem real, simulada ou sintética e (b) temporalidade atual, histórica ou reexecutada. Evidências experimentais devem, como obrigação metodológica distinta, identificar protocolo, contexto, configuração e qualificação, separando implementação, funcionamento observado, atendimento a requisitos, melhoria comparativa e avaliação de hipóteses. **Qualidade e científico.** Tese 5.7; README/Constitution.
- **Rastreabilidade:** OE-09, OE-10, OE-11, OE-12; PROP-16, PROP-18; PG-06, PG-09; CONST-03, CONST-11, CONST-12, CONST-14, CONST-16; H2–H7.
- **Responsável/justificativa/resultado:** Compartilhada. Impede que natureza ou idade do dado e maturidade da evidência sejam confundidas. Esperam-se metadados operacionais completos e qualificação metodológica explícita da evidência usada.
- **Verificação/cenário/evidências/limites/Baseline:** Auditar amostras com combinações real/histórica, sintética/atual e reexecução; verificar metadados e vínculo ao protocolo. Documentação experimental, isoladamente, não é funcionalidade operacional. Baseline registra defaults, dados sintéticos e relatos históricos; nenhum é validação automática.

## 11. REQ-COG — Cognição e HCM

### REQ-COG-001 — HCM local soberana

- **Norma/tipo/fonte:** Cada CPS deve preservar HCM local com episódios de contexto, evidências, aprendizagem, raciocínio, recomendações, decisões, ações, feedback e efetividade, sob sua responsabilidade e soberania. **Científico, funcional e arquitetural.** Tese 5.4.2, 5.8 e 5.9.
- **Rastreabilidade:** OE-03, OE-05, OE-08; PROP-02, PROP-05, PROP-18, PROP-20; PG-01, PG-05, PG-09; CONST-01, CONST-11, CONST-13; H1, H7.
- **Responsável/justificativa/resultado:** CPS. Preserva experiência local além da telemetria. Espera-se episódio recuperável e vinculado ao ciclo.
- **Verificação/cenário/evidências/limites/Baseline:** Produzir e recuperar episódio local; registro, fonte, decisão e efeito. Baseline cita serviços cognitivos por CPS, mas HCM local efetiva e sua soberania não estão consolidadas — necessidade de análise/possível implementação.

### REQ-COG-002 — HCM sistêmica e correlação

- **Norma/tipo/fonte:** A ACSM deve preservar HCM sistêmica, correlacionando seus episódios com referências a episódios locais quando houver impacto global, sem exigir centralização integral do conhecimento. **Científico e funcional.** Tese 5.4.1 e 5.9.
- **Rastreabilidade:** OE-02, OE-05; PROP-05, PROP-14, PROP-16, PROP-20; PG-05, PG-07, PG-09; CONST-09, CONST-11, CONST-13; H1, H7.
- **Responsável/justificativa/resultado:** ACSM, com CPS. Fornece memória do sistema preservando origem. Espera-se correlação navegável local–sistêmica.
- **Verificação/cenário/evidências/limites/Baseline:** Evento multi-CPS; episódios, referências e proveniência. Baseline: HCM sistêmica implementada/parcialmente verificada; correlação ponta a ponta não validada.

### REQ-COG-003 — Fluxo bidirecional e reutilização

- **Norma/tipo/fonte:** Processos cognitivos locais e sistêmicos devem produzir conhecimento a partir de aprendizagem e raciocínio, preservá-lo na HCM, recuperá-lo diante de nova situação pertinente e reutilizá-lo como insumo explícito de novo raciocínio ou decisão. Conhecimento local relevante deve poder subsidiar análise sistêmica, e recomendações, decisões e avaliações sistêmicas devem poder retornar aos CPS de forma governada. **Científico e funcional.** Tese 5.2, 5.4.1, 5.8 e 5.9.
- **Rastreabilidade:** OE-05; PROP-02, PROP-05, PROP-08, PROP-20; PG-05, PG-06, PG-09; CONST-06, CONST-11; H6, H7.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Fecha o ciclo cognitivo sem centralizar controle. Esperam-se evidências distintas de produção, armazenamento, recuperação, reutilização em nova situação e posterior avaliação de efetividade.
- **Verificação/cenário/evidências/limites/Baseline:** Produzir conhecimento em situação inicial e apresentar situação cognitiva correlata; demonstrar consulta/recuperação, referência explícita ao conhecimento anterior no raciocínio/decisão, ação autorizada e avaliação de efeito. A HCM preserva e recupera; não substitui a Cognitive Layer que aprende e raciocina. Baseline menciona recuperação/recomendações, mas fluxo bidirecional e reutilização em CPS não demonstrados — validação/possível implementação futura.

### REQ-COG-004 — Separação das camadas cognitivas

- **Norma/tipo/fonte:** A Cognitive Layer deve produzir/reutilizar conhecimento; a Data & Knowledge Layer deve preservá-lo; a Services Layer deve registrar, recuperar, disponibilizar episódios e executar ações autorizadas. HCM não deve ser camada independente nem simples repositório de telemetria. **Arquitetural.** Tese 5.4 e 5.9.
- **Rastreabilidade:** OE-02, OE-03, OE-05; PROP-02, PROP-11, PROP-12, PROP-18, PROP-20; PG-03, PG-09; CONST-07, CONST-11; H7.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Evita confusão entre processamento, memória e execução. Esperam-se contratos e persistências atribuídos à camada correta.
- **Verificação/cenário/evidências/limites/Baseline:** Revisão arquitetural e trilha de episódio; módulos e chamadas. Baseline identifica cognição, HCM e serviços, mas a conformidade integral das camadas requer análise.

### REQ-COG-005 — Aprendizagem e raciocínio locais e sistêmicos

- **Norma/tipo/fonte:** A Cognitive Layer dos CPS deve poder analisar dados e contexto locais para produzir aprendizagem, raciocínio, predição ou decisão pertinente ao seu domínio; a Cognitive Layer da ACSM deve poder correlacionar informações e conhecimentos de múltiplos CPS para aprendizagem, raciocínio, predição ou decisão de impacto sistêmico. Os resultados devem registrar entradas, contexto, método/modelo, nível responsável, saída e limites de confiança/aplicabilidade, sem transferir à HCM a execução do processamento cognitivo. **Científico, funcional e arquitetural.** Tese 5.4.1, 5.4.2, 5.7, 5.8 e 5.9.
- **Rastreabilidade:** OE-02, OE-03, OE-05; PROP-02, PROP-05, PROP-17, PROP-20; PG-05, PG-09; CONST-01, CONST-03, CONST-11, CONST-12; H1, H6, H7.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM), com responsabilidades cognitivas distintas. O requisito complementa COG-001–004 porque memória, correlação e reutilização não especificavam de forma independente a observação do processamento de aprendizagem e raciocínio em ambos os níveis. Esperam-se resultados cognitivos locais e sistêmicos distinguíveis, explicáveis e aptos a originar episódios HCM.
- **Verificação/cenário/evidências/limites/Baseline:** Apresentar uma condição tratável localmente e outra que exija correlação multi-CPS; observar entradas, processamento, saída, decisão/encaminhamento e episódio produzido em cada nível. Resultado cognitivo não equivale a autorização operacional. Baseline: serviços cognitivos por CPS e consumer/analytics ACSM identificados, opt-in e parcialmente verificados; aprendizagem/raciocínio local e sistêmico integrados não foram validados.

## 12. REQ-DS — Data Space e integração federada

### REQ-DS-001 — Compartilhamento seletivo, federado e soberano

- **Norma/tipo/fonte:** Os proprietários devem manter responsabilidade e controle sobre os próprios dados, distinguir recursos publicados e não publicados e publicar seletivamente segundo identidade, finalidade, política e condições contratuais, sem exigir repositório central único. O acesso autorizado deve ser permitido dentro das condições contratadas; acesso sem autorização, a recurso não publicado ou fora dessas condições deve ser rejeitado e registrado. **Científico, funcional e arquitetural.** Tese 5.3 e 5.4.3.
- **Rastreabilidade:** OE-07, OE-08; PROP-04, PROP-13, PROP-14, PROP-21; PG-07; CONST-09, CONST-10, CONST-15; H1.
- **Responsável/justificativa/resultado:** Proprietário dos dados (CPS/ACSM) com Data Space. Materializa soberania e federação. Esperam-se recurso publicado acessível ao autorizado, recurso não publicado ausente da descoberta e acessos indevidos rejeitados.
- **Verificação/cenário/evidências/limites/Baseline:** Publicação e acesso seletivos manuais, tentativa autorizada, sem autorização, fora do contrato e a recurso não publicado; metadados, política, contrato, resposta e auditoria. Baseline: lógica local implementada; estado federado e Sidecar não verificados.

### REQ-DS-002 — Registro, descoberta, negociação, contrato e autorização

- **Norma/tipo/fonte:** O Data Space deve suportar registro e descoberta de participantes/recursos, ofertas, negociação, contratos, autorização e acesso governado, preservando identidades e evitando duplicidades. **Funcional e arquitetural.** Tese 5.3 e 5.4.3.
- **Rastreabilidade:** OE-07; PROP-04, PROP-07, PROP-13, PROP-14; PG-06, PG-07; CONST-09, CONST-10, CONST-18; H1.
- **Responsável/justificativa/resultado:** Data Space, com ACSM/CPS. Viabiliza colaboração governada. Espera-se contrato correlacionado ao recurso e acesso autorizado.
- **Verificação/cenário/evidências/limites/Baseline:** Experimento federado manual; catálogo, oferta, contrato e autorização. Não automatizar os experimentos atuais. Baseline: controle implementado/parcialmente verificado; ponta a ponta pendente.

### REQ-DS-003 — Separação dos planos e integração horizontal/vertical

- **Norma/tipo/fonte:** O modelo deve distinguir: (a) integração horizontal entre CPS, sistemas de manufatura e participantes do ecossistema; (b) integração vertical entre níveis do ativo/CPS, ACSM e aplicações corporativas; e (c) plano de controle, no qual transitam identidade, catálogo, metadados, ofertas e contratos, do plano de acesso, no qual dados protegidos são obtidos pelo endpoint autorizado/Sidecar. **Arquitetural.** Tese 5.3, 5.4.3 e Quadro 4.
- **Rastreabilidade:** OE-06, OE-07; PROP-10, PROP-14, PROP-21; PG-04, PG-07; CONST-09, CONST-10; H1.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM, Data Space e aplicação corporativa quando aplicável). Evita transporte indevido de dados pelo controle e torna observáveis as duas direções de integração. Esperam-se participantes, níveis, caminhos, tokens e recursos distinguíveis.
- **Verificação/cenário/evidências/limites/Baseline:** Cenário horizontal entre participantes e cenário vertical CPS–ACSM–MES/aplicação aplicável, inspecionando discovery/contrato e consumo por plano; logs sanitizados. O MES pode atuar como participante do cenário, mas seu comportamento Consumer não é considerado implementado. Baseline documenta separação, Sidecar externo parcial e consumo real não demonstrado.

## 13. REQ-QOS — Desempenho e qualidade das informações

### REQ-QOS-001 — Consistência e atualidade

- **Norma/tipo/fonte:** Informações operacionais e de ciclo devem permitir avaliar separadamente latência, freshness, disponibilidade, completude e consistência, mantendo fonte e estado de confirmação suficientes para detectar atrasos, perda de mensagens, indisponibilidade, conflitos e ausência de atualização. **Qualidade.** Tese 5.7, 5.10 e 5.11.
- **Rastreabilidade:** OE-09, OE-10, OE-11; PROP-05, PROP-16, PROP-17, PROP-19; PG-05; CONST-03, CONST-12; H2, H5.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Sustenta monitoramento confiável. Esperam-se dimensões calculáveis e condições adversas identificadas sem confundi-las entre si.
- **Verificação/cenário/evidências/limites/Baseline:** Observar operação nominal e injetar atraso, perda, indisponibilidade, conflito e ausência de atualização; timestamps, sequência, fonte e detecção. Eventos malsucedidos integram a avaliação. Critérios quantitativos dependem de protocolo previamente aprovado. Baseline possui freshness/modelos, sem avaliação experimental.

### REQ-QOS-002 — Mensuração de latência e tempos PPU

- **Norma/tipo/fonte:** Eventos, tentativas e transições bem-sucedidas ou malsucedidas devem registrar timestamps e correlações que permitam medir latência evento–atualização e duração de integração, retirada, substituição e reintegração, incluindo atrasos, timeouts, perdas e recuperação de falhas. **Qualidade e científico.** Tese objetivos, H3/H4 e 5.11.
- **Rastreabilidade:** OE-09, OE-11, OE-12; PROP-01, PROP-16, PROP-19; PG-02, PG-05; CONST-13, CONST-14, CONST-16; H3, H4.
- **Responsável/justificativa/resultado:** Compartilhada (CPS, ACSM). Torna hipóteses mensuráveis sem viés de sobrevivência. Espera-se trilha temporal completa por tentativa e ciclo, inclusive falhas.
- **Verificação/cenário/evidências/limites/Baseline:** Execuções nominal e adversa com relógios qualificados; eventos, falhas, protocolo e dados brutos. Comparações exigem referência e critérios previamente aprovados; sem limiares nesta etapa. Baseline: métricas experimentais ainda não consolidadas.

### REQ-QOS-003 — Disponibilidade, rastreabilidade e intervenção humana mensuráveis

- **Norma/tipo/fonte:** O sistema deve produzir evidências que permitam mensurar, sem agregar indevidamente, disponibilidade, freshness, completude e consistência das informações; cobertura de rastreabilidade; decisões por entidade; intervenções humanas exigidas/realizadas; e efeitos de atrasos, perdas, indisponibilidades, conflitos, ausência de atualização e tentativas malsucedidas. **Qualidade e científico.** Objetivos e hipóteses; tese 5.7–5.11.
- **Rastreabilidade:** OE-10, OE-11, OE-12; PROP-05, PROP-16, PROP-19, PROP-20; PG-05, PG-06, PG-09; CONST-11, CONST-13, CONST-14, CONST-16; H1, H5, H6, H7.
- **Responsável/justificativa/resultado:** Compartilhada. Apoia avaliação sem presumir confirmação. Esperam-se datasets auditáveis que preservem sucessos, falhas e denominadores por cenário.
- **Verificação/cenário/evidências/limites/Baseline:** Análise posterior de cenários comparativos aprovados, nominais e adversos, com relógios qualificados; logs, decisões humanas e episódios. Métricas, referências e critérios definitivos permanecem pendentes e devem ser previamente aprovados. Baseline tem mecanismos dispersos, sem conjunto experimental consolidado.

## 14. Restrições transversais

`Pre-Plug` é somente contexto anterior; Evolution integra Play; MS Federation e DS Federation são distintas; HCM não implica hierarquia de controle; recomendações não equivalem a autorização; Data Space é infraestrutura reutilizada; experimentos federados atuais permanecem manuais; nenhum requisito autoriza escrita física, alteração operacional ou afirma resultado experimental.
