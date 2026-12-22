# SPEC-07 — Data Space, Sidecar e MES

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Decisões registradas:** DEC-SPEC07-001 a DEC-SPEC07-008 (separação federativa e soberania; publicação seletiva e contrato pendente; metadados/interoperabilidade; segurança e autorização; papéis ACSM/MES; HCM e ciclo PPU; protocolo manual; níveis de demonstração e avaliação científica).  
**Próxima especificação:** SPEC-08 — Persistência, qualidade da informação, desempenho e avaliação científica (não iniciada).  
**Escopo:** especificação funcional; nenhum fluxo federado foi executado.

## 1. Objetivo, fontes e rastreabilidade

Esta especificação descreve integração federada da ACSM, CPS e MES experimental, distinguindo o modelo normativo, mecanismos identificados no código/documentação, lacunas e validação ainda não executada. A tese e os requisitos aprovados são as referências normativas; Constitution e Baseline delimitam arquitetura e estado conhecido.

Fontes consultadas: `specs/README.md`; Constitution; Prototype Baseline; os três documentos de SDD-02; Capítulo 5; SPEC-01 a SPEC-06; APIs e serviços locais focalmente relacionados à publicação, descoberta, contratos, consumo, ACSM Data Space API e MES; repositório local `C:\bkp\estagio doutoral\dataspace-sidecar` (somente leitura). Nenhuma consulta remota foi realizada.

A aprovação é documental: não comprova implementação, validação experimental, autorização operacional ou confirmação de hipóteses. Os experimentos permanecem NOT_EXECUTED.

As SPEC-01 a SPEC-06 têm metadados efetivos `APPROVED — Researcher Approved`, versão 1.0, autoridade RESEARCHER, data 2026-12-15. A aprovação documental não comprova implementação ou validação experimental.

Requisitos diretamente relacionados: REQ-DS-001, REQ-DS-002 e REQ-DS-003. Complementares: REQ-ARC-001/002/003, REQ-INT-001/002, REQ-AAS-001/002, REQ-SEM-001/002/003, REQ-PPU-001/002/003/004/005, REQ-SRV-001/002, REQ-GOV-001/002, REQ-MON-001/002, REQ-PER-001/002, REQ-COG-001/002/003/004/005 e REQ-QOS-001/002/003, conforme o recurso e cenário. A cobertura é direta para compartilhamento, descoberta/negociação/autorização e separação dos planos; parcial para interoperabilidade, governança PPU, consumo operacional, HCM e qualidade. H1, H5 e H7 são pertinentes como hipóteses a avaliar, não confirmadas; sua aplicação depende do cenário e de evidência comparativa qualificada.

## 2. Arquitetura federada e participantes

- **MS Federation:** composição lógica do sistema de manufatura e participação PPU dos CPS. **DS Federation:** ecossistema federado para descoberta, publicação, negociação e acesso a recursos. Registro em uma não prova participação na outra.
- **Data Space** é infraestrutura externa reutilizada e plano de controle (catálogo, descoberta, ofertas/contratos, autorização/tokens); não é arquitetura desenvolvida pela tese nem transporta os dados operacionais. **Sidecar** atua como PEP/proxy na borda e no plano de acesso; não é proprietário dos dados. O dado segue do consumidor pelo Sidecar à fonte autorizada, não pelo plano de controle.
- Proprietário/fonte determina seleção, autoridade e condições de uso; provedor registra/publica recurso; consumidor descobre, negocia, recebe autorização e acessa. São papéis distintos, mesmo quando um participante acumula papéis.

Evidências dos planos são independentes: catálogo, descoberta, oferta, contrato e concessão de autorização evidenciam o plano de controle; requisição autenticada ao Sidecar, validação do escopo, proxy à fonte, resposta e log de acesso evidenciam o plano de acesso. Evidência de um plano não comprova o outro. A ACSM integra interfaces, mas não implementa internamente o Data Space externo.

