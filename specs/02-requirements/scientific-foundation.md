# Fundamentos científicos do modelo PPU

**Status:** APPROVED — Researcher Approved  
**Versão documental:** 1.0  
**Etapa:** SDD-02 — Requirements  
**Data:** 2026-12-15  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade de aprovação:** RESEARCHER  
**Histórico:** SDD-02 e SDD-02.1 concluídas. A versão 1.0 foi formalmente aprovada pelo pesquisador em 2026-12-15 como referência científica e técnica para as próximas etapas do SDD. A aprovação não comprova implementação, verificação, validação experimental ou confirmação das hipóteses.  
**Próxima etapa:** SDD-03 — Functional Specifications (não iniciada).

## 1. Controle documental e fontes

Os documentos da SDD-01 (`specs/README.md`, Constitution e Prototype Baseline) estão formalmente `APPROVED — Researcher Approved`, versão 1.0, com aprovação efetiva em 2026-12-15. Este documento não altera esse status.

Fontes científicas primárias: `sources/01-objetivos-premissas-hipoteses.md`, `sources/02-capitulo-5-modelo-ppu.md` (seções 5.1–5.12 e Quadro 10) e `sources/03-quadro-4-propriedades.md`. Fontes complementares: `specs/README.md`, `specs/00-constitution/constitution.md` e `specs/01-architecture/prototype-baseline.md`. A tese prevalece na derivação científica; a Constitution restringe a realização arquitetural; a Baseline informa somente correspondência e lacunas da implementação existente.

## 2. Questão de pesquisa e objetivos

**Questão de pesquisa:** “Como automatizar o gerenciamento do ciclo de vida de sistemas de manufatura de processos discretos compostos por sistemas ciberfísicos autônomos?”

**OG-01 — Objetivo geral (redação original):**

Para responder a essa pergunta de pesquisa, esta tese tem como objetivo geral conceber e avaliar um modelo e uma arquitetura para suportar o autogerenciamento distribuído do ciclo de vida de sistemas de manufatura discretos compostos por CPS, abrangendo as fases do ciclo de vida Plug, Play e Unplug. 
Para alcançar esse objetivo, a proposta fundamenta-se no RAMI 4.0 e integra mecanismos de representação digital e interoperabilidade semântica baseados em AAS e ECLASS, uma infraestrutura federada para o compartilhamento governado e soberano de dados e mecanismos de memória cognitiva organizados em diferentes níveis do sistema. Essa integração busca apoiar os processos de aprendizagem, raciocínio, decisão e adaptação, contribuindo para o suporte a autonomia, a reconfigurabilidade, a rastreabilidade e a capacidade de evolução do sistema de manufatura.

| ID | Objetivo específico da tese |
| --- | --- |
| OE-01 | Conceber e especificar o modelo PPU para o autogerenciamento distribuído do ciclo de vida de sistemas de manufatura baseado em CPS, abrangendo as fases PPU; |
| OE-02 | Conceber e especificar as arquiteturas da Arquitetura de Controle de um Sistema de Manufatura (ACSM) para operacionalizar o autogerenciamento do ciclo de vida proposto; |
| OE-03 | Conceber e especificar a arquitetura do CPS cognitivo, enquadrada no RAMI 4.0 e associada a uma representação digital baseada em AAS e ECLASS; |
| OE-04 | Conceber e implementar mecanismos para a integração, operação, evolução, retirada e eventual reintegração dos CPS ao sistema de manufatura ao longo das fases PPU; |
| OE-05 | Conceber e implementar uma memória cognitiva hierárquica, distribuída entre os níveis local dos CPS e sistêmico da ACSM, capaz de registrar, organizar, correlacionar e recuperar conhecimentos e experiências produzidos pelos processos de Analytics, aprendizagem e raciocínio, pelas decisões humanas e pela avaliação de seus efeitos ao longo do ciclo de vida PPU; |
| OE-06 | Conceber e implementar mecanismos de interoperabilidade sintática, estrutural e semântica baseados em interfaces padronizadas, AAS e ECLASS; |
| OE-07 | Integrar ao modelo uma infraestrutura federada e distribuída para o armazenamento, compartilhamento e acesso governado e soberano aos dados; |
| OE-08 | Especificar e implementar um protótipo funcional que instancie os principais componentes e mecanismos do modelo PPU e de suas arquiteturas, permitindo demonstrar o autogerenciamento do ciclo de vida distribuído em um cenário controlado de manufatura discreta; |
| OE-09 | Verificar o funcionamento do protótipo e sua conformidade com os requisitos funcionais e arquiteturais especificados para o modelo PPU; |
| OE-10 | Avaliar o modelo PPU quanto à sua capacidade de atender aos requisitos científicos, funcionais e arquiteturais estabelecidos para o autogerenciamento distribuído do ciclo de vida; |
| OE-11 | Avaliar experimentalmente a instanciação da arquitetura com base em métricas relacionadas ao funcionamento das fases PPU, à atualização dos estados, à rastreabilidade, ao desempenho e à coordenação entre CPS e ACSM; |
| OE-12 | Validar a adequação do modelo PPU ao problema de pesquisa com base no atendimento aos requisitos, nos resultados experimentais e na análise das hipóteses formuladas. |

