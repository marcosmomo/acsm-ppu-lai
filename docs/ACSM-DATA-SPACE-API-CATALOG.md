# Catálogo técnico de APIs para integração futura com Data Space

**Versão do catálogo:** 1.0  
**Escopo:** APIs REST read-only dos CPS-LAI-01/02/03 e da ACSM. Este documento descreve contratos locais implementados; não configura conectores, transferência federada ou compartilhamento de dados.

## 1. Visão geral

| Nível | Componente | Base local | Recursos GET | OpenAPI |
|---|---|---|---:|---|
| CPS | CPS-LAI-01 | Serviço próprio, porta padrão `3101`, bind padrão `127.0.0.1` | 5 | `GET /openapi.json` |
| CPS | CPS-LAI-02 | Serviço próprio, porta padrão `3102`, bind padrão `127.0.0.1` | 5 | `GET /openapi.json` |
| CPS | CPS-LAI-03 | Serviço próprio, porta padrão `3103`, bind padrão `127.0.0.1` | 5 | `GET /openapi.json` |
| ACSM | ACSM sistêmica | Aplicação Next.js, base `/api/data-space/acsm` | 9 | `GET /api/data-space/acsm/openapi.json` |

As APIs CPS são implementadas pelo módulo compartilhado `services/cps-lai-mongodb-common` e iniciadas por um processo de consulta separado para cada CPS. Cada processo fixa sua identidade `cpsId` e banco de dados; o cliente não escolhe banco, coleção, projeção, ordenação MongoDB nem operadores. A ativação está desabilitada por padrão e o bind padrão é loopback. Os ports indicados são os defaults dos entrypoints, não endereços acessíveis pela rede do laboratório.

A API ACSM é uma rota Next.js autenticada que consulta somente o banco lógico `acsm_db` pela conexão runtime MongoDB. Ela expõe dados sistêmicos HCM/analytics, não as coleções locais dos CPS.

## 2. APIs dos CPS

Cada path abaixo existe em três serviços independentes. Use o host/porta fixados para o CPS correspondente; `cpsId` é definido no servidor e não é um filtro selecionável pelo cliente.

| Path | Recurso / coleção local | Filtros específicos | Nível e observações |
|---|---|---|---|
| `GET /api/v1/operational` | Registros operacionais (`operational_records`) | `recordType`, `topic` | CPS: telemetria/eventos operacionais com campos temporais e de integridade disponíveis no registro. |
| `GET /api/v1/cognitive` | Conhecimento cognitivo (`cognitive_knowledge`) | `modelVersion`, `episodeId`, `correlationId` | CPS: registro cognitivo local. `payload` e `originalPayload` são omitidos. |
| `GET /api/v1/ppu/events` | Eventos históricos PPU (`ppu_events`) | `operation`, `result`, `correlationId`, `commandId` | CPS: histórico de eventos. Consulta não executa operações PPU; `payload`, `actor` e `humanDecision` são omitidos. |
| `GET /api/v1/hcm/episodes` | Episódios HCM locais (`hcm_episodes`) | `status`, `trigger` | CPS: cópia/projeção local. Snapshots, contexto, eventos, decisões e recomendação são omitidos. |
| `GET /api/v1/hcm/knowledge` | Conhecimento HCM local (`hcm_knowledge`) | `source`, `episodeId` | CPS: conhecimento local. Conhecimento original, payload e detalhes de curadoria são omitidos. |

### Filtros, paginação e autenticação CPS

Todos os cinco recursos aceitam também `id`, `from`, `to`, `limit`, `cursor` e `order`:

| Parâmetro | Regra |
|---|---|
| `id` | Correspondência exata com o identificador do recurso. |
| `from`, `to` | Limites temporais ISO-8601 inclusivos, aplicados ao campo temporal definido para cada recurso. `from` não pode ser posterior a `to`. |
| Filtro específico | Correspondência exata; nomes variam conforme a tabela de recursos. |
| `limit` | Inteiro entre 1 e 100; default 50. |
| `cursor` | Cursor opaco devolvido na página anterior. |
| `order` | `asc` ou `desc`; default `desc`. Ordenação usa tempo e identificador. |

Parâmetros desconhecidos ou repetidos são rejeitados. Cada recurso exige `Authorization: Bearer <token>` quando o modo de autenticação Bearer estiver configurado. A API está desabilitada por padrão; `AUTH_MODE=none` existe apenas para ambiente de desenvolvimento isolado. O endpoint OpenAPI CPS é público no handler (`GET /openapi.json` é tratado antes da autenticação dos recursos); isso não torna os dados do recurso públicos.

