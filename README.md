# WIHD Milhas e Viagens · CRM

Site estático (GitHub Pages) + banco, login e funções no Supabase.
- Site: https://constantewagner-dot.github.io/Novo_CRM_WIHD/
- Repositório: https://github.com/constantewagner-dot/Novo_CRM_WIHD
- Supabase: https://wenlnoiqzaasuogvhuoq.supabase.co

## 1. Atualizar o site (sem colar nada)
Extraia o zip e, no GitHub, use *Add file › Upload files* arrastando **todo o conteúdo da pasta** (inclusive as pastas `supabase`, `scripts` e `.github`). Confirme com *Commit changes*.
O pacote **não inclui o `config.js`**: o seu, que já tem a chave, continua valendo. (`config.exemplo.js` é só um modelo.)

## 2. Banco e funções atualizados automaticamente (configuração única)
O arquivo `.github/workflows/supabase.yml` aplica o SQL pendente e publica as funções do Supabase a cada envio ao GitHub — sem copiar e colar SQL nem código.
1. Supabase › ícone da conta › **Access Tokens** › *Generate new token* › copie o token.
2. GitHub › repositório › **Settings › Secrets and variables › Actions › New repository secret**: nome `SUPABASE_ACCESS_TOKEN`, valor = o token.
3. Aba **Actions › Supabase (banco e funções) › Run workflow** (ou qualquer novo envio). Veja o resultado verde.
Scripts SQL já aplicados antes (manualmente) são reconhecidos e não são refeitos. Se o upload da pasta `.github` não for aceito, crie o arquivo pelo botão *Add file › Create new file* com o nome `.github/workflows/supabase.yml`.

Alternativa manual: cole `supabase/00_executar_tudo.sql` no SQL Editor (instalação nova) e publique as funções de `supabase/functions` pelo painel.

## 3. Primeiro uso
- Authentication › URL Configuration: *Site URL* e *Redirect URLs* = endereço do site.
- Crie o primeiro usuário em Authentication › Users (*Auto Confirm User*): ele vira administrador. Depois, crie os demais em **Colaboradores › + Novo colaborador**.
- Importar o backup antigo: abra `migrar.html` (uma vez) e depois apague-o. Nunca envie arquivos `backup*.json` ao GitHub.

## 4. WhatsApp: celular e aplicativo juntos
Em *WhatsApp › Configurar WhatsApp* (administrador):
- **QR code (Z-API):** o celular continua com o WhatsApp normal. Crie uma instância em z-api.io, cole ID, token e token de segurança, salve, *Conectar por QR code* e escaneie (WhatsApp › Aparelhos conectados), depois *Ativar recebimento*. O que você enviar pelo celular também aparece no CRM. Não é oficial da Meta: evite disparos em massa.
- **API oficial com coexistência:** o número fica no app *WhatsApp Business* e é conectado à Cloud API por um parceiro da Meta. Cole token e ID do número; assine `messages` e `smb_message_echoes`. Texto livre só até 24h após a última mensagem do cliente; depois, modelo aprovado.

## 5. Google Agenda
Crie um *Client ID OAuth (Aplicativo da Web)* no Google Cloud (ative a Google Calendar API; origem autorizada `https://constantewagner-dot.github.io`). Cole em *Agenda › Configurar Google* e cada usuário clica em *Conectar Google Agenda*.

## 6. Fluxo de venda (como funciona)
1. **CRM › card para "Aprovado"** abre a tela *Aprovar venda e gerar o fluxo*: data da venda, localizador, portal/site da emissão, valor final cobrado do cliente, custos (fornecedor, milhas, taxas), comissão da agência e do vendedor (em % ou R$), forma de pagamento, parcelas, primeiro vencimento e data em que o pagamento foi efetivado.
2. Em uma única operação o sistema cria: a **venda**, as **contas a receber** (parceladas), a **comissão a confirmar**, o **acompanhamento da viagem** (marcado NOVO) e o card de **Pós-Venda**.
3. **Financeiro › Comissões:** toda venda gera um card; ajuste comissão da agência e do vendedor (valor ou %) e confirme. Depois, *Pagar* lança a saída no caixa.
4. **Pacote de viagem:** em *Vendas*, o serviço "Pacotes de Viagem" abre a lista de itens (cada compra: onde comprou, valor, forma e data de pagamento). Cada item vira conta a pagar.
5. Lançamentos têm data da venda/compra, vencimento, data do pagamento efetivado e forma de pagamento (PIX, cartão, boleto, TED, dinheiro…).

## 7. Gestão de milhas (boas práticas)
- *Gestão de milhas › Visão geral:* milhas sob gestão, valor estimado, custo médio (CPM), milhas que vencem em 90 dias e **alertas** (vencimento, inatividade, falta de custo, limite de passageiros/ano, renovação de clubes).
- Por cliente: contas com categoria, vencimento, CPM médio, passageiros no ano, extrato, evolução do saldo e exportação CSV.
- Emissão com *conta de milhas usada* **debita o saldo automaticamente**. Nunca guarde senhas de programas no CRM.
- O portal do cliente mostra saldo, valor estimado, vencimentos, clubes, emissões, extrato e botão para solicitar cotação.

## 8. Mapa por data e roteiro completo
- **Mapa de viagens:** escolha a data (◀ ▶ ou Hoje). Hospedagens aparecem como 🏨 no ponto do hotel; voos mostram a rota origem → destino (azul = ida, vermelha tracejada = volta); clientes entre voos aparecem como 📍; cruzeiros 🚢 e transportes 🚗. Clique no ícone para o resumo, com o link **Ver roteiro completo** e **Abrir no CRM**. Para localizar bem, preencha origem, destino e o nome do hotel no acompanhamento.
- **Roteiro completo:** linha do tempo dia a dia, voos, hospedagens e outros serviços. É a mesma visão no CRM (*Acompanhamentos › Roteiro*), no portal do cliente (aba Viagens) e no link da viagem (`portal.html?t=…`). O campo *Informações para o cliente* de cada acompanhamento aparece no roteiro; as *notas internas* nunca aparecem. Valores e custos também nunca aparecem.
- Os componentes de um mesmo cliente são agrupados em uma viagem pela venda (ou por datas encadeadas).

## 9. Celular
O menu é retrátil (☰). Pelo navegador, use *Adicionar à tela inicial* para instalar com o logo.

## Segurança
Todas as tabelas têm RLS; só usuários ativos acessam; só o administrador exclui; financeiro só para admin e financeiro. A chave `anon/publishable` é pública por desenho; nunca coloque a `service_role` ou o token do Supabase em arquivos do site.
