# Vira.

Conversor web de arquivos com Node.js, Express, EJS e JavaScript puro.

## Rodar localmente

Requer Node.js 20+, FFmpeg, Pandoc 3, Typst e os utilitários `pdftotext` e `pdftoppm` do Poppler no `PATH`.

```sh
npm ci
npm run dev
```

Acesse `http://localhost:3000`. Use `npm test` para os testes. O painel apresenta os formatos realmente habilitados pelas ferramentas do ambiente.

## Conversões

- **Documentos:** HTML, EPUB, DOCX, Markdown e TXT. A saída em PDF preserva o texto, não o layout ou as imagens; conversões entre outros formatos também podem alterar a formatação.
- **PDF:** extrai texto para TXT, Markdown, HTML, DOCX ou EPUB; páginas escaneadas recebem OCR em português e inglês, até 20 páginas escaneadas por conversão. Layout, imagens e tabelas podem se perder. Também exporta a primeira página em PNG ou JPG.
- **Imagens:** PNG, JPG, WebP, BMP e TIFF; GIF entra como imagem estática do primeiro quadro.
- **Áudio e vídeo:** formatos comuns como MP3, WAV, FLAC, M4A, OGG, AAC, MP4, MOV, MKV, WebM e AVI. É possível extrair a faixa de áudio de um vídeo; os destinos dependem do tipo de entrada.

Arquivos de até 50 MB são processados um por vez na interface. O servidor aceita até duas conversões simultâneas e remove os temporários após a requisição. Não há contas nem histórico.

## Hospedagem

O Dockerfile inclui os conversores e serve o app na porta 8080. Use um servidor de contêineres, não hospedagem estática.

```sh
docker build -t vira .
docker run --rm -p 8080:8080 vira
```

Em produção, isole o contêiner, limite CPU, memória e disco, e mantenha os conversores atualizados.

### GitHub Pages

O Pages não roda Node.js, FFmpeg, Pandoc ou Poppler. O workflow `.github/workflows/pages.yml` publica uma versão estática que converte no navegador imagens PNG/JPG/WebP (incluindo entrada SVG) e textos TXT/Markdown/HTML. Os arquivos não são enviados nem guardados em servidor. Áudio, vídeo, PDF e formatos Office continuam disponíveis apenas na versão servida pelo backend.

No Render, crie um **Web Service** a partir do repositório, escolha runtime **Docker** e use a raiz que contém este Dockerfile. O container instala FFmpeg, Poppler, Pandoc e Typst usando `setup-converters.sh`, e o app usa a porta fornecida pelo Render. Enquanto uma aba do site estiver aberta e visível, ela consulta `/api/health` a cada 10 minutos. Isso mantém a atividade durante uma sessão aberta, mas não evita o sleep quando todos fecham ou deixam as abas em segundo plano; para ficar sempre ativo, use uma instância paga.

Para publicar, envie o projeto para o GitHub e selecione **Settings → Pages → GitHub Actions**. O workflow gera `public/index.html` com `npm run build:pages` a cada push na branch `main`.

As três qualidades são aplicadas a imagens com compressão e áudio/vídeo no backend. “Máxima” mantém alvos de qualidade visual altos e usa presets de codificação mais rápidos, que podem gerar arquivos maiores para terminar antes. PNG e FLAC permanecem sem perda; qualidade não altera esses formatos.
