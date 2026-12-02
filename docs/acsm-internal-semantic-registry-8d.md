# ACSM internal semantic registry — Etapa 8D

**Status:** proposta documental, não aplicada aos AAS.  
**Escopo:** oito declarações prioritárias CPS-LAI-01/02/03.  
**ECLASS:** todas as correspondências permanecem `ECLASS_PENDING`; nenhum IRDI foi atribuído.

## Convenções e limites

- `urn:acsm:ppu-lai:semantics:v1:...` é o namespace interno proposto para identificadores semânticos ACSM. Não é IRDI, não é publicado pelo ECLASS e ainda não possui serviço de resolução registrado. Antes de uso operacional, a ACSM deve assumir e documentar a autoridade sobre esse namespace, sua persistência e política de versionamento.
- O sufixo `/v1/` identifica a versão da definição semântica, não a revisão do AAS nem a versão física do CPS. Mudança de significado exige novo identificador/versionamento e revisão de compatibilidade.
- As definições abaixo descrevem apenas o que os documentos AAS atuais sustentam. Nenhuma afirmação de polaridade elétrica, princípio de sensor, movimento observado ou validação em campo é inferida dos nomes dos tags.
- Unidade `—` significa que a propriedade é booleana/string e não tem unidade física declarada. Status `NOT_CONFIRMED` indica que o binding consta documentalmente no AAS, mas este artefato não repete validação no equipamento.
- Os conceitos ACSM não substituem nem preenchem uma futura referência ECLASS. Se não houver conceito ECLASS adequado após pesquisa na edição selecionada, manter a semântica ACSM e documentar a decisão.

## Registro de conceitos

