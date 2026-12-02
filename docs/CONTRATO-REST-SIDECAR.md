# Contrato REST — ACSM-PPU-LAI, Sidecar PEP e Data Space

**Versão:** 2.0.1-D3.7  
**Data:** 2026-10-29  
**Status:** integração local CPS-LAI-01 validada; nuvem não testada  
**Cópia canônica:** este arquivo  
**Anterior:** [`contracts/CONTRATO-REST-SIDECAR-v1.0-pre-D3.3-2026-10-29.md`](contracts/CONTRATO-REST-SIDECAR-v1.0-pre-D3.3-2026-10-29.md)

Este documento é a referência única do contrato REST do CPS-LAI-01. As rotas
M2M vêm do contrato fornecido pelo Data Space; o código do control plane não está
disponível localmente e deve ser confirmado com o Emanoel antes de qualquer chamada.

## 1. Topologia e credenciais

```text
consumidor -- Bearer <token negociado> --> Sidecar :3100
                                                |
                         Bearer ${EQUIPMENT_UPSTREAM_TOKEN_CPSLAI1}
                                                v
                                      CPS-LAI-01 :3101 --> cpslai1_db
```

- O token negociado autoriza consumidor, equipamento e permissão `aas`, `data`
  ou `all` na entrada do Sidecar.
- A credencial upstream autentica exclusivamente Sidecar → CPS-LAI-01.
- Uma credencial não substitui a outra.
- `Bearer demo` é inválido em produção.
- Segredos não podem ser gravados em código, Git, exemplos ou logs.

## 2. CPS-LAI-01 — fachada read-only

| Campo | Valor validado |
|---|---|
| slug | `cpslai1` |
| nome | `CPS-LAI-01 — Distribution/Conveyor Station` |
| URL local | `http://127.0.0.1:3101` |
| banco | `cpslai1_db` |
| AAS ID | `urn:ufsc:lai:ppu:cps-lai-01:aas` |
| Asset ID | `urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor` |
| SHA-256 oficial | `b5ca586f90662dbebf5d829d92c2e53d342301b1378fb4ed0223641091ade692` |
| ECLASS | não validado; não declarar IRDI/classe |

Loopback só é válido no mesmo host. Em hosts distintos, usar endereço LAN
aprovado e firewall permitindo 3101 exclusivamente a partir do Sidecar.

### 2.1 Autenticação upstream

```dotenv
# Sidecar
EQUIPMENT_UPSTREAM_TOKEN_CPSLAI1=<segredo externo>

# Fachada
CPSLAI1_QUERY_API_ENABLED=true
CPSLAI1_QUERY_API_HOST=127.0.0.1
CPSLAI1_QUERY_API_PORT=3101
CPSLAI1_QUERY_API_PROFILE=production
CPSLAI1_QUERY_API_AUTH_MODE=bearer
CPSLAI1_QUERY_API_TOKEN=<o mesmo segredo externo>
```

Credencial ausente no Sidecar gera `503`; ausente/incorreta na fachada gera
`401`. `demo` gera `401` em produção.

### 2.2 `GET /api/aas`

- `/api/aas`: AAS Environment oficial completo;
- `/api/aas?submodel=Nameplate`: alias para `DigitalNameplate`;
- `/api/aas?submodel=TechnicalData`;
- `/api/aas?submodel=OperationalData`.

Resposta `200`:

```json
{
  "assetAdministrationShells": ["AAS oficial ou shell filtrado"],
  "submodels": ["submodelos oficiais"]
}
```

Headers: `X-Asset-Id`, `X-AAS-Source-SHA256` e `Cache-Control: no-store`.
A fachada verifica hash, AAS ID e Asset ID antes de responder. Submodelo inválido
ou repetido gera `400`. `X-Eclass-Irdi` é omitido.

### 2.3 `GET /api/data` — snapshot

A fachada avalia no máximo dez registros recentes usando `sourceTimestamp`.
Guardas iniciais experimentais, não normativas:

```dotenv
CPSLAI1_DATA_MAX_AGE_SECONDS=60
CPSLAI1_DATA_MAX_FUTURE_SKEW_SECONDS=5
CPSLAI1_DATA_REQUIRE_PHYSICAL_VALIDATION=true
```

Evidência sintética, antiga, futura, inválida ou sem validação física explícita
não é apresentada como estado atual. Sem evidência elegível, o campo superior
`timestamp` é sempre `null`. Quando a evidência rejeitada tem `sourceTimestamp`
ISO-8601 válido, sua data é preservada somente em
`metrics.latestSourceTimestamp`; valores inválidos não são promovidos. Os motivos
permanecem estáveis, incluindo `SYNTHETIC_EVIDENCE`,
`STALE_OPERATIONAL_DATA`, `FUTURE_SOURCE_TIMESTAMP` e
`PHYSICAL_VALIDATION_REQUIRED`:

