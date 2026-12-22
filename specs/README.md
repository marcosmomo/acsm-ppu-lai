# Especificações do ACSM-PPU-LAI

**Status:** APPROVED — Researcher Approved  
**Versão documental:** 1.0  
**Data efetiva da aprovação:** 2026-12-15  
**Autoridade de aprovação:** RESEARCHER  
**Abordagem:** Spec-Driven Development (SDD) adaptado a projeto brownfield

**Histórico:** SDD-01 e SDD-01.1 concluídas. A versão 1.0 foi formalmente aprovada pelo pesquisador em 2026-12-15 como referência documental inicial para a adoção do SDD. A aprovação documental não constitui validação experimental das funcionalidades.

## Finalidade

Este diretório organiza a adoção prospectiva de SDD no projeto existente ACSM-PPU-LAI. A finalidade é consolidar a documentação técnica, explicitar comportamentos esperados, manter rastreabilidade entre decisões e evidências e preparar a verificação técnica e a validação experimental no Laboratório de Automação Industrial (LAI) da UFSC.

O protótipo não foi originalmente desenvolvido utilizando SDD. A adoção desta abordagem não substitui a metodologia científica da tese, nem transforma evidência de software em evidência experimental. Ela oferece disciplina documental para apoiar a questão de pesquisa: **“Como automatizar o gerenciamento do ciclo de vida de sistemas de manufatura de processos discretos compostos por sistemas ciberfísicos autônomos?”** O escopo permanece restrito à consolidação de uma arquitetura de controle orientada por dados para apoiar Plug, Play e Unplug dos CPS.

A fonte prioritária dos requisitos científicos é constituída pela questão de pesquisa, pelos objetivos, pelas propriedades e pelos requisitos do modelo proposto na tese. A Constitution estabelece restrições arquiteturais para sua realização. O código, as configurações não sensíveis e as evidências experimentais permitem verificar aderência, implementação e lacunas, mas não constituem, isoladamente, fonte suficiente para derivar requisitos científicos.

## Organização

| Local | Conteúdo | Situação nesta etapa |
| --- | --- | --- |
| `00-constitution/constitution.md` | Princípios permanentes e restrições arquiteturais | Proposta inicial sujeita à aprovação |
| `01-architecture/prototype-baseline.md` | Estado AS-IS, evidências e maturidade do protótipo | Levantamento focal de leitura |
| Etapas futuras | Especificações individuais, requisitos rastreáveis e plano de validação no LAI | Fora do escopo desta etapa |

## Elaboração e aprovação

1. Uma especificação é elaborada prioritariamente a partir da questão de pesquisa, dos objetivos, das propriedades e dos requisitos do modelo proposto na tese, respeitando a Constitution aprovada e utilizando evidências do repositório e do LAI para verificar aderência, implementação e lacunas.
2. Hipóteses, fatos implementados, verificações técnicas e resultados experimentais devem aparecer separados. Lacunas devem ser declaradas, não preenchidas por inferência.
3. A proposta é revisada quanto a escopo científico, segurança, governança, rastreabilidade e critérios de aceitação.
4. O pesquisador é o responsável por aprovar, rejeitar ou solicitar revisão dos documentos. A aprovação documental autoriza seu uso como referência, mas não constitui validação experimental nem autorização operacional.
5. Após aprovação, novas implementações devem ser orientadas pela especificação aprovada e vinculadas aos respectivos requisitos e critérios de aceitação.
6. Correções emergenciais são permitidas quando necessárias à segurança, integridade ou continuidade do protótipo, desde que tenham justificativa, impacto, evidência e regularização documental registrados posteriormente.
7. Requisitos científicos não devem ser inferidos exclusivamente da implementação brownfield; divergências entre tese, especificação, código e evidência devem ser registradas para decisão do pesquisador.

## Especificação, implementação, verificação e validação

- **Especificação** define comportamento, fronteiras, pré-condições, critérios de aceitação e evidências requeridas.
- **Implementação** materializa total ou parcialmente o comportamento. A existência de código não prova que o comportamento foi verificado nem que funcionou no LAI.
- **Verificação** compara implementação e especificação por inspeção, testes, análise de contratos ou ensaio técnico controlado.
- **Validação experimental** avalia o comportamento no contexto experimental definido, com critérios previamente aprovados, configuração registrada e evidências reproduzíveis.

Cada entrega futura deverá declarar separadamente seu estado de implementação, verificação e validação experimental. Testes automatizados podem sustentar verificação técnica, mas não substituem validação física.

## Versionamento e rastreabilidade

- Os princípios usam identificadores permanentes `CONST-nn`; sua redação pode evoluir, mas o identificador não deve ser reutilizado com outro significado.
- Requisitos futuros deverão receber identificadores permanentes e relacionar especificação, componente, commit ou versão, teste, experimento e evidência.
- Alterações documentais deverão registrar status, data, autor ou responsável, justificativa e referências afetadas. Alterações substantivas exigem nova aprovação do pesquisador.
- A baseline registra branch, commit e existência de mudanças locais. Uma baseline futura deve apontar explicitamente sua antecessora e o conjunto de alterações.
- Credenciais, tokens, senhas e segredos não constituem evidência e não devem ser registrados em documentos ou no Git.

## Próximas etapas

A próxima etapa será **SDD-02 — Requirements**, fundamentada no modelo proposto na tese. Nela poderão ser elaborados requisitos e especificações individuais dos comportamentos prioritários, uma matriz formal de rastreabilidade e os fundamentos do futuro plano de verificação e validação experimental no LAI. Esse trabalho deverá definir previamente critérios de aceitação, CPS e versões envolvidos, pré-condições, procedimentos, dados, proveniência, riscos, resultados esperados e limitações. A publicação, descoberta, negociação, contratação e consumo federado permanecerão manuais quando forem executados para produção de evidências da tese, salvo autorização explícita do pesquisador. A etapa SDD-02 não é iniciada por esta aprovação.
