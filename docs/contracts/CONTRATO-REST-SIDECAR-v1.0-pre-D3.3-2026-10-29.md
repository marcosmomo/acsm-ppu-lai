# Contrato REST — Dataspace, Sidecar PEP e CPS

> Versão arquivada: v1.0, anterior à D3.3, preservada em 2026-10-29.

Contratos REST dos três repositórios e como o Sidecar passa a alcançar os CPS da
LAN depois que um contrato é assinado.

| Repositório | Papel | Onde roda |
|---|---|---|
| `dataspace` (`dataspaceapp/`) | control plane: catálogo, governança, contratos, tokens | nuvem (Vercel) |
| `dataspace-sidecar` | PEP: valida token e faz proxy P2P | borda, junto dos CPS (porta 3100) |
| `dataspace-equipment` | simuladores de CPS | LAN (portas 3001–3010, ou `fleet` em 3050) |

```
consumidor ──Bearer <token do contrato>──► SIDECAR :3100 ──Bearer demo (LAN)──► CPS :300x
                                              ▲   │
          POST /api/equipment, /api/tokens    │   └── POST /api/sidecar/events (webhook, opcional)
          (Bearer SIDECAR_ADMIN_SECRET)       │
                                       DATASPACE (nuvem)
```

O dado nunca passa pela nuvem: ela só registra CPS no Sidecar e empurra tokens.

---

## 1. CPS (`dataspace-equipment`)

Cada CPS é uma app Next.js com porta própria:

| id | porta | id | porta |
|---|---|---|---|
| cnc | 3001 | agv | 3006 |
| press | 3002 | paint | 3007 |
| robot | 3003 | quality | 3008 |
| oven | 3004 | compressor | 3009 |
| conveyor | 3005 | warehouse | 3010 |

A `fleet` (`node fleet/server.mjs --port 3050`) roda N CPS num processo, com
prefixo `/eq/{id}` — o `baseUrl` registrado no Sidecar é `http://host:3050/eq/{id}`.

### Endpoints

| Método | Rota | Auth | Resposta |
|---|---|---|---|
| GET | `/api/data` | `Bearer demo` | `{ equipmentId, equipmentType, eclassIrdi, eclassClass, timestamp, state, metrics: {…} }` |
| GET | `/api/aas[?submodel=Nameplate\|TechnicalData\|OperationalData]` | `Bearer demo` | AAS Environment (IDTA-01001-3-0): `{ assetAdministrationShells: […], submodels: […] }`; headers `X-Asset-Id`, `X-Eclass-Irdi` |
| GET | `/api/health` | — (só cnc e press) | `{ status, equipment, assetId, eclassIrdi, endpoints, timestamp }` |

Exemplo de `/api/data` (cnc):

```json
{
  "equipmentId": "urn:dataspace:plant1:equipment:cnc:machiningcenter:001",
  "equipmentType": "CNC",
  "eclassIrdi": "0173-1#01-ACJ843#001",
  "eclassClass": "27-01-02-16",
  "timestamp": "2026-10-29T12:00:00.000Z",
  "state": "running",
  "metrics": { "spindleSpeed_rpm": 7800, "feedRate_mm_min": 1800, "cuttingTemp_C": 65.2, "...": "..." }
}
```

### Autenticação

`validateAccessToken` (`cnc/src/lib/equipment-aas.ts:80`):

- `demo` é sempre aceito;
- sem `EQUIPMENT_TOKEN` no ambiente, o acesso é aberto;
- `middleware.ts` injeta `Bearer demo` quando o `Host` é local (`localhost`, `127.0.0.1`, `192.168.0.82`) e adiciona CORS `*`;
- sem token: `401 { error: "Unauthorized", reason, hint: "Bearer demo" }`.

---

## 2. Sidecar PEP (`dataspace-sidecar`, porta 3100)

"admin" = `Authorization: Bearer $SIDECAR_ADMIN_SECRET`.

| Método | Rota | Auth | Contrato |
|---|---|---|---|
| GET | `/api/status` | — | saúde do PEP; sonda `GET {baseUrl}/api/data` de cada CPS; estatísticas de registro, tokens e acessos |
| GET | `/api/equipment` | — | `{ equipment: SidecarEquipment[] }` |
| POST | `/api/equipment` | admin | registra/atualiza (upsert por `id`) |
| PATCH | `/api/equipment` | admin | `{ id, status: "active" \| "disabled" }` |
| GET | `/api/tokens` | admin | `{ tokens, stats }` |
| POST | `/api/tokens` | admin | recebe o token do contrato → `201 { token }` |
| GET | `/api/tokens/:id` | admin | `{ token }` |
| PATCH | `/api/tokens/:id` | admin | `{ "action": "revoke" }` |
| GET | `/api/proxy/{slug}/{data\|aas}[?qs]` | `Bearer <token do contrato>` | consumo P2P |
| GET | `/api/access-log?limit=50` | admin | `{ entries, stats }` |