Resposta de sucesso segue `apiVersion`, `cps`, `resource`, `data`, `page`, `generatedAt` e `provenance`. Erros seguem `apiVersion` e `error` com `code`, `message` e `requestId`. Códigos documentados/implementados incluem `200`, `400`, `401`, `404`, `405` e `500`; o OpenAPI também documenta `404`/`500` para leitura, e o handler rejeita métodos diferentes de GET em um recurso conhecido.

Os objetos recebem `cpsId` fixo e `dataSpace` com `assetId`, `resourceId`, `catalog`, `semanticId`, `schemaVersion`, `contentType`, `createdAt`, `contentHash`, `classification`, `accessPolicyRef` e `contractOfferRef`. Se não houver metadado persistido, os valores padrão de classificação e referências são `internal` e `null`; esses valores não equivalem a um contrato de compartilhamento autorizado.

## 3. APIs da ACSM

Base: `/api/data-space/acsm`. Todas as rotas GET, incluindo o OpenAPI, exigem `Authorization: Bearer <ACSM_DATA_SPACE_QUERY_TOKEN>`. É um segredo de consulta próprio, separado das credenciais MongoDB e de administração.

| Path | Recurso | Representação persistente | Filtros aceitos |
|---|---|---|---|
| `GET /hcm/episodes` | Episódios HCM | `hcm_episodes` | `id`, `cpsId`, `from`, `to`, `source`, `type`, `provenance` |
| `GET /hcm/events` | Eventos HCM | `hcm_events` | mesmos filtros comuns |
| `GET /hcm/knowledge` | Conhecimentos HCM | `hcm_knowledge` | mesmos filtros comuns |
| `GET /hcm/decisions` | Decisões HCM | `hcm_decisions` | mesmos filtros comuns |
| `GET /hcm/effectiveness` | Eficácia HCM | `hcm_effectiveness` | mesmos filtros comuns |
| `GET /hcm/level2` | Projeções HCM de nível 2 | `hcm_level2_projections` | mesmos filtros comuns |
| `GET /operational-states` | Estado operacional por CPS | `cps_operational_state` | mesmos filtros comuns; singleton interno do read model excluído |
| `GET /system-analytics/history` | Histórico analítico | arrays `snapshots` e `learningHistory` do documento singleton em `system_analytics_history` | mesmos filtros comuns; `type` distingue `snapshot` e `learning` quando presente |
| `GET /system-analytics/latest` | Resultado analítico mais recente | campo `latest` do singleton em `system_analytics_state` | mesmos filtros comuns |
| `GET /openapi.json` | Especificação OpenAPI 3.1 | Gerada pela aplicação | Sem filtros de recurso |

Os parâmetros `from` e `to` são inclusivos. `limit` aceita 1–100 (default 50); `order` aceita `asc`/`desc` (default `desc`); `cursor` é opaco e determinístico por tempo/identificador. `cpsId` aceita somente `cpslai1`, `cpslai2` ou `cpslai3`. Filtros são escalares, há allowlist de parâmetros e valores estruturados/operadores MongoDB são recusados. A consulta por identificador é `?id=<id>`.

Respostas de sucesso usam `apiVersion`, `resource`, `data`, `page`, `provenance` e `generatedAt`. Erros incluem `apiVersion` e `error.code`/`error.message`. Códigos: `200` (sucesso), `400` (parâmetro/cursor inválido), `401` (token ausente/inválido), `404` (recurso desconhecido), `405` (método de escrita) e `503` (token não configurado ou Mongo indisponível). Métodos `POST`, `PUT`, `PATCH` e `DELETE` são rejeitados com `405` e `Allow: GET`.

## 4. Níveis de informação

| Conteúdo | Nível | Onde consultar | Chave de associação |
|---|---|---|---|
| Telemetria, estado operacional, conhecimento cognitivo e eventos PPU locais | CPS | Rotas `/api/v1/...` do serviço daquele CPS | `cpsId` fixo no serviço; IDs do registro; correlação conforme disponível |
| HCM sistêmica, episódios, eventos, conhecimentos, decisões, eficácia e projeções | ACSM | `/hcm/...` | `cpsId`, `episodeId`, `knowledgeId`, outras identidades/referências preservadas |
| Read model de estado operacional consolidado | ACSM | `/operational-states` | `cpsId` |
| Histórico e último cálculo sistêmico | ACSM | `/system-analytics/history`, `/system-analytics/latest` | `cpsId` quando aplicável; identidade do snapshot/resultado |