| ID interno proposto | CPS / caminho AAS preservado | Definição operacional interna proposta | Tipo AAS / unidade | Binding documentado | Validação física | ECLASS |
|---|---|---|---|---|---|---|
| `urn:acsm:ppu-lai:semantics:v1:cpslai1:piece-at-entry` | CPS-LAI-01 / `OperationalData/PieceAtEntry` | Indicação lógica declarada pelo AAS para a condição “peça detectada na entrada” da estação. O significado de `true`, a polaridade elétrica e a condição física que ativa o sensor ainda não foram confirmados nesta etapa. | `xs:boolean` / — | `G1BG1`; `ns=3;s="G1BG1"`; `%I0.0`; READ | `DOCUMENTED_BINDING_NOT_REVALIDATED`; `PHYSICAL_MEANING_PENDING` | `ECLASS_PENDING` |
| `urn:acsm:ppu-lai:semantics:v1:cpslai1:piece-at-middle` | CPS-LAI-01 / `OperationalData/PieceAtMiddle` | Indicação lógica declarada pelo AAS para a condição “peça detectada na posição intermediária”. Posição física de referência, significado de `true` e polaridade ainda requerem confirmação. | `xs:boolean` / — | `G1BG2`; `ns=3;s="G1BG2"`; `%I0.1`; READ | `DOCUMENTED_BINDING_NOT_REVALIDATED`; `PHYSICAL_MEANING_PENDING` | `ECLASS_PENDING` |
| `urn:acsm:ppu-lai:semantics:v1:cpslai1:piece-at-exit` | CPS-LAI-01 / `OperationalData/PieceAtExit` | Indicação lógica declarada pelo AAS para a condição “peça detectada na saída”. O próprio mapeamento registra `SignalLogic=REVERSE_LOGIC`; a relação entre nível OPC UA e presença física precisa ser confirmada antes de interpretar o booleano. | `xs:boolean` / — | `G1BG3`; `ns=3;s="G1BG3"`; `%I0.2`; READ; `REVERSE_LOGIC` | `DOCUMENTED_BINDING_NOT_REVALIDATED`; `POLARITY_AND_PHYSICAL_MEANING_PENDING` | `ECLASS_PENDING` |
| `urn:acsm:ppu-lai:semantics:v1:cpslai1:slide-retracted` | CPS-LAI-01 / `OperationalData/SlideRetracted` | Indicação lógica declarada pelo AAS para a condição “slide recuado”. Ainda não se determina se o sinal representa posição medida, fim de curso, comando ou outro estado correlato. | `xs:boolean` / — | `C2BG1`; `ns=3;s="C2BG1"`; `%I0.4`; READ | `DOCUMENTED_BINDING_NOT_REVALIDATED`; `SENSOR_ROLE_AND_POLARITY_PENDING` | `ECLASS_PENDING` |
| `urn:acsm:ppu-lai:semantics:v1:cpslai1:slide-extended` | CPS-LAI-01 / `OperationalData/SlideExtended` | Indicação lógica declarada pelo AAS para a condição “slide estendido”. Ainda não se determina se o sinal representa posição medida, fim de curso, comando ou outro estado correlato. | `xs:boolean` / — | `C2BG2`; `ns=3;s="C2BG2"`; `%I0.5`; READ | `DOCUMENTED_BINDING_NOT_REVALIDATED`; `SENSOR_ROLE_AND_POLARITY_PENDING` | `ECLASS_PENDING` |
| `urn:acsm:ppu-lai:semantics:v1:cpslai1:magazine-feed-sensor` | CPS-LAI-01 / `OperationalData/MagazineFeedSensor` | Indicação booleana nomeada pelo AAS como sensor de alimentação do magazine. A condição física representada — por exemplo, presença de peça, disponibilidade de material ou evento de alimentação — não está suficientemente definida e permanece pendente. | `xs:boolean` / — | `C2BG3`; `ns=3;s="C2BG3"`; `%I0.6`; READ | `DOCUMENTED_BINDING_NOT_REVALIDATED`; `PHYSICAL_MEANING_AND_POLARITY_PENDING` | `ECLASS_PENDING` |
| `urn:acsm:ppu-lai:semantics:v1:cpslai2:operation-mode-derived` | CPS-LAI-02 / `OperationalData/OperationMode` | Resultado textual da derivação ACSM do modo de operação, baseada exclusivamente nos marcadores documentados `sys_man`, `sys_sup` e `sys_man2`. Não é o mesmo que lifecycle phase nem operational state. O domínio de saída, tratamento de combinações simultâneas e condições inválidas devem ser especificados. | `xs:string` / — | Marcadores: `ns=3;s="sys_man"`, `ns=3;s="sys_sup"`, `ns=3;s="sys_man2"` (booleanos segundo o AAS) | `MARKER_EVIDENCE_DOCUMENTED`; `DERIVATION_DOMAIN_AND_RUNTIME_REVALIDATION_PENDING` | `ECLASS_PENDING`; interpretação/derivação ACSM identificada como conceito interno |
| `urn:acsm:ppu-lai:semantics:v1:cpslai3:operating-mode-raw` | CPS-LAI-03 / `OperationalData/OperatingModeRaw`; binding relacionado em `FieldIOMapping/OperatingMode` | Valor inteiro bruto de modo operacional (`8` no documento). O AAS declara `Int32` para o NodeId `OperatingMode`; a enumeração, unidade (não aplicável se for código) e relação com `OperationalData/OperationMode` (`xs:string`) ainda não estão definidas de forma rastreável. | `OperatingModeRaw`: `xs:integer`; binding: `Int32`; unidade — | `OperatingMode`; `ns=3;s=OperatingMode`; READ; `EvidenceStatus=CONFIRMED` | `BINDING_MARKED_CONFIRMED_IN_AAS`; `VALUE_DOMAIN_AND_PROPERTY_ALIGNMENT_PENDING` | `ECLASS_PENDING` |

## Matriz de cobertura e pendências de laboratório

| Grupo | Cobertura documental atual | Confirmação necessária no LAI | Critério para fechar a pendência |
|---|---|---|---|
| CPS-LAI-01: seis sinais | Há tag, NodeId, endereço PLC e READ no AAS; cinco nomes indicam estados de peça/slide e um é denominado sensor de alimentação. | Confirmar equipamento/sensor de origem; variável física observada; estado elétrico ativo/inativo; significado de `true`; localização mecânica; lógica de `G1BG3`; e o que `C2BG3` detecta. | Evidência de leitura controlada e inspeção/documentação técnica autorizada, registrando condição física observada para ambos os estados sem acionar operação perigosa. |
| CPS-LAI-02: modo derivado | O AAS descreve três marcadores booleanos para Manual/Automatic/Step-by-Step e seu uso como evidência para derivar `OperationMode`. | Confirmar valores em cada posição, comportamento de combinações concorrentes/nenhuma selecionada e derivação executada pelo runtime. | Tabela de verdade validada e associada à implementação de derivação, com timestamp/evidência de leitura; não inferir apenas a partir do texto das descrições. |
| CPS-LAI-03: modo | `FieldIOMapping/OperatingMode` marca o binding como `Int32`, READ e CONFIRMED; `OperationalData` contém `OperatingModeRaw` (`xs:integer`) e `OperationMode` (`xs:string`). Outros sinais de processo não estão confirmados. | Confirmar domínio/enumeração OPC UA, qual campo é a fonte direta, mapeamento inteiro→texto, valores inválidos e identidade entre `OperatingMode`, `OperatingModeRaw` e `OperationMode`. | Browse/read autorizado e documentação do servidor/PLC que forneça enumeração e ligação inequívoca entre caminho AAS, NodeId e interpretação. |
| ECLASS | Nenhum IRDI confirmado na Etapa 8C; pesquisa deve verificar propriedade e edição Basic 16.0 (en). | Após semântica física confirmada, comparar nome, definição, tipo e unidade do registro ECLASS. | Marcar `ECLASS_VERIFIED` somente com registro ECLASS 16.0 verificável e definição compatível; caso contrário manter `ECLASS_PENDING` ou justificar `ACSM_INTERNAL_CONCEPT`. |

