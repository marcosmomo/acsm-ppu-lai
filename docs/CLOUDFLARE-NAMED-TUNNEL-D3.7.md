# Named Cloudflare Tunnel — preparação D3.7

**Estado:** configuração preparada; nenhum login, túnel, DNS ou chamada externa
foi executado. O executável local confirmado é
`C:\Program Files (x86)\cloudflared\cloudflared.exe`, versão `2026.10.6`.

Na inspeção final surgiu um processo externo `cloudflared` PID 15240, inacessível
ao usuário do executor, escutando apenas em `127.0.0.1:20241` e tentando conexão
com `198.41.192.47:7844`. Ele não foi iniciado, configurado nem interrompido pela
D3.7. Sua linha de comando, tunnel ID, hostname e proprietário precisam ser
identificados pelo operador antes de qualquer novo túnel; não se deve presumir
que esse processo pertença ao ACSM-PPU-LAI.

## Limite de exposição

O template desta etapa é
[`../config/cloudflared-cpslai1.example.yml`](../config/cloudflared-cpslai1.example.yml).
O único origin permitido é `http://127.0.0.1:3100`. O filtro aceita somente as
APIs contratuais do Sidecar e o fallback devolve 404. A interface `/`, a fachada
3101, MongoDB 27017, MQTT 1883/8883 e OPC UA 4840 não possuem ingress. Firewall
local deve continuar bloqueando essas portas fora do loopback/LAN aprovada.

## Controles obrigatórios antes do primeiro `run`

1. Usar hostname dedicado no domínio aprovado, sem Quick Tunnel.
2. Criar aplicação Cloudflare Access do tipo Service Auth para o hostname.
3. Exigir Service Token ou mTLS do control plane para `/api/equipment`,
   `/api/tokens`, `/api/access-log` e `/api/status`, além do Bearer administrativo
   do Sidecar. O segredo do Sidecar não substitui Access.
4. Definir como consumidores do proxy apresentarão identidade Cloudflare. Se não
   puderem enviar Service Token ou certificado mTLS, `/api/proxy/*` permanece
   bloqueado até existir política equivalente aprovada.
5. WAF: negar métodos fora da matriz REST; aplicar rate limiting por path; limitar
   body; bloquear scanners/bots; nunca registrar `Authorization`, tokens ou
   payload industrial.
6. Manter `SIDECAR_ALLOWED_ORIGINS` restrito. CORS não autentica chamadas M2M.
7. Manter webhook ausente e credenciais upstream específicas por CPS.
8. Guardar configuração, JSON de credenciais e Service Token fora do Git, com
   ACL exclusiva da conta de serviço do túnel.

## Comandos preparados — não executados

Os placeholders não são credenciais e só devem ser substituídos em janela
aprovada:

```powershell
# Provisionamento externo, uma única vez
cloudflared tunnel login
cloudflared tunnel create <TUNNEL_NAME_APPROVED>
cloudflared tunnel route dns <TUNNEL_NAME_APPROVED> <SIDECAR_HOSTNAME_APPROVED>

# Validação local do arquivo antes de conectar
cloudflared tunnel --config <PROTECTED_CONFIG_PATH> ingress validate
cloudflared tunnel --config <PROTECTED_CONFIG_PATH> ingress rule https://<SIDECAR_HOSTNAME_APPROVED>/api/status
cloudflared tunnel --config <PROTECTED_CONFIG_PATH> ingress rule https://<SIDECAR_HOSTNAME_APPROVED>/

# Inicialização planejada
cloudflared tunnel --config <PROTECTED_CONFIG_PATH> run <TUNNEL_NAME_APPROVED>
```

O teste de regra deve selecionar 3100 para `/api/status` e `http_status:404`
para `/`.

## Rollback preparado

1. Parar somente o processo/serviço `cloudflared` deste túnel.
2. Confirmar ausência de conexões no painel Cloudflare.
3. Remover primeiro a rota DNS dedicada no tenant aprovado.
4. Revogar Service Tokens/certificados usados no teste.
5. Rotacionar `SIDECAR_ADMIN_SECRET` se apresentado externamente.
6. Revogar tokens negociados e preservar logs sanitizados.
7. Somente depois do DNS removido, e com autorização destrutiva específica,
   excluir o Named Tunnel.

Não há comando automático de rollback nesta etapa para evitar remoção acidental
de DNS, credenciais ou túneis de terceiros.

## Gate

Preparar tenant, Access e WAF é permitido. Executar `tunnel run` continua
**NO-GO** até o contrato M2M confirmar coleta de capacidades via Sidecar, o
MongoDB possuir procedimento operacional estável, o PID 15240 ser atribuído ou
encerrado por seu proprietário e existir janela com rollback.