| Participante | Identidade local identificada | Identidade/papel federado documentado | Recursos/interfaces focalmente identificados | Limite de evidência |
|---|---|---|---|---|
| ACSM | `acsm-ppu-lai` | Identidade de consumidor suportada pelo serviço; provedora de recursos ACSM consta na política Sidecar. Cadastro federado atual não verificado. | Rotas de publication, discover/search, offer, contract e consume; API read-only sanitizada, operacional/analítica/governança/HCM. | Código/rota não prova publicação, acesso nem uso integrado em Play. |
| CPS-LAI-01 | `cpslai1` | Provedor/fonte em adaptador focal de publicação individual; registros atuais não verificados. | `operational-data`/endpoint lógico `data`, AAS e recursos permitidos pelo Sidecar. | Contrato de publicação individual depende de compatibilidade de contrato externo; não executar. |
| CPS-LAI-02 | `cpslai2` | CPS suportado por normalização/descoberta e política Sidecar; papel federado efetivo não confirmado. | APIs CPS permitidas na política Sidecar. | Recursos disponíveis/publicados individualmente não inventariados como estado atual. |
| CPS-LAI-03 | `cpslai3` | CPS suportado por normalização/descoberta e política Sidecar; há agente federado cognitivo separado. | APIs CPS permitidas; fixtures/serviço cognitivo não provam acesso federado geral. | Papel e recursos atuais não confirmados. |
| MES-LAI-01 | `mes-lai-01` / `MES-LAI-01` | `federated-provider-consumer` declarado; serviço ACSM aceita identidade consumidora MES, mas papel consumidor efetivo não demonstrado. | Provedor read-only `production-orders`, porta documentada 3104, Bearer; conjunto determinístico sintético. | Consumo de recursos dos CPS não identificado. Ordens são sintéticas, não ordens reais de execução. |

Identidade local, participante federado, ativo, proprietário e recurso são entidades distintas. Cadastro ou papel declarado não provam descoberta, autorização, acesso nem utilização. A identidade e autoridade de cada proprietário devem ser comprovadas separadamente; não se criam registros nem identidades nesta SPEC.

## 3. Recursos, contratos e estados de disponibilidade

Inventário focal: dados operacionais e AAS de CPS; estados, analytics, governança e HCM/episódios/conhecimento da ACSM; endpoints permitidos para eventos PPU e HCM dos CPS; `production-orders` do MES. São recursos candidatos ou rotas permitidas, não confirmação de que todos estejam registrados ou publicados.

Para cada recurso, o inventário experimental deve preencher proprietário, participante, ativo, identificador local/federado, endpoint, fonte, interface/path, formato, granularidade, autenticação da fonte, restrições/condições e proveniência. Credenciais e tokens nunca serão copiados para documentos ou capturas. Ausência legítima de publicação, recurso não selecionado, recurso não publicado, publicado e não autorizado são situações distintas; API local disponível não implica publicação federada.

Usar estados distintos: **implementado**, **registrado** no catálogo, **publicado/ofertado**, **descoberto**, **autorizado/contratado**, **acessível** via plano de acesso, **recebido** e **utilizado** no contexto operacional/cognitivo. Uma etapa não implica a seguinte. Recursos não publicados não devem ser tratados como descobertos ou acessíveis.

### 3.1 Publicação e discovery

Rotas ACSM identificadas incluem publicação (`/api/data-space/resource-publication`), gestão, registro e rotas de discovery/search/offer/contract/consume. A publicação exige sessão administrativa, origem same-origin e confirmação explícita; há seleção de `providerId`, `resourceIds`, organização/federação e governança. O adaptador focal de CPS-LAI-01 constrói publicação individual de recurso read-only e requer contrato remoto explicitamente confirmado. Esses são controles de aplicação; não provam semântica ou resultado do sistema remoto.

Há divergência que deve ser resolvida antes de publicação. A seleção pode ser feita manual, individual e autorizadamente por recurso, mas a granularidade técnica do registro remoto permanece pendente: (a) registro individual por recurso, cujo adaptador focal requer `providerId`, `providerParticipantId`, `providerAssetId`, `federation`, `resourceId`, `logicalEndpoint` e `accessMode`, com resposta `resourcePublicationId/status`; ou (b) registro por ativo com recursos subordinados. Esses modelos não são equivalentes. O pesquisador deve confirmar o contrato remoto efetivo antes da sessão. Idempotência, atualização aditiva e reconciliação só são exigíveis/testáveis conforme suporte confirmado pelo contrato; nenhuma chamada, registro ou duplicação será feita nesta SPEC.

