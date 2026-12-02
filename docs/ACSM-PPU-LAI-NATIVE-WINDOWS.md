# ACSM-PPU-LAI: operação local nativa no Windows

Este procedimento inicia somente os componentes locais do LAI. Não inicia
Docker, MySQL, Cloudflare Tunnel nem executa operações Plug/Play/Unplug. Os
Stores JSON de Governance, HCM e Evolution permanecem como fonte atual e não
são migrados por este procedimento.

## Dependências e endereços

| Componente | Endereço/Store | Processo/serviço |
| --- | --- | --- |
| MongoDB Windows | `127.0.0.1:27017` | serviço Windows `MongoDB` |
| Mosquitto LAI | `127.0.0.1:1885` (MQTT), `127.0.0.1:9003` (WebSocket) | serviço Windows `mosquitto`, configuração LAI isolada |
| Persistência CPS-LAI-01 | `127.0.0.1:3011/health` | Node.js; Mongo `cpslai1_db`; MQTT autenticado |
| API AAS/Data CPS-LAI-01 | `127.0.0.1:3101` | Node.js; somente leitura; Bearer obrigatório |
| Cognição CPS-LAI-01 | sem listener HTTP | Node.js; lê tópicos operacionais e publica conhecimento |
| Aplicação ACSM | `127.0.0.1:3000` | Next.js; backend MQTT autenticado por SSE |

Não use `localhost:1883`, endereços `host.docker.internal`, IPs de bridge,
credenciais do broker ACSM-Main, nem URLs de containers. A cognição agora usa
`mqtt://127.0.0.1:1885` como padrão; credenciais devem ser injetadas em memória
por um mecanismo local protegido, nunca colocadas em argumentos de processo,
no navegador ou neste documento.

## Inicialização segura

1. Em PowerShell administrativo, consulte os serviços e portas antes de iniciar
   qualquer coisa:

   ```powershell
   Get-Service MongoDB, mosquitto
   Get-NetTCPConnection -State Listen -LocalPort 27017,1885,9003,3011,3101,3000 -ErrorAction SilentlyContinue
   ```

   Inicie `MongoDB` e `mosquitto` somente se estiverem parados e suas portas
   estiverem livres. Não inicie uma segunda instância de broker ou MongoDB.

2. Em sessões separadas, carregue as variáveis de ambiente do cofre/arquivo
   local protegido (sem imprimir seus valores) e inicie os processos Node
   nativos. Valores mínimos:

   - Persistência: `PERSISTENCE_ENABLE_MQTT=true`,
     `MONGODB_URI=mongodb://127.0.0.1:27017`,
     `MONGODB_DATABASE=cpslai1_db`, `MQTT_URL=mqtt://127.0.0.1:1885`,
     `MQTT_USERNAME`/`MQTT_PASSWORD` e caminhos de spool em diretório local
     protegido. Comando: `npm start --prefix services/cps-lai-01-persistence`.
   - API de consulta: `CPSLAI1_QUERY_API_ENABLED=true`,
     `CPSLAI1_QUERY_API_HOST=127.0.0.1`, `CPSLAI1_QUERY_API_PORT=3101`,
     `CPSLAI1_QUERY_API_PROFILE=production`,
     `CPSLAI1_QUERY_API_AUTH_MODE=bearer`, token forte e Mongo local. Comando:
     `npm run start:query-api --prefix services/cps-lai-01-mongodb`.
   - Cognição: `CPSLAI1_COGNITIVE_ENABLED=true`,
     `MQTT_URL=mqtt://127.0.0.1:1885`, credenciais dedicadas e
     `CPSLAI1_HISTORY_BASE_URL=http://127.0.0.1:3011`. Comando:
     `npm start --prefix services/cps-lai-01-cognitive`.
   - Next.js: `npm run dev` (bind configurado em `127.0.0.1`) ou build/start
     local. Não publique a porta na rede.

   Cada processo deve possuir credencial MQTT própria e ACL limitada aos
   tópicos necessários. Não habilite ingestão MQTT de CPS-LAI-02/03 antes do
   comissionamento físico desses equipamentos.

3. Verifique `/health` da persistência (Mongo pronto, MQTT conectado e fila
   pendente), AAS/Data em 3101 usando Bearer, a interface Next e a conexão SSE
   autenticada. `/api/data` pode legitimamente retornar
   `state=unavailable`, `timestamp=null` enquanto não houver evidência física
   recente e elegível; não use fixtures como estado físico.

4. Para validar ingestão sem produção, rode somente
   `npm run test:ingestion --prefix services/cps-lai-01-mongodb`. O teste cria
   broker em porta efêmera e banco `cpslai1_db_test_*`, e remove somente esse
   banco de teste aleatório ao terminar. Nunca publique fixtures em tópicos
   operacionais `cpslai1/*`.

## Verificação de independência

O runtime ativo da persistência CPS-LAI-01 usa MongoDB e Mosquitto locais; seu
health não depende de MySQL. Containers históricos do LAI podem permanecer
parados com volumes preservados. Não os remova. Antes de qualquer operação
Docker, identifique o container e confirme que pertence somente ao LAI; não
pare containers ACSM-Main.

Stores JSON existentes de Governance, HCM sistêmica e Evolution devem ser
mantidos como estão. Esta inicialização não executa migração, reconciliação ou
transição de ciclo nesses Stores.

## Limites observados na validação

O Next.js já em execução respondeu localmente, mas seu listener atual foi
observado em `::`, não apenas em loopback. O script de inicialização do projeto
usa hostname `127.0.0.1`; para aplicar esse bind ao processo atual, faça uma
parada e reinicialização controlada do Next e confirme a porta livre antes.
Até essa correção, não considere o host isolado de acesso pela rede.
