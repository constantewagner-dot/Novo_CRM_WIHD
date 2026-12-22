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

## 6. Celular
O menu é retrátil (☰). Pelo navegador, use *Adicionar à tela inicial* para instalar com o logo.

## Segurança
Todas as tabelas têm RLS; só usuários ativos acessam; só o administrador exclui; financeiro só para admin e financeiro. A chave `anon/publishable` é pública por desenho; nunca coloque a `service_role` ou o token do Supabase em arquivos do site.
