# SPEC-07 — Procedimento de validação

**Status:** APPROVED — Researcher Approved  
**Versão:** 1.0  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade:** RESEARCHER  
**Decisões registradas:** DEC-SPEC07-001 a DEC-SPEC07-008 (conforme `spec.md`).  
**Estado inicial de todos os experimentos:** NOT_EXECUTED.  
Operações futuras de publicação, discovery, negociação e consumo serão manuais pelo pesquisador. Este roteiro não executa nem autoriza tais operações.

A aprovação documental não constitui autorização operacional nem confirmação de hipóteses.

## Regras e registro comum

Executar somente após aprovação desta SPEC, autorização específica e confirmação de ambiente. Não usar dados operacionais descartáveis, acessar sem autorização, mostrar tokens/segredos em logs ou capturas, nem alterar allowlists, endpoint ou cadastro nesta etapa. Manter registros segregados entre plano de controle e plano de acesso. Ausência de mecanismo obrigatório, depois de verificadas as pré-condições, recebe BLOCKED. Falha observada recebe FAIL; não executado permanece NOT_EXECUTED.

Cada experimento registra: ID, critérios AC relacionados, data/hora, pesquisador/ator, versão do protótipo, participante/identidade, recurso/owner, ambiente, versões e configuração sanitizada, pré-condições, entrada, operação manual, estado anterior/posterior, contrato/escopo sem token, logs/capturas sem segredos, resultado, falhas/desvios, proveniência, timestamps e decisão do pesquisador. Referências históricas ficam qualificadas separadamente da observação atual.

## A — Preparação e inventário

1. `EXP-07-001` — Inventariar configuração aprovada, cinco participantes, recursos candidatos e dependências; verificar metadados localmente e separar identidade local/federada, papel declarado/implementado/demonstrado. Critérios AC-07-001/003/004/005. **NOT_EXECUTED**.
2. `EXP-07-002` — Em janela autorizada, verificar localmente disponibilidade das interfaces e versão do Sidecar/ACSM, sem chamada externa; qualificar conexão histórica do túnel separadamente. AC-07-002/016/029. **NOT_EXECUTED**.
3. `EXP-07-003` — Com autorização de rede específica, confirmar endpoint público, identidade e allowlist por fonte aprovada; nenhuma mudança para “fazer funcionar”. Registrar indisponibilidade como resultado. AC-07-016/029. **NOT_EXECUTED**.

## B — Publicação e catálogo

4. `EXP-07-004` — Em ambiente aprovado, registrar separadamente seleção manual/individual do proprietário, modelo/contrato de registro, confirmação de publicação e estado no catálogo; não inferir uma etapa da outra. AC-07-004/006/007/008/022. **NOT_EXECUTED**.
5. `EXP-07-005` — Inspecionar contrato de registro por recurso versus ativo com recursos subordinados, campos, semântica e suporte a idempotência/aditividade. Inspeção não demonstra idempotência; futura repetição controlada somente após aprovação de contrato e ambiente isolado, sem criar registros nesta SPEC. AC-07-008. **NOT_EXECUTED**.
6. `EXP-07-006` — Separar seleção, publicação no catálogo e disponibilidade da API local; verificar que recurso não selecionado/não publicado não aparece publicado nem é automaticamente autorizado. AC-07-006/010/019. **NOT_EXECUTED**.
7. `EXP-07-007` — Comparar metadados AAS/ECLASS com contrato e catálogo: registrar campo presente, ausente legitimamente, não suportado, extração falha ou inconsistente. Não enriquecer nem alterar registros. AC-07-011/026. **NOT_EXECUTED**.

## C — Discovery e negociação

