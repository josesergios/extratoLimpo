# ExtratoLimpo

**ExtratoLimpo** é um aplicativo web **PWA (Progressive Web App)** minimalista em tema *Fintech Dark* para gestão de gastos pessoais, desenhado para eliminar lançamentos manuais através da importação e triagem automática de extratos bancários (com foco em extratos do **Novo Banco** de Portugal em **PDF, CSV e XLSX**).

Funciona **100% client-side** (HTML5, CSS3 e Vanilla JS), sem backend e com persistência total em `localStorage`.

---

## Funcionalidades

- **Importação de Extratos (PDF, CSV e XLSX):**
  - Leitura client-side com **SheetJS** (CSV/XLSX) e **PDF.js** (PDF).
  - Deteção automática de cabeçalhos, datas (`DD/MM/AAAA`, `DD-MM-AAAA`, seriais Excel) e valores em Euros (`€`) com formatação europeia (`1.234,56`).
  - **Pré-visualização e Mapeamento de Colunas** antes de confirmar a importação.
  - **Deduplicação automática** via hash determinístico (`data + valor + descrição normalizada`), ignorando movimentos já importados.
- **Triagem Automática (Inbox de Extrato):**
  - Regras padrão pré-carregadas para estabelecimentos comuns em **Portugal** (*Alimentação, Transporte, Casa, Saúde, Assinaturas*).
  - Gastos sem regra ficam na aba **Triagem** com badge numérico.
  - Categorização em **1 toque** com opção ativa por padrão para criar regra automática e aplicá-la imediatamente em cascata a todos os pendentes do mesmo estabelecimento.
- **Resumo Mensal Interativo:**
  - Total de gastos do mês com `tabular-nums`, seletor de mês e barra de progresso de **meta mensal editável**.
  - Gráfico de rosca compacto (**Chart.js**) clicável para filtrar a lista por categoria.
  - Botão flutuante (`+`) para registo rápido de gastos em dinheiro, além de edição e exclusão de lançamentos.
- **Ajustes & Portabilidade:**
  - Gestor de regras automáticas (pesquisar, adicionar, excluir e repor regras padrão PT).
  - **Exportar CSV** compatível com Excel PT (separador `;` e UTF-8 com BOM).
  - **Backup JSON** e **Importar JSON** para migrar dados entre dispositivos.
- **PWA Offline para Android:**
  - `manifest.json` em modo `standalone` e Service Worker (`sw.js`) com estratégia *cache-first*.

---

## Privacidade e Segurança

- **100% local:** nenhum extrato bancário, transação ou regra é enviado para servidores externos. Tudo fica armazenado apenas no `localStorage` do seu dispositivo.
- **CSP + SRI:** o `index.html` aplica `Content-Security-Policy` restritivo e verificação criptográfica `integrity` (`sha384`) nas bibliotecas carregadas via CDN (`Chart.js`, `SheetJS`, `PDF.js`).
- **Proteção de Git (`.gitignore`):** ficheiros `.pdf`, `.csv`, `.xlsx`, `.xls` e `*backup*.json` são ignorados automaticamente para evitar commits acidentais de extratos reais.

---

## Estrutura do Projeto

```text
extratoLimpo/
├── index.html                   # Estrutura das 3 abas (Resumo, Triagem, Ajustes) e modais
├── styles.css                   # Tema Fintech Dark mobile-first (max-width: 480px)
├── engine.js                    # Motor puro (parsers PT, regras, deduplicação, CSV)
├── app.js                       # Camada de interface, gráficos e persistência localStorage
├── manifest.json                # Manifesto PWA (Android standalone)
├── sw.js                        # Service Worker (cache-first offline)
├── icons/                       # Ícones SVG e PNG (192x192 e 512x512)
├── tests/
│   ├── engine.test.js           # Testes unitários (Node.js node:test, zero dependências)
│   ├── e2e.spec.js              # Testes E2E mobile no navegador (Playwright)
│   └── fixtures/                # Extratos sintéticos anonimizados para testes
└── .github/workflows/ci.yml     # CI automático (unitários + E2E em cada push)
```

---

## Testes Automatizados

```bash
# Testes unitários (sem instalar dependências — usa Node.js nativo)
npm run test:unit

# Testes E2E no browser (requer Playwright)
npm install
npx playwright install chromium
npm run test:e2e

# Correr toda a suíte
npm test
```

---

## Executar Localmente

Basta servir os ficheiros estáticos com qualquer servidor HTTP local (necessário para o Service Worker):

```bash
python3 -m http.server 8080
```

Depois abra `http://localhost:8080` no navegador.

---

## Publicar e Instalar no Android

### GitHub Pages
1. No repositório do GitHub, vá a **Settings → Pages**.
2. Em **Build and deployment**, escolha **Deploy from a branch**, branch `main` e pasta `/ (root)`.
3. Guarde e aguarde a publicação em `https://josesergios.github.io/extratoLimpo/`.

### Netlify / Cloudflare Pages (suporta repositório privado)
1. Ligue o repositório no painel do Netlify ou Cloudflare Pages.
2. Deixe o comando de build vazio e o diretório de publicação como `.` (raiz).

### Instalar no Android
1. Abra o URL publicado no **Google Chrome** no Android.
2. Toque no menu (`⋮`) → **Instalar aplicação** (ou **Adicionar ao ecrã inicial**).