### `POST /api/equipment`

```json
{
  "id": "oven",
  "name": "Heat Treatment Furnace",
  "baseUrl": "http://192.168.0.21:3004",
  "displayHost": "192.168.0.x",
  "eclassIrdi": "0173-1#01-...",
  "connectorId": "<connectorProfiles id>",
  "dataOwnerId": "<uid ou participantId>",
  "dataOwnerName": "plant1"
}
```

Obrigatórios: `id` (slug `^[a-z0-9][a-z0-9-]{0,63}$`), `name`, `baseUrl` (URL válida).

### `POST /api/tokens`

```json
{
  "token": "dsp_m2m_…",
  "federationId": "…", "federationName": "…",
  "assetId": "…", "assetName": "…",
  "equipmentType": "oven",
  "dataOwnerId": "…", "dataOwnerName": "…",
  "dataClientId": "…", "dataClientName": "…",
  "expiresAt": "2026-10-29T12:30:00.000Z",
  "governanceAcceptedAt": "2026-10-29T12:00:00.000Z",
  "contractRef": "<contractAgreements id>",
  "permissions": ["data", "aas"],
  "governance": {
    "policyId": "…",
    "accessTokenTtlMinutes": 30,
    "purposeBinding": false,
    "requiresManualApproval": false,
    "revocationMode": "ttl-expiry",
    "conditions": "…"
  }
}
```

Todos obrigatórios, exceto `governance`. `equipmentType` é o slug do CPS no
Sidecar; `permissions` aceita `"data"`, `"aas"` ou `"all"`.

### Persistência

Arquivos JSON em `.data/`: `equipment.json`, `tokens.json`, `access-log.json`
(últimas 1000 entradas). O Sidecar é stateful e precisa alcançar a LAN, por
isso não roda em serverless.

---

## 3. Dataspace (`dataspaceapp`) — rotas que alimentam o Sidecar

### Fluxo M2M (sem login; `X-M2M-Key` se `M2M_API_KEY` estiver definido)

**`POST /api/m2m/register`** — auto-registro de um CPS.

```json
{
  "name": "Heat Treatment Furnace",
  "baseUrl": "http://192.168.0.21:3004",
  "sidecarEndpoint": "https://algo.trycloudflare.com",
  "organization": "plant1",
  "equipmentSlug": "oven",
  "federation": { "create": { "name": "plant1 — Utilities", "type": "Open" } },
  "governance": { "accessTokenTtlMinutes": 15, "requiresManualApproval": false }
}
```

Colhe capacidades do CPS (`/api/data` + `/api/aas?submodel=OperationalData`),
faz upsert de conector → federação → compliance → ativo → governança e chama
`POST {sidecarEndpoint}/api/equipment`. Idempotente por `participantId`
(`urn:dataspace:participant:{organization}:{slug}`). Retorna
`{ participantId, connectorId, federation, assetId, governanceId, capabilities, sidecarRegistered, dataUrl }`.

**`GET /api/m2m/discover`** — `?capability=&equipmentType=&slug=&federationId=&q=&status=&exclude=&limit=`.
Só metadados; o `dataUrl` exige negociar antes.

**`POST /api/m2m/negotiate`**

```json
{
  "consumerParticipantId": "urn:dataspace:participant:plant1:cnc",
  "consumerName": "cnc",
  "targetSlug": "oven",
  "purpose": "compensação térmica"
}
```

- `purposeBinding` sem `purpose` → `422`;
- `requiresManualApproval` → `202 { status: "pending", requestId }` (cria `accessRequests`);
- senão: cria `contractAgreements` (`finalized`), gera `dsp_m2m_<hex>` com TTL da
  governança, chama `POST {sidecar}/api/tokens`, grava `accessTokens` e devolve:

```json
{
  "status": "granted",
  "token": "dsp_m2m_…",
  "tokenType": "Bearer",
  "dataUrl": "https://…/api/proxy/oven/data",
  "aasUrl": "https://…/api/proxy/oven/aas",
  "expiresAt": "…",
  "contractRef": "…",
  "sidecarTokenId": "…",
  "governance": { "…": "…" }
}
```

### Fluxo humano (UI com login Firebase)

| Momento | Chamada da UI | Rota da nuvem | Chamada ao Sidecar |
|---|---|---|---|
| Criação do ativo (`app/assets/create/page.tsx:396`) | `POST /api/sidecar/register-equipment` `{ idToken, sidecarUrl?, id, name, baseUrl, … }` | só aceita sidecar declarado em `connectorProfiles` do próprio usuário (isolamento multi-tenant) | `POST /api/equipment` |
| Aceite do contrato (`app/assets/[id]/page.tsx:1073`) | `POST /api/sidecar/push-token` `{ idToken, sidecarUrl, token, …campos do token }` | valida o `idToken` | `POST /api/tokens` |

