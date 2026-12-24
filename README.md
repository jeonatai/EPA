# EPA 2026

Site de votação de jogos de tabuleiro. A edição de 2026 começa com a votação fechada e permite consultar os indicados e suas galerias. O histórico de 2024 e 2025 já vem publicado.

## Abrir no computador

1. Extraia todo o ZIP para uma pasta. Instale o [Node.js 24 ou superior](https://nodejs.org/), se necessário.
2. No Windows, abra **INICIAR-EPA.cmd** e mantenha a janela aberta. Se preferir, rode `npm start` no terminal, dentro da pasta extraída.
3. Acesse [http://localhost:4173](http://localhost:4173). O servidor local usa a pasta `.local` para guardar contas, votos e fotos entre sessões.

O arquivo `page.html` abre uma prévia visual. Use o endereço local para criar conta, administrar edições e votar. O projeto local roda sem instalar pacotes npm.

## Ativar a administração

1. Com o servidor aberto, crie sua conta em **Entrar → Criar conta**.
2. Abra `.local/admin-code` com um editor de texto. Em **Minha conta**, cole o conteúdo em **Código de administração** e selecione **Ativar administração**. Só a primeira conta que usa o código assume a função.
3. No **Painel administrativo**, cadastre pelo menos dois jogos em cada categoria. Use **Copiar jogo existente** para reaproveitar a ficha de um indicado. Ao preencher o nome de um novo jogo, o painel tenta localizar capa e galeria na Ludopedia. Escolha **Abrir votação agora** ou **Agendar votação**. No agendamento, preencha a abertura e o encerramento no horário UTC−03.
4. Se abrir manualmente, escolha **Encerrar e publicar resultados** ao final. Em uma edição agendada, a votação encerra e a apuração aparece automaticamente no horário configurado. O maior total vence em cada categoria. Em caso de empate na liderança, todos os jogos empatados aparecem. Categorias sem votos ficam sem vencedor.
5. Para publicar resultados já apurados em 2024 ou 2025, cadastre as categorias e preencha **Resultado histórico** antes de publicar a edição. Use **Nova edição** para criar os próximos anos.

Cada votante escolhe um jogo por categoria e pode revisar o rascunho no mesmo navegador. O botão **Enviar votação** registra todas as escolhas e encerra a edição daquela cédula. Em **Painel administrativo → Usuários cadastrados → Ver votos**, um administrador pode remover um voto específico sem reabrir a cédula.

A conta que ativou a administração é a titular. Em **Painel administrativo → Usuários cadastrados**, os administradores podem consultar as contas, delegar a função e excluir contas elegíveis.

A faixa enviada em **Música de fundo** toca em loop. Se o navegador exigir uma interação, o site tenta iniciar na primeira ação do visitante. O botão de pausa guarda a preferência no navegador.

## Publicação e backup

O EPA usa o Worker `epa-votacao`, com publicação automática pela branch `votacao-e-resultados` de `jeonatai/EPA`. O `.gitignore` exclui o banco e as fotos locais, o código de administração e os arquivos gerados.

O endereço público é [epa.jeonatacarlos300.workers.dev](https://epa.jeonatacarlos300.workers.dev). O Worker `epa` encaminha todas as requisições ao Worker principal pelo binding de serviço `EPA`, então as duas URLs usam a mesma aplicação e o mesmo banco.

Contas e votos ficam no D1 `epa-2026`, com senhas armazenadas como hashes. O **Time Travel** do D1 permite restaurar o banco a um ponto dos últimos sete dias no plano gratuito. Confira a janela de recuperação em Cloudflare → D1 → epa-2026 → Time Travel. Os uploads administrativos ficam no Workers KV.

Para uma instalação nova, use `wrangler.example.jsonc` como modelo, aplique a migração remota com `npx wrangler d1 migrations apply DB --remote` e configure `EPA_ADMIN_CODE` como segredo do Worker.

Envie ao público o endereço `workers.dev` mostrado no painel do Cloudflare. Ao selecionar uma edição, você também pode copiar o endereço com o ano selecionado para compartilhar a votação ou os resultados daquela edição.

[Configuração do Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/) · [Integração com GitHub](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/)
