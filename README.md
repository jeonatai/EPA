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
3. No **Painel administrativo**, cadastre pelo menos dois jogos em cada categoria. Escolha **Abrir votação agora** ou **Agendar votação**. No agendamento, preencha a abertura e o encerramento no horário UTC−03. Cada conta pode registrar uma escolha por categoria e trocá-la enquanto a votação estiver aberta. A área **Minha conta** mostra os votos da pessoa.
4. Se abrir manualmente, escolha **Encerrar e publicar resultados** ao final. Em uma edição agendada, a votação encerra e a apuração aparece automaticamente no horário configurado. O maior total vence em cada categoria. Em caso de empate na liderança, todos os jogos empatados aparecem. Categorias sem votos ficam sem vencedor.
5. Para publicar resultados já apurados em 2024 ou 2025, cadastre as categorias e preencha **Resultado histórico** antes de publicar a edição. Use **Nova edição** para criar os próximos anos.

A conta que ativou a administração é a titular. Em **Painel administrativo → Usuários cadastrados**, ela pode buscar contas e usar **Tornar admin**. Os administradores promovidos podem gerir as edições e votações. A gestão de usuários fica com a conta titular.

## Publicar a partir de um repositório no GitHub

Envie a pasta do projeto para um repositório do GitHub. O `.gitignore` exclui o banco e as fotos locais, o código de administração e os arquivos gerados.

1. O `wrangler.jsonc` configura o D1 para as contas e os votos e o Workers KV para as fotos. Para publicar em outra conta Cloudflare, crie um banco D1 e um namespace KV. Use `wrangler.example.jsonc` como modelo para inserir os IDs dos dois recursos.
2. Envie o `wrangler.jsonc` ao GitHub. Cadastre o código de administrador apenas como segredo do Worker.
3. Com o Wrangler autenticado na sua conta Cloudflare, inicialize o banco com `npx wrangler d1 migrations apply DB --remote`.
4. Conecte o repositório ao Cloudflare Workers, selecione a branch `main` e use `npx wrangler deploy` como comando de deploy. O Wrangler já executa `npm run build` antes do deploy.
5. Nas configurações do Worker, adicione um segredo `EPA_ADMIN_CODE` com um código forte. No endereço publicado, crie a conta que administrará o site e ative a função usando esse código.

A publicação usa um banco separado. Contas, votos e fotos do teste local ficam na pasta `.local` e não são enviados pelo Git.

Envie ao público o endereço `workers.dev` mostrado no painel do Cloudflare. Ao selecionar uma edição, você também pode copiar o endereço com o ano selecionado para compartilhar a votação ou os resultados daquela edição.

[Configuração do Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/) · [Integração com GitHub](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/)
