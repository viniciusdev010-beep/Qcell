# Qcell by Qorvian Labs

Vitrine com pedidos pelo WhatsApp e painel da equipe. A página `index.html` continua aceitando a abertura direta com `catalogo.js`. O `editor.html` continua disponível para editar e exportar o catálogo local. A versão publicada inclui o painel conectado ao servidor em `/admin.html`.

## Abrir o painel neste computador

Execute `npm ci` e `npm start` na pasta do projeto. Abra [o primeiro acesso local](http://localhost:8787/admin.html#primeiro-acesso). O banco e as imagens locais ficam em `.qcell-local`, pasta ignorada pelo Git. O código local é criado na primeira inicialização e fica no campo `BOOTSTRAP_TOKEN` desse diretório, no arquivo `secrets.json`. Depois de cadastrar o dono, entre com o e-mail e a senha escolhidos.

O endereço local fica disponível enquanto o servidor estiver em execução. Os cadastros feitos nesse endereço são gravados no banco deste computador. A publicação usa um banco separado no Neon.

## Configurar o ambiente publicado

1. Crie o banco PostgreSQL no Neon. Execute [db/schema.sql](db/schema.sql) no SQL Editor. Para importar o catálogo atual, execute `node scripts/import-catalog.mjs > catalogo-importacao.sql` e aplique o SQL gerado. Também é possível passar o caminho de um catálogo exportado pelo editor local. Imagens embutidas em exportações antigas precisam ser reenviadas pelo painel.
2. Configure o bucket `qcell-media` no Cloudflare R2. Vincule o Worker `qcell` ao repositório existente. Com o subdomínio de conta `qorvian`, o endereço esperado é `https://qcell.qorvian.workers.dev`.
3. Cadastre os secrets do Worker e do GitHub. Para testar o build localmente, execute `npm ci` e `npm run build`. Para executar o Worker em desenvolvimento, configure os secrets em `.dev.vars` e use `npm run dev`.
4. Após o deploy, abra `/admin.html`, selecione **Primeiro acesso do dono** e informe o e-mail do Nicolas, o código de configuração e uma senha. Depois de criar o primeiro usuário, retire o código de configuração do Worker. Guarde a chave de autenticação, pois ela é necessária para verificar as senhas cadastradas.
5. Cadastre os vendedores, preencha os estoques reais e selecione o aparelho em destaque. Envie o banner próprio da loja e um arquivo GLB pelo painel quando estiverem disponíveis. O site usa a foto do aparelho como alternativa ao GLB.

O workflow publica mudanças da branch `main`. Aplique as mudanças de banco no Neon antes de publicar código que dependa delas.

| Ambiente | Nomes dos secrets |
|---|---|
| Worker | `DATABASE_URL`, `AUTH_PEPPER`, `BOOTSTRAP_TOKEN` |
| GitHub Actions | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |

Use uma chave aleatória de pelo menos 32 caracteres para `AUTH_PEPPER` e um código aleatório independente para `BOOTSTRAP_TOKEN`. Mantenha esses valores nos secrets. A configuração do Worker segue as referências de [Assets](https://developers.cloudflare.com/workers/static-assets/binding/), [R2](https://developers.cloudflare.com/r2/get-started/workers-api/) e [GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/). O banco usa o [driver serverless do Neon](https://neon.com/docs/serverless/serverless-driver).

## Operação

- O estoque soma as variações de cada modelo. Zero oculta o aparelho. Os modelos importados sem contagem continuam no catálogo e precisam da quantidade real para gerar pedido. A baixa de estoque acontece ao marcar um pedido como vendido.
- O cupom é validado no servidor e tem o uso contabilizado na geração do pedido. O painel conta pedidos registrados no site, mesmo se o cliente fechar a tela do WhatsApp antes de enviar.
- Escolher um vendedor manualmente preserva a posição do rodízio. Os horários de atendimento usam o fuso de Brasília.
- O dono gera links individuais de convite e redefinição, com validade de 48 horas. Envie cada link à pessoa convidada. A redefinição encerra as sessões existentes. O indicador online usa a atividade recente no painel.