### Webhook de rastreabilidade

`POST /api/sidecar/events` recebe o evento `proxy_access` do Sidecar
(`Authorization: Bearer <SIDECAR_ADMIN_SECRET>`) e grava em `accessLogs`.

---

## 4. Configuração do Sidecar para acessar os CPS locais

### 4.1 `.env.local`

```bash
# DEVE ser igual ao SIDECAR_ADMIN_SECRET do dataspaceapp
SIDECAR_ADMIN_SECRET=troque-por-um-segredo-forte

# (opcional) seed legado — só usado se .data/equipment.json não existir
# EQUIPMENT_CNC_URL=http://192.168.0.70:3001
# EQUIPMENT_PRESS_URL=http://192.168.0.8:3002
# EQUIPMENT_ROBOT_URL=http://192.168.0.9:3003

# (opcional) rastreabilidade de volta à nuvem
# DATASPACE_WEBHOOK_URL=https://<app>.vercel.app/api/sidecar/events
# DATASPACE_WEBHOOK_SECRET=<igual ao SIDECAR_ADMIN_SECRET do dataspaceapp>
```

### 4.2 Expor o Sidecar

```bash
npm run dev                                   # http://localhost:3100
cloudflared tunnel --url http://localhost:3100  # → https://algo.trycloudflare.com
```

A URL pública é o `sidecarEndpoint` do conector/ativo: a nuvem usa para empurrar
tokens e o consumidor usa para buscar dados. Se a URL efêmera mudar, basta
re-registrar os CPS (o register é idempotente).

### 4.3 Sequência

1. **Registro do CPS** — a nuvem faz `POST /api/equipment` com
   `baseUrl = http://<IP-LAN>:<porta>`; o Sidecar guarda `slug → baseUrl`.
2. **Contrato assinado** — a nuvem faz `POST /api/tokens`; o token fica `active`
   até `expiresAt` (expira sozinho na próxima leitura do store).
3. **Consumo** — `GET {sidecar}/api/proxy/{slug}/data` com `Authorization: Bearer <token>`.
   O proxy (`src/app/api/proxy/[...path]/route.ts`):
   1. confere se o CPS existe e está `active` (senão `404`);
   2. confere se o endpoint é `data` ou `aas` (senão `400`);
   3. confere o token: ausente/desconhecido/expirado → `401`; revogado → `403`;
   4. exige `token.equipmentType === slug` e permissão do endpoint (ou `all`) → senão `403`;
   5. faz `fetch(${baseUrl}/api/${endpoint}${qs})` com **`Authorization: Bearer demo`** (timeout 5 s; falha → `503 Equipment unreachable`);
   6. devolve o corpo com headers `X-Sidecar-Proxy`, `X-Token-Id`, `X-Contract-Ref`,
      `X-Data-Owner`, `X-Data-Client`, `X-Federation-Id`, `X-Governance-Policy`,
      `X-Response-Time-Ms`, `Cache-Control: no-store`;
   7. registra em `access-log.json`, incrementa `usageCount` e envia `proxy_access`
      ao webhook sem bloquear.
4. **Revogação** — `PATCH /api/tokens/:id { "action": "revoke" }` (no M2M, via
   `sidecarRevokeToken` em `lib/m2m.ts`).

```bash
# exemplo ponta a ponta
curl https://algo.trycloudflare.com/api/proxy/oven/data \
  -H "Authorization: Bearer dsp_m2m_…"
```

---

## 5. Pontos de atenção

- **`push-token` não confere o contrato.** No fluxo humano, quem gera o token e
  chama `/api/sidecar/push-token` é o navegador do consumidor; a rota só valida o
  `idToken`. Não verifica contrato, dono do ativo nem se o `sidecarUrl` é
  legítimo — qualquer usuário logado pode registrar um token próprio para
  qualquer ativo ou fazer a nuvem chamar uma URL arbitrária. O fluxo M2M não tem
  esse problema (o token é gerado no servidor).
- O Sidecar ignora `aasEndpoint`/`dataEndpoint` enviados no registro e sempre
  usa `{baseUrl}/api/data|aas`.
- `SIDECAR_ADMIN_SECRET` cai em `"admin"` se não estiver definido, nos dois lados.
- O trecho LAN Sidecar → CPS usa o token fixo `demo`, que os CPS aceitam mesmo
  com `EQUIPMENT_TOKEN` definido; a soberania depende de o CPS não ser acessível
  fora da LAN.
- O mascaramento por `displayHost` existe no Sidecar, mas nenhuma rota da nuvem
  envia esse campo.