8. `EXP-07-008` — Pesquisar participantes individualmente para ACSM, CPS-LAI-01/02/03 e MES; comparar identidade/owner e papel declarado com resposta. AC-07-003/009. **NOT_EXECUTED**.
9. `EXP-07-009` — Descobrir recursos e metadados; verificar estado publicado vs descoberto e que discovery isolada não concede acesso. AC-07-010/011. **NOT_EXECUTED**.
10. `EXP-07-010` — Para recurso selecionado, submeter solicitação manual de acesso com consumidor/escopo/condição; registrar oferta, aceite, contrato, validade e decisão. Não presumir concessão. AC-07-007/012/013/014. **NOT_EXECUTED**.
11. `EXP-07-011` — Em cenário isolado autorizado, avaliar expiração e revogação em casos separados. Comparar validade/contrato e resposta de acesso; se revogação não for suportada, registrar mecanismo ausente, não N/A automático. AC-07-014/015/020. **NOT_EXECUTED**.

## D — Acesso Sidecar e soberania

12. `EXP-07-012` — Com contrato/token válidos e autorização explícita, consumir um recurso de teste por Sidecar; correlacionar consumidor, equipamento, recurso, fonte, validade, contrato, log e resposta. Confirmar isolamento de recurso/equipamento sem exibir token. AC-07-015/016/017/018/026. **NOT_EXECUTED**.
13. `EXP-07-013` — Em isolamento, testar token ausente/inválido, token válido para outro recurso e para outro equipamento, além de recurso não publicado; confirmar rejeição sem conteúdo e distinguir falha de autorização de falha de rede/proxy/fonte. AC-07-019/029. **NOT_EXECUTED**.
14. `EXP-07-014` — Verificar separadamente autenticação upstream da autorização federada/consumidor; testar credencial de fonte inválida somente em ambiente isolado/autorizado e confirmar rejeição sem expor segredo. AC-07-017/029. **NOT_EXECUTED**.

## E — ACSM e MES

15. `EXP-07-015` — Avaliar ACSM como provedora por recurso read-only individual: proprietário, seleção, publicação e catálogo; não publicar sem decisão/contrato aprovado. AC-07-022/026. **NOT_EXECUTED**.
16. `EXP-07-016` — Avaliar ACSM como consumidora em etapas: discovery, negociação, acesso autorizado, contextualização e utilização. Comparar consulta manual com consumo integrado à lógica/episódio de Play; não tratar consulta manual como autogerenciamento. AC-07-009/010/018/021. **NOT_EXECUTED**.
17. `EXP-07-017` — Qualificar a API local `production-orders` (sintética, read-only, autenticação, proveniência) separadamente de futura publicação e acesso federado autorizado ao recurso MES. Não gerar ordens. AC-07-023/026. **NOT_EXECUTED**.
18. `EXP-07-018` — Verificar se MES ou componente sob sua identidade e responsabilidade inicia efetivamente discovery/negociação/acesso autorizado a recurso CPS. Consulta manual por terceiro em nome do MES não satisfaz; se mecanismo não existir, BLOCKED após checar pré-condições. AC-07-024. **NOT_EXECUTED**.

## F — HCM e relação com PPU

19. `EXP-07-019` — Avaliar separadamente publicação/transferência, recepção, recuperação e reutilização cognitiva HCM autorizada; registrar owner, origem, proveniência e contribuição observável no episódio. Não inserir conhecimento; acesso/consulta não prova reutilização. AC-07-025/026. **NOT_EXECUTED**.
20. `EXP-07-020` — Primeiro analisar documentalmente impactos de Evolution/Unplug em recurso, endpoint, metadado, contrato, permissão e disponibilidade (AC-07-001/027/028). Qualquer comprovação operacional posterior requer autorização e isolamento específico; não realizar mutação federada ou transição PPU nesta SPEC. **NOT_EXECUTED**.
21. `EXP-07-021` — Consolidar resultados por nível auxiliar de demonstração, participante e recurso; separar latência do plano de controle/acesso, disponibilidade, falhas, tempo humano e processamento computacional, com eventos, denominadores e timestamps qualificados para SPEC-08. AC-07-029/030. **NOT_EXECUTED**.

## Estados e decisão experimental

Estados permitidos: `NOT_EXECUTED`, `PASS`, `FAIL`, `BLOCKED`, `NOT_APPLICABLE`. NOT_APPLICABLE exige justificativa de cenário aprovada; falta de código/configuração não basta. PASS exige procedimento e evidência observável, não mera existência de implementação. Resultado individual por participante e recurso, sem generalização automática.
