# Qcell — Qorvian Smartphones

Vitrine virtual responsiva para comercialização de smartphones lacrados e seminovos, com catálogo interativo e pedidos pelo WhatsApp.

## Funcionalidades

- Catálogo com busca instantânea, filtros por marca e condição e ordenação por preço.
- Seleção de cores e capacidades de armazenamento.
- Sacola de compras e encaminhamento de pedidos pelo WhatsApp.
- Painel do proprietário para cadastrar, editar e excluir aparelhos e adicionar fotos.
- Controle local de IMEI e saúde da bateria de iPhones seminovos.
- Configuração do WhatsApp e interface responsiva em tema escuro.

## Tecnologias

- HTML5 e JavaScript
- Tailwind CSS via CDN
- Lucide Icons
- Google Fonts (Inter)
- LocalStorage

## Estrutura do projeto

```text
Qcell/
├── index.html  # Interface e lógica da aplicação
└── README.md   # Documentação
```

A logomarca `image.png` é referenciada pelo HTML, mas ainda precisa ser adicionada à raiz do projeto.

## Como executar

```bash
git clone https://github.com/viniciusdev010-beep/Qcell.git
cd Qcell
python -m http.server 8000
```

Acesse http://localhost:8000. É necessário ter Python instalado, acesso ao repositório privado e conexão à internet para carregar as dependências externas.

## Configuração

1. Configure o número comercial do WhatsApp com código do país e DDD.
2. Utilize o painel do proprietário para administrar o catálogo local.
3. Confira preços, fotos e informações dos aparelhos.

## Segurança e limitações

O projeto é um protótipo frontend, sem backend ou banco de dados compartilhado. As alterações são armazenadas no navegador e não são sincronizadas entre dispositivos. A senha administrativa inicial está exposta no código e a autenticação no cliente não oferece proteção real. Não utilize IMEIs reais ou outros dados confidenciais nesta versão. O checkout encaminha pedidos ao WhatsApp, sem processamento integrado de pagamentos.

## Roadmap

- [ ] Adicionar logomarca oficial e configurar WhatsApp comercial.
- [ ] Implementar backend e banco de dados.
- [ ] Implementar autenticação e autorização no servidor.
- [ ] Sincronizar catálogo e estoque entre dispositivos.
- [ ] Testar e publicar a loja.

## Status

Em desenvolvimento. A publicação online e os testes de produção ainda não foram confirmados.