```json
{
  "equipmentId": "urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor",
  "equipmentType": "cpslai1",
  "eclassIrdi": null,
  "eclassClass": null,
  "timestamp": null,
  "state": "unavailable",
  "metrics": {
    "source": "operational_records",
    "availability": "<motivo seguro>",
    "latestSourceTimestamp": "<último sourceTimestamp rejeitado válido ou null>",
    "evaluatedRecords": 0,
    "policy": {
      "maxAgeSeconds": 60,
      "maxFutureSkewSeconds": 5,
      "requirePhysicalValidation": true
    }
  }
}
```

Com evidência elegível, `timestamp` é o `sourceTimestamp`, `state` é o estado
persistido e `metrics` contém somente metadados/projeções sanitizados.

### 2.4 `GET /api/data?collection=<dataset>` — histórico

| Dataset | Coleção | Filtros específicos |
|---|---|---|
| `operational_records` | `operational_records` | `recordType`, `topic` |
| `cognitive_knowledge` | `cognitive_knowledge` | `modelVersion`, `episodeId`, `correlationId` |
| `ppu_events` | `ppu_events` | `operation`, `result`, `correlationId`, `commandId` |
| `hcm_episodes` | `hcm_episodes` | `status`, `trigger` |
| `hcm_knowledge` | `hcm_knowledge` | `source`, `episodeId` |

Parâmetros comuns: `id`, `from`, `to`, `limit`, `cursor`, `order`. `limit` vai
de 1 a 100 (padrão 50); `order` aceita `asc` ou `desc`; cursor é opaco.

Envelope real:

```json
{
  "equipmentId": "urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor",
  "equipmentType": "cpslai1",
  "eclassIrdi": null,
  "eclassClass": null,
  "timestamp": "<instante de geração>",
  "state": "historical",
  "metrics": {
    "dataset": "operational_records",
    "records": ["documentos sanitizados"],
    "page": {
      "limit": 1,
      "returned": 1,
      "order": "desc",
      "nextCursor": null
    },
    "provenance": {
      "source": "mongodb",
      "cpsId": "cpslai1",
      "readOnly": true
    }
  }
}
```

`dataset`, `records`, `page` e `provenance` ficam dentro de `metrics`. Campos
sensíveis e payloads brutos específicos de Cognitive, PPU e HCM são removidos.

## 3. Sidecar PEP

| Método | Rota | Autorização | Sucesso contratual |
|---|---|---|---:|
| GET | `/api/status` | nenhuma | 200 |
| GET | `/api/equipment` | nenhuma | 200 |
| POST | `/api/equipment` | admin | 200 |
| PATCH | `/api/equipment` | admin | 200 |
| GET | `/api/tokens` | admin | 200 |
| POST | `/api/tokens` | admin | 201 |
| GET | `/api/tokens/:id` | admin | 200 |
| PATCH | `/api/tokens/:id` | admin | 200 |
| GET | `/api/proxy/{slug}/{data|aas}` | token negociado | 200 |
| GET | `/api/access-log` | admin | 200 |

`admin` é `Authorization: Bearer ${SIDECAR_ADMIN_SECRET}`. O fallback legado
`admin` deve ser removido ou impedido em produção.

### 3.1 Registro do equipamento

```json
{
  "id": "cpslai1",
  "name": "CPS-LAI-01 — Distribution/Conveyor Station",
  "baseUrl": "http://127.0.0.1:3101",
  "connectorId": "${DATASPACE_CONNECTOR_ID}",
  "dataOwnerId": "${DATASPACE_OWNER_ID}",
  "dataOwnerName": "${DATASPACE_ORGANIZATION}"
}
```

`eclassIrdi` é omitido. O Sidecar sempre usa `{baseUrl}/api/data|aas`.

### 3.2 Registro do token negociado

```json
{
  "token": "${NEGOTIATED_TOKEN}",
  "federationId": "${FEDERATION_ID}",
  "federationName": "${FEDERATION_NAME}",
  "assetId": "${DATASPACE_ASSET_ID}",
  "assetName": "CPS-LAI-01 — Distribution/Conveyor Station",
  "equipmentType": "cpslai1",
  "dataOwnerId": "${DATASPACE_OWNER_ID}",
  "dataOwnerName": "${DATASPACE_ORGANIZATION}",
  "dataClientId": "${CONSUMER_ID}",
  "dataClientName": "${CONSUMER_NAME}",
  "expiresAt": "${ISO_8601_EXPIRY}",
  "governanceAcceptedAt": "${ISO_8601_ACCEPTED_AT}",
  "contractRef": "${CONTRACT_AGREEMENT_ID}",
  "permissions": ["data", "aas"]
}
```

