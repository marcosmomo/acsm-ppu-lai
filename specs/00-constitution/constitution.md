# Constitution da arquitetura ACSM-PPU-LAI

**Classificação:** APPROVED — Researcher Approved  
**Versão documental:** 1.0  
**Data:** 2026-12-15  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade de aprovação:** RESEARCHER  
**Escopo:** princípios para evolução, documentação, verificação e validação do protótipo brownfield

**Histórico:** SDD-01 e SDD-01.1 concluídas. A versão 1.0 foi formalmente aprovada pelo pesquisador em 2026-12-15. A aprovação estabelece os 18 princípios como referência arquitetural inicial, mas não constitui validação experimental das funcionalidades.

Esta proposta orienta a arquitetura de controle orientada por dados associada à questão: **“Como automatizar o gerenciamento do ciclo de vida de sistemas de manufatura de processos discretos compostos por sistemas ciberfísicos autônomos?”** Ela não amplia o escopo científico, não afirma que o protótipo foi originalmente desenvolvido com SDD e não substitui a metodologia científica da tese.

## CONST-01 — Autonomia dos CPS

**Definição.** Preservar a autonomia dos sistemas ciberfísicos e suas responsabilidades locais.  
**Justificativa.** A arquitetura gerencia a composição sistêmica sem absorver decisões e controles próprios de cada CPS.  
**Implicação prática.** Integrações devem respeitar interfaces publicadas, estado local e limites operacionais; a ACSM não deve se tornar substituta do controlador ou da lógica autônoma local.

## CONST-02 — Gerenciamento do ciclo de vida

**Definição.** Tratar Plug, Play e Unplug como fases do gerenciamento do ciclo de vida PPU. `Stop`, `Maintenance` e `Return` são operações ou estados associados, não uma quarta fase denominada Evolution.  
**Justificativa.** Mantém o fluxo aderente ao objeto científico definido.  
**Implicação prática.** Modelos, APIs, eventos e experimentos devem rastrear Plug, Play e Unplug; Evolution não deve ser acrescentada como fase do fluxo PPU.

## CONST-03 — Arquitetura orientada por dados

**Definição.** Utilizar dados, informações e conhecimento para apoiar o gerenciamento do sistema de manufatura.  
**Justificativa.** A decisão sistêmica depende de observações estruturadas e contextualizadas.  
**Implicação prática.** Dados devem ter contrato, contexto, qualidade, temporalidade e proveniência suficientes para seu uso; inferências não devem ser apresentadas como medições.

## CONST-04 — Representação digital

**Definição.** Preservar as Asset Administration Shells (AAS) como representação digital estruturada dos CPS.  
**Justificativa.** As AAS concentram identidade, capacidades, serviços, interfaces e metadados necessários à integração.  
**Implicação prática.** A resolução de uma AAS operacional deve usar catálogo autorizado, versão/revisão e integridade verificável, mantendo candidatas e histórico separados da AAS oficial ativa.

## CONST-05 — Interoperabilidade semântica

**Definição.** Utilizar ECLASS e referências semânticas verificadas quando contribuírem efetivamente para o gerenciamento. Não inventar IRDIs nem impor enriquecimento semântico sem aplicação concreta.  
**Justificativa.** Semântica não verificada cria falsa interoperabilidade.  
**Implicação prática.** Referências devem indicar fonte, versão e status de verificação; valores pendentes permanecem explicitamente pendentes.

## CONST-06 — Governança seletiva

**Definição.** Preservar políticas, permissões, restrições e mecanismos de aprovação humana existentes. Informações semânticas ou cognitivas não podem contornar a governança.  
**Justificativa.** Recomendações e descrições não equivalem a autorização operacional.  
**Implicação prática.** Toda ação governável deve passar pelo perfil e decisão aplicáveis (`ALLOW`, `HUMAN_APPROVAL` ou `DENY`) e manter evidência da decisão.

## CONST-07 — Separação de responsabilidades

**Definição.** Distinguir gerenciamento sistêmico pela ACSM, autonomia dos CPS e controle físico executado pelos CLPs.  
**Justificativa.** A separação reduz ambiguidade de autoridade e risco operacional.  
**Implicação prática.** Estados da ACSM, estados lógicos do CPS e estados físicos do CLP devem ter nomes, fontes e transições identificáveis, sem inferência automática de equivalência.

## CONST-08 — Segurança operacional

**Definição.** Distinguir a autorização lógica para ingresso ou permanência na fase Play da autorização específica para atuação física nos CLPs. Manter adapters OPC UA em `READ_ONLY` por padrão e não executar comandos físicos, alterações de parâmetros ou escrita sem autorização explícita e condições adequadas de segurança.  
**Justificativa.** A aprovação de Play autoriza uma transição no gerenciamento sistêmico, mas não constitui, por si, permissão para escrever no CLP; integração incompleta ou interpretação incorreta de tags pode produzir risco físico.  
**Implicação prática.** O gate lógico de Play e o gate de atuação física devem ser verificáveis separadamente. Escrita deve permanecer desabilitada até existir binding confirmado, análise de segurança, autorização física explícita, governança aplicável e procedimento experimental aprovado.

## CONST-09 — Compartilhamento federado

**Definição.** Preservar a separação entre o plano de controle do Data Space e o plano de acesso aos dados pelo Sidecar. Dados operacionais não devem ser transportados pelo plano de controle.  
**Justificativa.** Catálogo, negociação e contrato têm função distinta do acesso ao recurso protegido.  
**Implicação prática.** O plano de controle troca metadados, ofertas e contratos; o consumidor acessa o recurso pelo endpoint autorizado do Sidecar.

