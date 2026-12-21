# Vira. — guia do projeto

Conversor web de arquivos (Express + EJS) com FFmpeg, Pandoc, Typst e utilitários do Poppler.

## Comandos

- `npm start` — sobe o servidor em `http://localhost:3000`
- `npm run dev` — inicia com `node --watch`
- `npm test` — testa a matriz de formatos e as conversões locais disponíveis

## Estrutura canônica

- `index.js` — rotas, upload limitado, cancelamento e limpeza de temporários
- `convert.js` — matriz de formatos e execução dos conversores
- `views/vira.ejs` — página única
- `public/vira.css` — estilos globais (CSS puro, sem Tailwind)
- `public/vira.js` — seleção de arquivo, conversão e download
- `Dockerfile` — deploy em servidor Linux

## Regras

- Não reintroduzir React, Vite, Tailwind ou TypeScript: o front é HTML/CSS/JS puro servido pelo Express.
- Executar conversores com `spawn` e array de argumentos (nunca shell).
- Validar formatos e tamanho no servidor e não persistir arquivos de usuários.
- A matriz de `convert.js` determina as conversões disponíveis para a interface e a API.
- Respeitar o visual existente: coral, cartões escuros e fontes DM Sans/Space Grotesk.