Ausente/desconhecido/expirado gera `401`; revogado, equipamento incorreto ou
permissão insuficiente gera `403`.

## 4. M2M — contrato a confirmar com Emanoel

O código destas rotas não estava disponível localmente. Não executar até
confirmar schema, autenticação, endpoint e organização reais.

O contrato anterior afirma que `/api/m2m/register` consulta `baseUrl` para colher
capacidades. Se essa consulta partir da nuvem, `http://127.0.0.1:3101` apontará
para a própria nuvem e não para o CPS. O Emanoel deve confirmar se a coleta é
feita pelo Sidecar, se capacidades podem ser enviadas no request ou qual mecanismo
de rede privada será usado. Não substituir isso por URL pública improvisada.

### `POST /api/m2m/register`

Autorização declarada anteriormente: `X-M2M-Key` quando `M2M_API_KEY` existir.
O payload preparado está em
[`registration/cpslai1-m2m-register.template.json`](registration/cpslai1-m2m-register.template.json).
O TTL de 15 minutos e `requiresManualApproval: true` são uma proposta conservadora
para o primeiro teste, sujeita à aprovação do responsável pela política.
O contrato anterior prevê retorno de `participantId`, `connectorId`, `federation`,
`assetId`, `governanceId`, `capabilities`, `sidecarRegistered` e `dataUrl`.

### `GET /api/m2m/discover`

```text
GET /api/m2m/discover?slug=cpslai1&equipmentType=cpslai1&status=active&limit=10
X-M2M-Key: ${M2M_API_KEY}
```

Filtros declarados: `capability`, `equipmentType`, `slug`, `federationId`, `q`,
`status`, `exclude`, `limit`. Descoberta deve retornar somente metadados.

### `POST /api/m2m/negotiate`

```json
{
  "consumerParticipantId": "${CONSUMER_PARTICIPANT_ID}",
  "consumerName": "${CONSUMER_NAME}",
  "targetSlug": "cpslai1",
  "purpose": "${APPROVED_PURPOSE}"
}
```

Com revisão manual, espera-se `202 pending`. Sem revisão, o contrato anterior
prevê `200 granted`, push para `/api/tokens` e URLs protegidas do proxy.

## 5. Evidência D3.2

| Cenário | HTTP |
|---|---:|
| registro `/api/equipment` | 200 |
| registro `/api/tokens` | 201 |
| proxy AAS/Data autorizado | 200 |
| cinco datasets, `limit=1` | 200 cada |
| token ausente/desconhecido/expirado | 401 |
| permissão incompatível | 403 |
| revogação / uso revogado | 200 / 403 |
| upstream correto/incorreto/`demo` | 200 / 401 / 401 |

Teste somente em loopback, Store isolado e MongoDB read-only. Sem Data Space,
webhook ou túnel.

### Validado localmente

- autenticação Sidecar → fachada e separação `aas`/`data`;
- AAS oficial, hash, identidade e 14 submodelos;
- três filtros AAS por testes contratuais;
- snapshot `unavailable` sem evidência física elegível;
- cinco datasets, paginação, filtros e sanitização;
- expiração, revogação e ausência de credenciais/payload bruto nos logs D3.2.

### Ainda não validado na nuvem

- rotas `/api/m2m/*`, autenticação e schemas reais;
- alcance da nuvem ao Sidecar e autenticação M2M;
- criação de participante/conector/federação/ativo/política;
- push real de equipamentos/tokens, descoberta, negociação e webhook;
- comportamento multi-tenant e revogação federada.

## 6. Bloqueadores e gate

1. CORS do proxy permanece `Access-Control-Allow-Origin: *`.
2. `tokens.json` guarda tokens em texto claro; requer Store seguro/criptografia,
   ACL e retenção.
3. `SIDECAR_ADMIN_SECRET` ainda tem fallback legado `admin`.
4. A credencial upstream precisa de secret store e rotação coordenada.
5. Firewall deve restringir 3101 ao Sidecar.
6. O mecanismo aprovado para a nuvem alcançar o Sidecar não foi definido;
   túnel público efêmero não é configuração produtiva.
7. `M2M_API_KEY`, allowlist/SSRF e autenticação do control plane precisam ser
   confirmados.
8. Webhook deve permanecer desligado ou usar destino/segredo aprovados.

**NO-GO para registro externo agora.** Para o primeiro teste controlado faltam:
confirmação do contrato pelo Emanoel; endpoint de Sidecar aprovado; organização,
federação, consumidor e purpose reais; aprovação do TTL/revisão manual; mitigação
dos bloqueadores 1–5; e plano de rollback/revogação. Depois disso, executar apenas
registro do CPS-LAI-01, descoberta, negociação manual e leituras AAS/Data.