## 3. Premissas e hipóteses

Os identificadores `PRE-01`–`PRE-06` correspondem às premissas P1–P6 da tese e não se confundem com `PROP-01`–`PROP-21`.

| ID | Premissa da tese |
| --- | --- |
| PRE-01 (P1) | O gerenciamento do ciclo de vida de sistemas de manufatura é frequentemente realizado por meio de processos parcialmente manuais e pouco integrados, resultando em elevada latência na atualização das informações, inconsistências nos registros dos ativos e limitada visibilidade sobre o estado operacional do sistema de manufatura. |
| PRE-02 (P2) | A evolução dos sistemas de manufatura em direção a ambientes compostos por CPS, distribuídos e interoperáveis exige mecanismos de gerenciamento capazes de suportar adaptação contínua, coordenação descentralizada e reconfiguração dinâmica dos recursos produtivos. |
| PRE-03 (P3) | A literatura e a prática industrial ainda não apresentam, de forma consolidada, modelos computacionais capazes de realizar o autogerenciamento distribuído do ciclo de vida de sistemas de manufatura no chão de fábrica, mantendo informações continuamente atualizadas sobre os estados operacional, lógico e físico dos ativos industriais heterogêneos ao longo de suas diferentes fases de integração, operação, manutenção, evolução e substituição. |
| PRE-04 (P4) | A integração entre arquiteturas orientadas a serviços, CPS, AAS e ECLASS fornece mecanismos tecnológicos capazes de suportar a automação das atividades de gerenciamento do ciclo de vida por meio da captura, representação, compartilhamento e atualização contínua das informações provenientes do ambiente operacional. |
| PRE-05 (P5) | O autogerenciamento de sistemas de manufatura distribuídos requer mecanismos de interoperabilidade e compartilhamento governado de dados que permitam a troca confiável e soberana de informações entre CPS, sistemas de controle e demais participantes, preservando a autonomia dos diferentes componentes do sistema. |
| PRE-06 (P6) | A evolução de sistemas de manufatura em direção a maiores níveis de autonomia e cognição requer mecanismos capazes de registrar e reutilizar conhecimentos e experiências produzidos pelos processos de aprendizagem, raciocínio, decisão e feedback, permitindo que informações sobre decisões anteriores e seus resultados contribuam para futuras ações de adaptação e autogerenciamento. |