Os caminhos CPS e ACSM podem expor vistas distintas do mesmo fenômeno: os primeiros consultam persistência local de cada CPS; os segundos consultam dados sistêmicos agregados ou persistidos pela ACSM. Não se deve deduplicar registros entre níveis apenas pelo conteúdo.

## 5. Campos públicos, proteção e proveniência

### CPS

A API remove `_id` MongoDB, chaves com credenciais e segredos, payloads cognitivos brutos, payload/ator/decisão humana de eventos PPU, snapshots/contexto/eventos/decisões/recomendação de episódios HCM e conhecimento original/curadoria humana de conhecimentos HCM. O restante do registro passa por uma filtragem recursiva de chaves sensíveis. Identidade, timestamps, hashes, evidência limitada e metadados `dataSpace` permanecem quando disponíveis.

### ACSM

A API aplica projeção recursiva própria e remove metadados técnicos MongoDB/ordenação/revisão, `processedKeys`, credenciais e campos de infraestrutura, payloads/campos brutos e material humano como `originalKnowledge`, `content`, `raw`, `notes`, `rationale`, curadoria e histórico de curadoria. Referências e IDs são preservados. Como parte dos documentos HCM guarda proveniência dentro de `originalKnowledge`, a rota de conhecimento extrai metadados seguros de proveniência antes de omitir o conteúdo original.

O consumidor deve distinguir:

| Campo/valor | Interpretação |
|---|---|
| `cpsId` | Identifica o CPS de origem/associação (`cpslai1`–`cpslai3`). Nas APIs CPS, o valor é fixado pelo próprio serviço. |
| `knowledgeId` | Identidade do conhecimento HCM/cognitivo quando presente no recurso. |
| `episodeId` | Associação ao episódio quando estabelecida. Pode estar ausente/nula; não inferir associação. |
| `provenance.runId` | Identifica o ensaio de origem quando persistido e projetado. |
| `provenance.messageId` | Identifica a mensagem de origem quando persistida e projetada. |
| `source` / `provenance.source` | Origem ou categoria da evidência. Exemplos: `learning`, `reasoning`, `DEMONSTRATION_SYNTHETIC`. São campos diferentes em alguns contratos. |
| `provenance.classification` | Classificação registrada dentro dos metadados de proveniência, quando disponível; não é autorização de compartilhamento. |
| `synthetic` | Indicador de projeção ACSM para origem/classificação sintética reconhecida. |
| `physicalValidation` | `true` somente quando há evidência explícita com essa marca; `false` não valida fisicamente uma estação. |
| `dataSpace.classification` / `accessPolicyRef` / `contractOfferRef` (CPS) | Metadados para preparação de catálogo. Defaults como `internal`/`null` não substituem acordo de política, oferta ou autorização. |

Ausência de `runId`, `messageId`, `classification` ou `physicalValidation=true` deve ser tratada como informação não fornecida/não validada, e não completada por inferência do consumidor.

## 6. Exemplos de resposta

Os exemplos são sintéticos e ilustrativos; não representam dados de estação física.

### CPS: conhecimento cognitivo

```json
{
  "apiVersion": "1.0",
  "cps": { "id": "cpslai1" },
  "resource": { "type": "cognitive", "collection": "cognitive_knowledge", "catalog": "cognitive" },
  "data": [{
    "knowledgeId": "demo-knowledge-001",
    "generatedAt": "2026-10-27T12:00:00.000Z",
    "modelVersion": "demo-model-v1",
    "episodeId": null,
    "source": "DEMONSTRATION_SYNTHETIC",
    "cpsId": "cpslai1",
    "dataSpace": {
      "assetId": "urn:acsm:cps:cpslai1",
      "resourceId": "urn:acsm:cps:cpslai1:cognitive:demo-knowledge-001",
      "catalog": "cognitive",
      "semanticId": "urn:acsm:semantic:cognitive:v1",
      "schemaVersion": "1.0",
      "contentType": "application/json",
      "createdAt": "2026-10-27T12:00:00.000Z",
      "contentHash": "sha256:demo-only",
      "classification": "internal",
      "accessPolicyRef": null,
      "contractOfferRef": null
    }
  }],
  "page": { "limit": 50, "returned": 1, "order": "desc", "nextCursor": null },
  "generatedAt": "2026-10-27T12:00:01.000Z",
  "provenance": { "source": "mongodb", "cpsId": "cpslai1", "readOnly": true }
}
```

### ACSM: conhecimento HCM sintético