Discovery ACSM resolve CPS pelo catálogo, valida identidade do slug, Asset ID/owner e origem HTTPS do Sidecar contra allowlist configurada; expõe recursos, capacidades e disponibilidade declarada. Busca e descoberta são operações do plano de controle e não autorizam acesso. Oferta/negociação requer confirmação explícita; serviço mantém estado de seleção/contrato e valida resposta concedida e token expirável. Estados apresentados pela integração são específicos do contrato, não devem ser generalizados para estados nativos do Data Space.

Não foi realizada discovery remota, publicação, sincronização, negociação, contrato ou consumo. Metadados AAS/ECLASS seguem SPEC-02: classificação verificada não prova interoperabilidade completa nem recurso publicado. Não inventar campos remotos ausentes.

## 4. Sidecar e acesso autorizado

O repositório local do Sidecar descreve PEP com proxy P2P para equipamentos locais, armazenamento stateful de tokens, registro administrativo de equipamentos, recepção/revogação de tokens, proxy de dados/AAS e logs de acesso. A política focal lista CPS `cpslai1..3`, ACSM e recursos/path permitidos; valida targets locais autorizados. O proxy verifica token ativo, expiração, identidade do equipamento, Asset ID quando aplicável e permissão do endpoint/recurso. Há autenticação upstream separada por equipamento. As rotas administrativas e o registro dinâmico exigem segredo administrativo; nenhum valor secreto foi lido ou reproduzido.

Separar: (1) autorização/contrato federado no plano de controle; (2) autenticação do consumidor perante Sidecar; (3) autenticação Sidecar perante a fonte upstream; e (4) credenciais administrativas/M2M. Evidência sanitizada deve demonstrar, conforme suporte, escopo do token por consumidor, recurso, equipamento, validade e contrato. Cenários isolados incluem token ausente/inválido, expirado, revogado quando suportado, válido para outro recurso/equipamento e credencial upstream inválida. Rejeição de autorização deve ser distinguida de indisponibilidade de rede/túnel, proxy ou fonte. Condições de uso declaradas, aceitas e efetivamente aplicadas são dimensões distintas; não presumir enforcement se não suportado. Nunca expor token/segredo.

Sidecar limita os destinos conhecidos a origens locais autorizadas e valida paths permitidos; associação recurso→endpoint e autenticação upstream são configuração dependente. README descreve porta 3100 e exposição via túnel público para alcance do control plane. Baseline registra indisponibilidade histórica recente do túnel; disponibilidade presente é **não verificada**. Endpoint público pode mudar sem alterar identidade federada, mas catálogo/allowlist e configuração devem permanecer consistentes. Não criar túnel, atualizar endpoint/allowlist, cadastrar equipamento ou fazer chamada de rede nesta SPEC.

## 5. ACSM, CPS, MES e ciclo PPU

ACSM tem interfaces de provedor e consumidor descritas no código, incluindo projeções sanitizadas da API Data Space e consumo federado por descoberta/seleção/contrato/Sidecar. Distinguir descoberta, negociação, consumo autorizado, contextualização e utilização efetiva em Play. Consulta manual não demonstra autogerenciamento integrado. Recursos HCM exigem autorização seletiva, preservando autoridade e proveniência, sem centralização integral.

MES possui API local read-only de ordens experimentais/sintéticas, autenticação Bearer upstream e UI; o mecanismo provedor local está implementado, mas isso não demonstra publicação nem acesso federado efetivo. `federated-provider-consumer` é papel declarado. Não foi identificado consumidor que leia recursos CPS. Para demonstrar consumo, a operação deve ser iniciada pelo próprio MES ou componente que efetivamente execute sob sua identidade e responsabilidade; consulta manual por outro participante em nome do MES não satisfaz. Não se propõe MES industrial completo.

Relação PPU: Plug pode estabelecer identidade e referência de recursos/contratos pertinentes, mas Data Space não é pré-requisito do Plug local. Play pode consumir/compartilhar recursos sob autorização, sem inferir uso integrado. Evolution pode afetar recurso, endpoint, metadado, contrato, permissão ou disponibilidade e requer análise de impacto federado. Unplug remove participação lógica da MS Federation, sem saída automática da DS Federation ou revogação de contratos. Acesso a recurso histórico pode continuar se política/contrato o permitirem. Distinguir revogação de governança interna e revogação federada; políticas concretas permanecem pendentes. Avaliação documental/conceitual não demonstra aplicação operacional. Efeitos sobre recursos, endpoints, metadados, contratos, permissões e disponibilidade devem ser avaliados sem operação nesta SPEC.