| ID | Hipótese da tese — não confirmada nesta etapa |
| --- | --- |
| H1 (Hipótese Geral) | Um modelo arquitetural baseado em CPS cognitivos, com níveis de autonomia e governança, interoperabilidade padronizada, mecanismos distribuídos de compartilhamento e soberania de dados permite o autogerenciamento distribuído do ciclo de vida de sistemas de manufatura. |
| H2 | O autogerenciamento baseado em CPS reduz a ocorrência de inconsistências e desatualizações nos registros do estado operacional dos ativos quando comparado às abordagens convencionais de gerenciamento. |
| H3 | O tempo necessário para atualizar as informações sobre o estado operacional dos ativos é significativamente menor em um modelo de autogerenciamento distribuído do que em processos convencionais dependentes de intervenção humana e centralizados. |
| H4 | Sistemas de manufatura suportados por mecanismos de autogerenciamento distribuído reduzem o tempo necessário para realizar a integração, remoção, substituição e reintegração de ativos industriais ao longo de seu ciclo de vida. |
| H5 | O autogerenciamento distribuído do ciclo de vida aumenta a disponibilidade e a atualidade das informações operacionais necessárias ao monitoramento em tempo real de um sistema de manufatura. |
| H6 | A distribuição das capacidades de decisão entre CPS e ACSM permite reduzir a necessidade de intervenções humanas nas atividades de gerenciamento do ciclo de vida do sistema de manufatura. |
| H7 | A utilização de mecanismos de memória cognitiva entre os níveis local dos CPS e sistêmico da ACSM aumenta a rastreabilidade das decisões e permite reutilizar conhecimentos e experiências resultantes de ações anteriores para apoiar processos de aprendizagem, raciocínio, decisão e adaptação ao longo do ciclo de vida do sistema de manufatura. |

## 4. Propriedades relevantes — Quadro 4

| ID | Referência original | Propriedade e significado preservado |
| --- | --- | --- |
| PROP-01 | P1 | Gerenciamento explícito do ciclo de vida PPU: integrar, participar/modificar e desconectar CPS de modo autônomo e transparente ao funcionamento global. |
| PROP-02 | P2 | CPS cognitivos: comunicação, algum grau de inteligência e autonomia. |
| PROP-03 | P3 | Baseado em padrões abertos e modelos de referência, incluindo RAMI 4.0. |
| PROP-04 | P4 | Integração federada e dinâmica de CPS heterogêneos. |
| PROP-05 | P5 | Autogerenciamento operacional: monitorar, interpretar, decidir e adaptar de forma distribuída e governada. |
| PROP-06 | P6 | Interoperabilidade semântica sem distorção de significado no contexto. |
| PROP-07 | P7 | Descoberta automática de funções, serviços, recursos e capacidades. |
| PROP-08 | P8 | Autorreconfiguração da arquitetura e atualização dos CPS e demais entidades. |
| PROP-09 | P9 | Arquitetura de controle descentralizada, bottom-up e apta a brownfield. |
| PROP-10 | P10 | Integração desacoplada e escalável por interfaces e comunicação orientada a serviços/eventos. |
| PROP-11 | P11 | Modularidade para combinar, substituir e reorganizar módulos. |
| PROP-12 | P12 | Orientação a serviços para disponibilizar e consumir funcionalidades. |
| PROP-13 | P13 | Ecossistema aberto para colaboração interna e externa. |
| PROP-14 | P14 | Armazenamento e compartilhamento federado e distribuído, reduzindo centralização, latência e pontos únicos de falha. |
| PROP-15 | P15 | AAS como representação digital padronizada da identidade, características, capacidades, interfaces, estado e histórico. |
| PROP-16 | P16 | Rastreabilidade do ciclo de vida: identidade, configuração, capacidades, estados, eventos e modificações. |
| PROP-17 | P17 | Monitoramento distribuído pelos CPS com compartilhamento coordenado. |
| PROP-18 | P18 | Histórico operacional de estados, desempenho, falhas, intervenções e alterações. |
| PROP-19 | P19 | Monitoramento em tempo real com informações continuamente atualizadas. |
| PROP-20 | P20 | Analytics operacional para extrair conhecimento dos dados. |
| PROP-21 | P21 | Integração horizontal e vertical entre CPS, manufatura e aplicações corporativas. |

## 5. Propriedades gerais consolidadas — Quadro 10

As 21 propriedades relevantes do Quadro 4 constituem o conjunto analítico de características do estado da arte. As nove propriedades gerais abaixo são a consolidação arquitetural adotada pelo modelo PPU no Quadro 10; não são uma renumeração nem um subconjunto identificado como P1–P9.

