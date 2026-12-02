# CPS-LAI-03 Federated Agent (N1)

Serviço experimental de execução única para o fluxo federado CPS-LAI-03 → CPS-LAI-02. O N1 resolve as identidades por Discovery, aplica a política local, consulta a oferta, negocia com credenciais M2M próprias, confirma o Agreement e lê `cognitive` pelo proxy do Sidecar. O N2 avalia uma captura local autorizada do N1 sem rede e sem persistência no HCM ou CPS.

O N1 inicia bloqueado. Para uma execução real previamente autorizada, configure credenciais dedicadas e flags explícitas em `.env.local`; na raiz execute `npm run experiment:n1`. Cada processo faz no máximo uma tentativa.

Para capturar o conteúdo cognitivo durante uma execução N1 autorizada, habilite também `CPSLAI3_AGENT_CAPTURE_COGNITIVE=true`. A captura permanece desativada quando a variável está ausente ou `false`. Antes de Discovery/Offer/Negotiate, o N1 verifica se o destino já existe; após leitura HTTP 200, grava o corpo JSON original sem conversão no campo `payload`, junto apenas aos metadados de origem do N1. A criação usa modo exclusivo e permissões restritas (`0600` onde suportado); no Windows, o arquivo herda a ACL da pasta local. A captura contém dados cognitivos e deve permanecer no ambiente local.

O caminho é fixo em `input/n1-cognitive.json`, ignorado pelo Git. Arquivo preexistente bloqueia a execução antes de qualquer chamada remota, e a gravação exclusiva também impede sobrescrita em caso de corrida. Respostas com chaves ou valores que aparentem conter token, segredo, Bearer ou credenciais são recusadas, sem alterar o payload.

Execução de captura futura, após autorização explícita e com as três flags `LIVE_ENABLED`, `NEED_COGNITIVE` e `CAPTURE_COGNITIVE` ativadas no `.env.local`:

```powershell
npm run experiment:n1
```

O N1 sempre negocia para a execução atual e valida Agreement/expiração antes de ler; não reutiliza token salvo. A captura não inicia o N2 automaticamente.

## N2: integração cognitiva experimental

O arquivo produzido pelo N1 mantém a resposta real intacta em `payload` e adiciona o envelope de proveniência:

```text
{
  "source": {
    "provider": "cpslai2",
    "consumer": "cpslai3",
    "resourceId": "cognitive",
    "assetId": "<assetId da captura>",
    "contractRef": "ao1CDx262bLizgMt8GHd"
  },
  "capturedAt": "<timestamp ISO-8601>",
  "payload": <corpo JSON original recebido, preservado sem transformação>
}
```

O avaliador lê listas/respostas envelopadas ou um envelope cognitivo único dentro de `payload`, sem transformar o conteúdo capturado. Ele preserva proveniência e referências, identifica duplicações e conflitos por identidade, e inclui registros de outra estação como evidência complementar somente quando existe relação explícita com Sorting Station. Rótulos OEE coincidentes, por si só, não demonstram relevância.

Na raiz do repositório, execute `npm run experiment:n2`. A saída `evidence/n2-*.json` contém classificações, justificativas e referências, sem copiar o conteúdo cognitivo. Arquivos de captura e evidências estão ignorados pelo Git.

A captura N1 atualmente disponível neste workspace é somente o resumo de execução (HTTP 200 e contagem 50); ela não contém os registros. Assim, o N2 ficará bloqueado até que uma captura autorizada seja fornecida localmente. O N2 nunca faz nova negociação nem consulta externa.

Não há agendador, repetição automática, acesso direto ao CPS ou reaproveitamento da sessão/configuração da ACSM.