## CONST-10 — Identidade e contratos

**Definição.** Preservar identidades federadas, Asset IDs, recursos publicados, contratos e condições de uso, evitando duplicidades, republicações desnecessárias e alterações retroativas não autorizadas.  
**Justificativa.** Identidade estável é necessária para correlação e auditabilidade federada.  
**Implicação prática.** Publicação deve reconciliar registros existentes e exigir aprovação para mudanças de identidade, recurso, política ou contrato.

## CONST-11 — Conhecimento cognitivo

**Definição.** Preservar a rastreabilidade da origem do conhecimento, evidências, recomendações, decisões, contribuições humanas e resultados observados; distinguir conhecimento declarado, inferido e experimentalmente validado, bem como recomendação cognitiva e autorização operacional.  
**Justificativa.** Conhecimento sem proveniência não sustenta decisão ou conclusão científica, e uma recomendação não possui autoridade operacional própria.  
**Implicação prática.** Registros HCM e cognitivos devem manter IDs, timestamps, fonte, modelo, correlações, decisão humana e qualificação da evidência. A necessidade de aprovação humana deve ser determinada pela política de governança seletiva aplicável à ação, e não pela mera existência de uma recomendação.

## CONST-12 — Proveniência dos dados

**Definição.** Distinguir dados reais, simulados, sintéticos, históricos e reexecuções experimentais. Dados sintéticos não podem ser apresentados como resultados de produção real.  
**Justificativa.** A natureza do dado condiciona a validade da interpretação.  
**Implicação prática.** Datasets, mensagens, gráficos e evidências devem declarar origem e contexto de geração ou reprodução.

## CONST-13 — Rastreabilidade

**Definição.** Relacionar requisitos, especificações, componentes implementados, testes, experimentos e evidências.  
**Justificativa.** A relação permite avaliar cobertura, impacto e lacunas.  
**Implicação prática.** Identificadores permanentes e referências de arquivo, versão e evidência devem acompanhar cada comportamento especificado.

## CONST-14 — Reprodutibilidade

**Definição.** Documentar versões, configurações, pré-condições, procedimentos, resultados e limitações dos experimentos.  
**Justificativa.** Resultado não reproduzível tem utilidade científica limitada.  
**Implicação prática.** Cada experimento deve possuir protocolo aprovado, ambiente identificável, dados preservados e registro de desvios.

## CONST-15 — Proteção de dados e credenciais

**Definição.** Não registrar tokens, senhas, segredos ou credenciais em documentos, evidências públicas ou Git.  
**Justificativa.** A exposição compromete segurança e integridade experimental.  
**Implicação prática.** Usar variáveis de ambiente e armazenamento protegido; documentos devem conter somente nomes de variáveis e exemplos não sensíveis.

## CONST-16 — Validação experimental

**Definição.** Distinguir funcionalidades implementadas, verificadas tecnicamente e validadas experimentalmente. Permitir a incorporação de evidências experimentais anteriores à adoção do SDD quando identificadas, contextualizadas e avaliadas pelo pesquisador; para novos experimentos, definir previamente protocolos e critérios de aceitação.  
**Justificativa.** Código ou teste automatizado não comprova operação física no LAI, mas a adoção posterior do SDD não invalida evidências experimentais históricas qualificáveis. Evidência retrospectiva possui condições de rastreabilidade diferentes da evidência produzida prospectivamente sob protocolo aprovado.  
**Implicação prática.** Relatórios e matrizes devem manter estados independentes, identificar evidências retrospectivas e suas lacunas de recuperação, e distingui-las de experimentos posteriores executados conforme protocolos e critérios previamente aprovados. A promoção para `VALIDATED` exige avaliação explícita do pesquisador e evidência experimental correspondente.

## CONST-17 — Controle de alterações

**Definição.** Não alterar funcionalidades existentes sem necessidade justificada, especificação correspondente e aprovação do pesquisador; priorizar soluções mínimas que contribuam para o objetivo científico.  
**Justificativa.** Mudança não controlada reduz estabilidade e rastreabilidade do protótipo.  
**Implicação prática.** Toda alteração planejada deve registrar motivação, impacto, compatibilidade, aprovação e evidências; correção emergencial deve ser regularizada documentalmente.

## CONST-18 — Execução dos experimentos federados

**Definição.** Preservar a decisão metodológica do pesquisador de executar manualmente os próximos experimentos de publicação, descoberta, negociação, contratação e consumo federado para obter evidências e capturas destinadas à tese. Essa decisão não constitui proibição arquitetural permanente de automatização.  
**Justificativa.** A execução manual controlada integra o procedimento atual de coleta de evidências; em outro contexto, automação governada pode ser compatível com a arquitetura.  
**Implicação prática.** Nos próximos experimentos federados, agentes, scripts e rotinas não devem disparar ou encadear essas operações sem autorização explícita. Automação futura permanece possível, mas exige decisão do pesquisador, especificação, governança, segurança e validação próprias.

## Aprovação e alteração

Esta Constitution rege novas implementações a partir da aprovação formal de sua versão 1.0 pelo pesquisador. Identificadores `CONST-nn` são permanentes. Revisões devem preservar histórico, justificar mudanças e indicar princípios e especificações impactados. A aprovação deste documento não constitui validação experimental das funcionalidades.