| ID | Propriedade geral | Aplicação original no modelo PPU |
| --- | --- | --- |
| PG-01 | Autocontenção (`Self-contained`) | Cada CPS encapsula suas funcionalidades, dados, serviços, capacidades e mecanismos locais, favorecendo sua atuação como entidade relativamente independente e sua integração ao sistema de manufatura (Tharumarajah, 2003; Napoleone; Macchi; Pozzetti, 2020; Marques et al., 2025). |
| PG-02 | Modularidade e Plug and Play | Os CPS são concebidos como módulos que podem ser integrados, operados, modificados e retirados dinamicamente, reduzindo o impacto das mudanças sobre os demais participantes do sistema (Tharumarajah, 2003; Napoleone; Macchi; Pozzetti, 2020). |
| PG-03 | Orientação a serviços | ACSM e CPS disponibilizam e consomem funcionalidades por meio de serviços fracamente acoplados, favorecendo composição, reutilização e integração distribuída (Behrendt et al., 2023; Albagachiev et al., 2025; Neumann et al., 2026). |
| PG-04 | Arquitetura aberta e interoperabilidade semântica | APIs, protocolos e padrões abertos são utilizados para abstrair particularidades tecnológicas e viabilizar a integração entre CPS, ACSM e sistemas externos. O AAS estrutura a representação digital dos CPS, enquanto o ECLASS fornece a base semântica para a interpretação compartilhada de suas propriedades e capacidades (Albagachiev et al., 2025; Knezevic, 2025; Nampalli, 2025). |
| PG-05 | Autonomia, inteligência e autogerenciamento distribuído | CPS e ACSM incorporam diferentes níveis de autonomia e inteligência para monitorar, registrar, interpretar e atualizar estados e eventos relacionados às fases PPU, bem como aprender, raciocinar e atuar sobre as mudanças identificadas. Os CPS tratam eventos locais, enquanto a ACSM coordena aqueles com impacto sistêmico, respeitando os limites estabelecidos pela governança (Ali et al., 2024; El Kalach et al., 2025; Hu; Yao; Qiao, 2026). |
| PG-06 | Atuação orientada pela governança (`Governance-aware`) | Políticas e regras estabelecem direitos de acesso, responsabilidades e limites para utilização dos dados, serviços e execução de ações autônomas pelos diferentes participantes (Canciglieri et al., 2025; Nampalli, 2025a). |
| PG-07 | Soberania e compartilhamento federado dos dados | Os participantes mantêm controle sobre seus próprios dados e os disponibilizam segundo políticas de acesso e governança, evitando a necessidade de centralização das informações em um único repositório (Bacco et al., 2024; Kumar et al., 2025; Spanhol et al., 2026). |
| PG-08 | Integração brownfield | A heterogeneidade tecnológica dos ativos é encapsulada pelos wrappers dos CPS e abstraída por meio de interfaces padronizadas, favorecendo a integração de equipamentos e sistemas legados (Eichenseer; Winkler, 2024; Albus et al., 2025). |
| PG-09 | Memória cognitiva hierárquica (HCM) | Os episódios cognitivos produzidos pelos CPS e pela ACSM são preservados e correlacionados entre os níveis local e sistêmico, relacionando contexto, evidências, aprendizagens, raciocínios, recomendações, decisões, ações, feedback e avaliações de efetividade associados às atividades e transições das fases PPU (Iarovyi et al., 2016; Ménager; Choi, 2016). |

## 6. Delimitação e responsabilidades científicas

O PPU aplica-se a sistemas de manufatura discreta com CPS heterogêneos, distribuídos e conectados. Abrange atividades do ciclo de vida passíveis de automação, atuação autônoma ou suporte computacional: integração lógica, interoperabilidade, monitoramento, evolução, reconfiguração, manutenção lógica, retirada e reintegração. Recursos econômicos, intervenções predominantemente físicas e planejamento, `scheduling`, sequenciamento, definição ou execução dos planos e controle da produção estão fora do escopo. O PPU fornece informações atualizadas a sistemas próprios dessas funções.

