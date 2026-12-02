# Autorização administrativa local para publicação Data Space

O card Data Space usa uma credencial administrativa ACSM exclusiva. Ela não é a
`SIDECAR_ADMIN_SECRET`, a `M2M_API_KEY` nem um token ACSM de consulta. O servidor
valida a credencial com comparação em tempo constante e emite a sessão
`acsm_admin_session`, assinada e válida por 15 minutos. O cookie é `HttpOnly`,
`SameSite=Strict`, host-only e recebe `Secure` quando a requisição chega por
HTTPS. Logout elimina o cookie no navegador.

## Provisionamento

Configure no ambiente **server-side** do Next.js, nunca em `NEXT_PUBLIC_*`:

- `ACSM_DATA_SPACE_ADMIN_CREDENTIAL`: segredo aleatório forte de pelo menos 32
  caracteres (recomendado: 32 bytes aleatórios codificados em Base64URL).
- `ACSM_DATA_SPACE_ADMIN_SESSION_SECRET`: chave de assinatura aleatória e
  independente, com pelo menos 32 caracteres.
- `M2M_API_KEY`: chave M2M fornecida pelo operador do Data Space; permanece
  somente no servidor.

Para desenvolvimento Windows, armazene-os no `.env.local` ignorado pelo Git ou
em um gerenciador de segredos local. Gere os dois primeiros valores
independentemente com um gerador criptográfico ou gerenciador de senhas; não
reutilize senhas pessoais, `SIDECAR_ADMIN_SECRET` ou `M2M_API_KEY`. Restrinja o
ACL do arquivo ao usuário que executa o Next.js e administradores autorizados.
Não imprima, copie para tickets, logs, terminal compartilhado ou payloads.
Em produção, use o armazenamento de variáveis secretas da plataforma e HTTPS.

Se qualquer variável exigida estiver ausente, curta ou reutilizada, login e
publicação falham fechados. Cinco tentativas inválidas por origem dentro da
janela local de 15 minutos recebem rate limit; em implantação com múltiplas
instâncias, complemente com rate limit compartilhado no gateway/WAF.

## Rotação

1. Gere nova credencial e nova chave de sessão, ambas independentes.
2. Atualize as variáveis server-side e reinicie/reimplante o Next.js por processo
   operacional autorizado.
3. A troca da chave de sessão invalida imediatamente os cookies anteriores;
   a troca da credencial impede novos logins com o valor antigo.
4. Valide login, logout, expiração e bloqueio sem sessão antes de reabilitar o
   botão de publicação.
5. Revogue a credencial antiga no gerenciador de segredos e registre a rotação
   sem registrar os valores.

A publicação continua exigindo mesma origem, sessão válida e confirmação
explícita no corpo do POST. A rota de validação sensível também exige sessão.
Nenhum login ou consulta de status cria registro; somente a ação de publicação
confirmada chama o POST M2M.