## Proposta de representação AAS V3.2 (não aplicada)

Preservar todos os `idShort` atuais. Em uma revisão futura controlada, associar `semanticId` ao elemento de propriedade existente, usando referência externa global para o identificador ACSM; o `ConceptDescription` correspondente deve ter o mesmo `id` interno e categoria `PROPERTY`. Exemplo ilustrativo para `PieceAtEntry`:

```json
{
  "modelType": "Property",
  "idShort": "PieceAtEntry",
  "valueType": "xs:boolean",
  "value": "false",
  "semanticId": {
    "type": "ExternalReference",
    "keys": [
      {
        "type": "GlobalReference",
        "value": "urn:acsm:ppu-lai:semantics:v1:cpslai1:piece-at-entry"
      }
    ]
  }
}
```

Adicionar separadamente ao ambiente AAS a descrição de conceito, por exemplo:

```json
{
  "modelType": "ConceptDescription",
  "id": "urn:acsm:ppu-lai:semantics:v1:cpslai1:piece-at-entry",
  "idShort": "ACSM_CPSLAI1_PieceAtEntry",
  "description": [
    {
      "language": "en",
      "text": "Logical indication declared for the condition that a piece is detected at the station entry; active polarity and physical detection condition remain to be validated."
    }
  ],
  "category": "PROPERTY"
}
```

Esse exemplo intencionalmente não afirma IRDI, `embeddedDataSpecifications` IEC 61360 ou validação física. Ao fechar a definição, revisar a descrição para retirar a ressalva somente se houver evidência. Se o conceito interno for mantido, a ACSM deve documentar o dicionário e as regras de resolução. Uma referência ECLASS confirmada no futuro deve ser registrada como ECLASS, distinta deste namespace, sem reutilizar o identificador interno como se fosse IRDI.

### Evolução e compatibilidade

O AAS não foi alterado. A inclusão futura de `semanticId` em `Capabilities` ou `Services` merece avaliação de compatibilidade com Evolution, que usa referências semânticas quando disponíveis e identidade técnica por caminho quando ausentes. Este registro limita-se às oito propriedades acima; não propõe mudanças no extrator, normalizador ou algoritmo de comparação.

## Fontes e evidência

- AAS oficiais utilizados como evidência local: `cps-defs/official-history/cps-defs/cps-lai-01-aas-acsm-compatible-revised.json`, `cps-lai-02-aas-acsm-compatible-revised.json` e `cps-lai-03-aas-acsm-compatible-revised.json`.
- Referência para forma de `semanticId`, `ConceptDescription` e dados IEC 61360: [IDTA Part 1 — Metamodel](https://industrialdigitaltwin.org/en/wp-content/uploads/sites/2/2025/08/IDTA-01001-3-1-1_AAS-Specification_Part1_Metamodel.pdf) e [IDTA Part 3a — Data Specification IEC 61360](https://industrialdigitaltwin.org/en/content-hub/aasspecifications/specification-of-the-asset-administration-shell-part-3a-data-specification-iec-61360-idta-number-01003-a).
- ECLASS permanece em aberto: [pesquisa ECLASS Basic/Advanced](https://eclass.eu/en/eclass-standard/search-content), [IRDI](https://eclass.eu/support/technical-specification/structure-and-elements/irdi).