- **CPS / Shop Floor:** entidade agêntica, autônoma, autocontida e colaborativa; integra o ativo físico, mantém identidade, estados, capacidades, dados, serviços e HCM local; monitora, interpreta, aprende, decide e atua localmente dentro da governança; comunica eventos de impacto sistêmico.
- **ACSM:** mantém visão sistêmica da composição e dos estados da **MS Federation**, coordena eventos PPU com impacto global, oferece rastreabilidade, descoberta e HCM sistêmica e atua como interface com outros sistemas sem absorver a autonomia dos CPS.
- **Data Space:** infraestrutura reutilizada para identidade, catálogo, descoberta, contratos, políticas, autorização e compartilhamento federado, governado e soberano. Não é nova arquitetura desenvolvida pela tese.

**MS Federation** é a composição dinâmica dos CPS de um sistema de manufatura. **DS Federation** é o ecossistema federado no qual diferentes sistemas, aplicações e participantes descobrem e compartilham recursos governados. Uma não deve ser usada como sinônimo da outra.

## 7. RAMI 4.0, AAS e semântica

O RAMI 4.0 é referência, não extensão do modelo: (a) `Layers` posiciona ativo, integração, comunicação, informação, funções e negócio; (b) `Hierarchy Levels` distribui CPS no nível local/Station, ACSM nos níveis sistêmicos/Work Centers–Enterprise e Data Space transversalmente; (c) `Life Cycle & Value Stream` situa PPU na dimensão `Instance`.

A AAS estrutura identidade, características, interfaces, funções, capacidades, serviços, estados e parâmetros. ECLASS fornece referências semânticas verificadas para interpretação compartilhada. A descrição informa **o que** o CPS é e pode oferecer; a operacionalização ocorre nas camadas funcionais. Não se presume enriquecimento semântico indiscriminado, compreensão universal nem criação de IRDIs.

## 8. Autogerenciamento distribuído

O autogerenciamento resulta da distribuição governada de monitoramento, interpretação, memória, decisão e atuação. O CPS trata condições locais e mantém sua representação; a ACSM correlaciona informações, mantém a visão sistêmica e coordena impactos globais. Eventos relevantes fluem entre níveis por interfaces e serviços padronizados. Isso difere de automação centralizada: a ACSM não substitui controlador, lógica local ou autoridade física, e a participação humana permanece quando exigida pela governança.

## 9. HCM

A HCM organiza episódios cognitivos que relacionam contexto, evidências, aprendizagens, raciocínios, recomendações, decisões, contribuições humanas, ações, feedback e avaliação de efetividade. A HCM local permanece sob responsabilidade e soberania do CPS; a HCM sistêmica correlaciona episódios locais e próprios da ACSM. O fluxo é bidirecional e governado, permitindo recuperação e reutilização sem centralizar necessariamente os dados.

A hierarquia é de organização e consolidação do conhecimento, não hierarquia de controle. A HCM não é simples telemetria ou histórico operacional e não constitui camada independente: a **Cognitive Layer** produz e reutiliza conhecimento; a **Data & Knowledge Layer** preserva dados, conhecimentos e episódios; a **Services Layer** registra, recupera, disponibiliza episódios e operacionaliza ações autorizadas.

## 10. Funcionamento PPU

- **Pre-Plug:** contexto de especificação e preparação anterior à participação; não é fase gerenciada.
- **Plug:** identifica o CPS, resolve sua AAS, descobre capacidades/serviços, avalia compatibilidade, aplica governança e atualiza a MS Federation.
- **Play/Evolution:** o CPS participa operacionalmente, monitora e compartilha estado; mudanças de parâmetros, características, funções, serviços ou capacidades constituem Evolution dentro de Play e atualizam representação, dependências e visão sistêmica.
- **Unplug:** retirada temporária ou definitiva, com atualização de estado, AAS e composição, coordenação dos impactos e preservação dos registros.
- **Reintegração:** ocorre por novo Plug, com nova verificação e correlação com participações anteriores.

Existem somente três fases: Plug, Play e Unplug. Evolution não é uma quarta fase.