Compartilhamento HCM (SPEC-05) distingue interno CPS↔ACSM e federado externo; disponibilização, transferência, recepção, recuperação e utilização são eventos distintos. Propriedade, autoridade, contexto, proveniência e escolha do proprietário são preservados; acesso a API HCM não demonstra reutilização cognitiva.

## 6. Interoperabilidade, governança e segurança

Verificar separadamente sintaxe, estrutura/contrato, semântica (incluindo AAS/ECLASS), compatibilidade funcional e comportamento do acesso. A presença de `aasId`, `eclassIrdi`, capabilities ou metadados no catálogo deve ser confirmada campo a campo. ECLASS BASIC 16.0 e IRDIs verificados na SPEC-02 são referências autorizadas para os CPS correspondentes; publicar Class IRDI não comprova interpretação comum.

Controles mínimos: seleção manual/individual pelo proprietário; condições de uso; identidade de participantes e consumidor; autorização válida e escopo de recurso; isolamento entre recursos; autenticação upstream; rejeição de acesso indevido; integridade/proveniência e ausência de segredos. Não ampliar controles sem justificativa, mas registrar falha/expiração e limites de disponibilidade. Ausência de acesso a recurso não publicado deve ser testável sem expor ou alterar produção.

## 7. Evidência e avaliação

Níveis auxiliares de demonstração, avaliados separadamente: (1) identificação e descoberta federada; (2) publicação, negociação e autorização governadas; (3) acesso interoperável, seletivo e soberano; (4) utilização federada no autogerenciamento distribuído e colaboração entre participantes. Não são novas propriedades científicas; evidência de nível inferior não permite inferir nível superior.

Métricas candidatas (sem resultados/limiares): contagens de recursos implementados/registrados/publicados/descobertos/autorizados/acessados/usados; solicitações, contratos concedidos/negados/expirados; latência de plano de controle versus plano de acesso; sucesso/disponibilidade; completude/proveniência; granularidade seletiva; falhas e reconciliação; conhecimento recuperado e efetivamente usado. Separar tempo manual do pesquisador de processamento do sistema, registrar falhas e observações incompletas, origem temporal qualificada e denominadores definidos antes do experimento. H1/H5/H7 só podem ser relacionados conforme cenário; H5 exige disponibilidade/atualidade comparáveis; H7 distingue rastreabilidade, recuperação e utilização; nenhuma hipótese é confirmada. Protocolo comparativo transversal pertence à SPEC-08.

## 8. Lacunas e decisões pendentes

**Impedem validação federada integral:** estado atual do túnel/endpoint e identidade; confirmação de cadastro/recursos e contrato efetivo; acesso Sidecar autorizado ponta a ponta; prova de rejeição/expiração/revogação; consumo integrado ACSM-Play; mecanismo consumidor do MES; publicação e uso federado de HCM; efeitos federados de Evolution/Unplug. Sem executar operações, não há PASS experimental.

**Não impeditivas para preparação documental:** rotas locais e adaptadores identificados; política Sidecar e fronteiras de autenticação documentadas; API read-only do MES e dataset sintético identificados; seleção explícita e proteções de confirmação visíveis no código. Ainda requerem verificação e qualificação experimental.

Decisões do pesquisador: contrato oficial de registro (por recurso versus recursos subordinados a ativo), idempotência/reconciliação e atualização aditiva; lista de recursos e metadados a publicar por proprietário; condições de uso, retenção e revogação; perfil de identidade/endpoint e política para mudança de túnel; condição de retirada/revogação DS em Unplug; necessidades e cenários de consumo integrado; participação consumidora do MES; recursos HCM compartilháveis e autoridade; critérios/denominadores da SPEC-08.

## 9. Restrições de execução

Esta SPEC não autoriza chamadas remotas, registro/sincronização/publicação, discovery, negociação, criação de contrato, emissão/consumo de token, acesso a recursos, alteração de endpoint/allowlist, túnel, credenciais, serviço, AAS, HCM ou MES. Operações futuras de publicação, descoberta, negociação e consumo permanecem manuais pelo pesquisador. Nenhuma funcionalidade operacional foi alterada nesta elaboração.