```json
{
  "apiVersion": "1.0",
  "resource": { "type": "hcm-knowledge", "collection": "hcm_knowledge" },
  "data": [{
    "knowledgeId": "demo-hcm-knowledge-001",
    "cpsId": "cpslai1",
    "episodeId": null,
    "source": "learning",
    "createdAt": "2026-10-27T12:00:00.000Z",
    "provenance": {
      "source": "DEMONSTRATION_SYNTHETIC",
      "classification": "SYNTHETIC",
      "runId": "DEMONSTRATION_SYNTHETIC-demo-run-001",
      "messageId": "demo-message-001",
      "physicalValidation": false
    },
    "synthetic": true,
    "physicalValidation": false
  }],
  "page": { "limit": 50, "returned": 1, "order": "desc", "nextCursor": null },
  "provenance": { "system": "acsm1", "database": "acsm_db", "readOnly": true },
  "generatedAt": "2026-10-27T12:00:01.000Z"
}
```

`originalKnowledge` não aparece no exemplo ACSM; o consumidor recebe os metadados de proveniência sem o conteúdo cognitivo bruto.

## 7. Implementado, testado e planejado

| Recurso | Situação registrada no repositório |
|---|---|
| API read-only CPS comum e entrypoints fixos CPS-LAI-01/02/03 | Implementados; existe suíte compartilhada de testes em `services/cps-lai-mongodb-common/test/query-api.test.mjs` e OpenAPI comum em YAML/gerador JS. Ativação permanece manual e desabilitada por padrão. |
| Nove recursos read-only ACSM e OpenAPI | Implementados; etapa 6B executou validação HTTP contra MongoDB real e registrou integridade sem escrita; testes direcionados estão em `test/acsm-data-space-query.test.mjs`. |
| Autenticação federada entre participantes | Planejada, não implementada. |
| Conectores/consumidores Data Space, negociação e transferência entre participantes | Planejados, não implementados. |
| Endereços de rede acessíveis fora do host, DNS/TLS, proxy/gateway e publicação dos serviços | Pendentes de definição operacional; binds/defaults atuais são locais (`127.0.0.1`). |
| Ofertas, contratos de compartilhamento, autorização por finalidade, retenção e revogação | Pendentes de acordo; `classification` e referências nulas não autorizam compartilhamento. |

## 8. Checklist de integração a acordar com Emanoel

- [ ] Endpoints por CPS e ACSM alcançáveis da rede de integração: host/DNS, porta, caminho base e ambiente (teste/produção).
- [ ] Decisão de exposição dos serviços hoje vinculados a loopback; proxy reverso, TLS, certificados, firewall e allowlist de rede.
- [ ] Mecanismo de autenticação federada e autorização por participante, escopos, finalidade e recurso; rotação/revogação de tokens ou credenciais.
- [ ] Política de uso: classificação, finalidades permitidas, retenção, cache, frequência/limites, auditoria, tratamento de incidentes e revogação.
- [ ] Contratos de compartilhamento/ofertas: campos autorizados, semântica de `classification`, `accessPolicyRef`, `contractOfferRef` e critérios de consentimento/aceite.
- [ ] Semântica de identidade global: namespace de `cpsId`, unicidade e retenção de `knowledgeId`, `episodeId`, `runId`, `messageId`, `resourceId` e regras para referências nulas.
- [ ] Vocabulário controlado para `source`, classificação de proveniência e valores de `physicalValidation`; política de distinção entre demonstração sintética, histórico e validação física.
- [ ] Contrato de paginação: limites de chamadas, expiração/estabilidade de cursors, janelas de tempo, ordenação e estratégia de retomada.
- [ ] Seleção dos recursos CPS/ACSM que podem ser compartilhados e aprovação explícita dos campos permitidos, sobretudo conteúdo cognitivo humano.
- [ ] Endpoints OpenAPI acessíveis no ambiente e processo de versionamento/compatibilidade dos contratos.
- [ ] Teste de integração acordado em ambiente não operacional, com conjunto sintético, rastreabilidade e critérios de aceite definidos.

## 9. Referências no repositório

- CPS: `services/cps-lai-mongodb-common/QUERY_API.md`, `openapi.yaml`, `query-api.js`, `openapi.js` e `query-main.js`.
- Entry points: `services/cps-lai-01-mongodb/src/query-api-main.js`, `services/cps-lai-02-mongodb/src/query-api-main.js` e `services/cps-lai-03-mongodb/src/query-api-main.js`.
- ACSM: `docs/acsm-data-space-query-api.md`, `lib/acsm/dataSpaceQuery.mjs`, `lib/acsm/dataSpaceOpenApi.mjs` e `app/api/data-space/acsm/[...path]/route.js`.
- Testes ACSM direcionados: `test/acsm-data-space-query.test.mjs`.
