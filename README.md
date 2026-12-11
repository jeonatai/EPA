# EPA 2026

Site de votação de jogos de tabuleiro. A edição de 2026 começa com a votação fechada. Os indicados e os resultados de 2025 e 2024 podem ser cadastrados pelo painel.

## Abrir no computador

1. Extraia todo o ZIP para uma pasta. Instale o [Node.js 24 ou superior](https://nodejs.org/), se necessário.
2. No Windows, abra **INICIAR-EPA.cmd** e mantenha a janela aberta. Se preferir, rode `npm start` no terminal, dentro da pasta extraída.
3. Acesse [http://localhost:4173](http://localhost:4173). O servidor local usa a pasta `.local` para guardar contas, votos e fotos entre sessões.

O arquivo `page.html` abre uma prévia visual. Use o endereço local para criar conta, administrar edições e votar. O projeto local roda sem instalar pacotes npm.

## Ativar a administração

1. Com o servidor aberto, crie sua conta em **Entrar → Criar conta**.
2. Abra `.local/admin-code` com um editor de texto. Em **Minha conta**, cole o conteúdo em **Código de administração** e selecione **Ativar administração**. Só a primeira conta que usa o código assume a função.
3. No **Painel administrativo**, cadastre pelo menos dois jogos em cada categoria e salve a edição com **Votação aberta**. Cada conta pode registrar uma escolha por categoria e trocá-la enquanto a votação estiver aberta.
4. Selecione **Resultados publicados** e salve para mostrar a contagem. Para as edições antigas, você também pode preencher **Resultado oficial ou vencedor** em cada categoria. Use **Nova edição** para criar os próximos anos.

## Publicar a partir de um repositório no GitHub

Envie a pasta do projeto para um repositório do GitHub. O `.gitignore` exclui o banco e as fotos locais, o código de administração e os arquivos gerados.

1. No Cloudflare, crie um banco D1 chamado `epa-2026` e um bucket R2 chamado `epa-2026-imagens`. Se usar outros nomes, ajuste os nomes na configuração.
2. Copie `wrangler.example.jsonc` para `wrangler.jsonc` e preencha o ID do banco D1. Envie esse arquivo de configuração ao GitHub. Mantenha o código de administrador fora do repositório.
3. Com o Wrangler autenticado na sua conta Cloudflare, inicialize o banco com `npx wrangler d1 migrations apply DB --remote`.
4. Conecte o repositório ao Cloudflare Workers, selecione a branch `main` e use `npx wrangler deploy` como comando de deploy. O Wrangler já executa `npm run build` antes do deploy.
5. Nas configurações do Worker, adicione um segredo `EPA_ADMIN_CODE` com um código forte. No endereço publicado, crie a conta que administrará o site e ative a função usando esse código.

A publicação usa um banco separado. Contas, votos e fotos do teste local ficam na pasta `.local` e não são enviados pelo Git.

[Configuração do Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/) · [Integração com GitHub](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/)
