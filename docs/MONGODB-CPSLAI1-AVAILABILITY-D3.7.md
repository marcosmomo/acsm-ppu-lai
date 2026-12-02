# MongoDB CPS-LAI-01 — diagnóstico de disponibilidade D3.7

## Evidência observada

- O repositório não define MongoDB no `docker-compose.yml` e não contém binário,
  script de inicialização ou volume MongoDB gerenciado.
- Não foi encontrado serviço Windows, tarefa agendada ou instalação registrada.
- A query API usa `mongodb://127.0.0.1:27017`, conecta-se a `cpslai1_db` com
  `readPreference: secondaryPreferred` e `retryWrites: false` e não inicia o banco.
- Durante D3.6, 27017 apareceu transitoriamente sob PID 6464, permitiu leituras e
  desapareceu depois sem ação sobre esse PID. O processo terminou antes da D3.7;
  executável, linha de comando e dbPath não podem ser recuperados retroativamente.
- No início da D3.7 não havia listener 27017 nem processo `mongod`.
- Na inspeção final, o mesmo PID 6464 reapareceu escutando em
  `127.0.0.1:27017`. O executor não possui permissão para ler sua linha de
  comando, caminho ou serviço proprietário. Isso indica mecanismo externo ou
  supervisionado/intermitente, mas não permite identificar qual.

Conclusão: o MongoDB atual é dependência externa/transitória, não gerenciada pelo
projeto. A indisponibilidade ocorre quando esse processo externo deixa de escutar;
seu reaparecimento sob o mesmo PID sugere que ele permanece sob outra autoridade
ou superfície de execução. Não há evidência suficiente para atribuir a oscilação
a serviço, container ou comando específico.

## Procedimento mínimo proposto

1. Identificar com o responsável o mecanismo canônico existente (serviço Windows,
   container ou processo supervisionado), executável, configuração, dbPath,
   volume e backup. Não criar uma segunda instância em 27017.
2. Antes da fachada, confirmar que 127.0.0.1:27017 pertence ao PID/container
   esperado e que seu health check está saudável.
3. Confirmar, com credencial read-only quando disponível, que `cpslai1_db` existe.
4. Iniciar somente `start:query-api`; nunca usar `npm run init`, consumidores de
   ingestão ou testes de integração contra `cpslai1_db`.
5. Supervisão deve manter MongoDB disponível antes da query API e reiniciar a
   fachada após falha do banco. Registrar PID/container, horário e health check.
6. Em conflito de porta, origem desconhecida ou dbPath/volume não confirmado,
   parar e solicitar decisão; não matar nem substituir o processo encontrado.

Nenhuma instância, serviço, volume, schema ou documento foi criado ou modificado
durante este diagnóstico.
