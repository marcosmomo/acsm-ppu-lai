1.1	OBJETIVO GERAL

Para responder a essa pergunta de pesquisa, esta tese tem como objetivo geral conceber e avaliar um modelo e uma arquitetura para suportar o autogerenciamento distribuído do ciclo de vida de sistemas de manufatura discretos compostos por CPS, abrangendo as fases do ciclo de vida Plug, Play e Unplug. 
Para alcançar esse objetivo, a proposta fundamenta-se no RAMI 4.0 e integra mecanismos de representação digital e interoperabilidade semântica baseados em AAS e ECLASS, uma infraestrutura federada para o compartilhamento governado e soberano de dados e mecanismos de memória cognitiva organizados em diferentes níveis do sistema. Essa integração busca apoiar os processos de aprendizagem, raciocínio, decisão e adaptação, contribuindo para o suporte a autonomia, a reconfigurabilidade, a rastreabilidade e a capacidade de evolução do sistema de manufatura.

1.2	OBJETIVOS ESPECÍFICOS

Para se atingir o objetivo geral, são definidos os seguintes objetivos específicos:
1.	Conceber e especificar o modelo PPU para o autogerenciamento distribuído do ciclo de vida de sistemas de manufatura baseado em CPS, abrangendo as fases PPU;
2.	Conceber e especificar as arquiteturas da Arquitetura de Controle de um Sistema de Manufatura (ACSM) para operacionalizar o autogerenciamento do ciclo de vida proposto;
3.	Conceber e especificar a arquitetura do CPS cognitivo, enquadrada no RAMI 4.0 e associada a uma representação digital baseada em AAS e ECLASS;
4.	Conceber e implementar mecanismos para a integração, operação, evolução, retirada e eventual reintegração dos CPS ao sistema de manufatura ao longo das fases PPU;
5.	Conceber e implementar uma memória cognitiva hierárquica, distribuída entre os níveis local dos CPS e sistêmico da ACSM, capaz de registrar, organizar, correlacionar e recuperar conhecimentos e experiências produzidos pelos processos de Analytics, aprendizagem e raciocínio, pelas decisões humanas e pela avaliação de seus efeitos ao longo do ciclo de vida PPU;
6.	Conceber e implementar mecanismos de interoperabilidade sintática, estrutural e semântica baseados em interfaces padronizadas, AAS e ECLASS;
7.	Integrar ao modelo uma infraestrutura federada e distribuída para o armazenamento, compartilhamento e acesso governado e soberano aos dados;
8.	Especificar e implementar um protótipo funcional que instancie os principais componentes e mecanismos do modelo PPU e de suas arquiteturas, permitindo demonstrar o autogerenciamento do ciclo de vida distribuído em um cenário controlado de manufatura discreta; 
9.	Verificar o funcionamento do protótipo e sua conformidade com os requisitos funcionais e arquiteturais especificados para o modelo PPU;
10.	Avaliar o modelo PPU quanto à sua capacidade de atender aos requisitos científicos, funcionais e arquiteturais estabelecidos para o autogerenciamento distribuído do ciclo de vida;
11.	Avaliar experimentalmente a instanciação da arquitetura com base em métricas relacionadas ao funcionamento das fases PPU, à atualização dos estados, à rastreabilidade, ao desempenho e à coordenação entre CPS e ACSM;
12.	Validar a adequação do modelo PPU ao problema de pesquisa com base no atendimento aos requisitos, nos resultados experimentais e na análise das hipóteses formuladas.

1.3	PREMISSAS DE PESQUISA

•	P1: O gerenciamento do ciclo de vida de sistemas de manufatura é frequentemente realizado por meio de processos parcialmente manuais e pouco integrados, resultando em elevada latência na atualização das informações, inconsistências nos registros dos ativos e limitada visibilidade sobre o estado operacional do sistema de manufatura.
•	P2: A evolução dos sistemas de manufatura em direção a ambientes compostos por CPS, distribuídos e interoperáveis exige mecanismos de gerenciamento capazes de suportar adaptação contínua, coordenação descentralizada e reconfiguração dinâmica dos recursos produtivos.
•	P3: A literatura e a prática industrial ainda não apresentam, de forma consolidada, modelos computacionais capazes de realizar o autogerenciamento distribuído do ciclo de vida de sistemas de manufatura no chão de fábrica, mantendo informações continuamente atualizadas sobre os estados operacional, lógico e físico dos ativos industriais heterogêneos ao longo de suas diferentes fases de integração, operação, manutenção, evolução e substituição.
•	P4: A integração entre arquiteturas orientadas a serviços, CPS, AAS e ECLASS fornece mecanismos tecnológicos capazes de suportar a automação das atividades de gerenciamento do ciclo de vida por meio da captura, representação, compartilhamento e atualização contínua das informações provenientes do ambiente operacional.
•	P5: O autogerenciamento de sistemas de manufatura distribuídos requer mecanismos de interoperabilidade e compartilhamento governado de dados que permitam a troca confiável e soberana de informações entre CPS, sistemas de controle e demais participantes, preservando a autonomia dos diferentes componentes do sistema.
•	P6: A evolução de sistemas de manufatura em direção a maiores níveis de autonomia e cognição requer mecanismos capazes de registrar e reutilizar conhecimentos e experiências produzidos pelos processos de aprendizagem, raciocínio, decisão e feedback, permitindo que informações sobre decisões anteriores e seus resultados contribuam para futuras ações de adaptação e autogerenciamento.

1.4	HIPÓTESES DE PESQUISA

•	H1 (Hipótese Geral): Um modelo arquitetural baseado em CPS cognitivos, com níveis de autonomia e governança, interoperabilidade padronizada, mecanismos distribuídos de compartilhamento e soberania de dados permite o autogerenciamento distribuído do ciclo de vida de sistemas de manufatura.
•	H2: O autogerenciamento baseado em CPS reduz a ocorrência de inconsistências e desatualizações nos registros do estado operacional dos ativos quando comparado às abordagens convencionais de gerenciamento.
•	H3: O tempo necessário para atualizar as informações sobre o estado operacional dos ativos é significativamente menor em um modelo de autogerenciamento distribuído do que em processos convencionais dependentes de intervenção humana e centralizados.
•	H4: Sistemas de manufatura suportados por mecanismos de autogerenciamento distribuído reduzem o tempo necessário para realizar a integração, remoção, substituição e reintegração de ativos industriais ao longo de seu ciclo de vida.
•	H5: O autogerenciamento distribuído do ciclo de vida aumenta a disponibilidade e a atualidade das informações operacionais necessárias ao monitoramento em tempo real de um sistema de manufatura.
•	H6: A distribuição das capacidades de decisão entre CPS e ACSM permite reduzir a necessidade de intervenções humanas nas atividades de gerenciamento do ciclo de vida do sistema de manufatura.
•	H7: A utilização de mecanismos de memória cognitiva entre os níveis local dos CPS e sistêmico da ACSM aumenta a rastreabilidade das decisões e permite reutilizar conhecimentos e experiências resultantes de ações anteriores para apoiar processos de aprendizagem, raciocínio, decisão e adaptação ao longo do ciclo de vida do sistema de manufatura.
