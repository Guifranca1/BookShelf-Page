# 📚 Minha Biblioteca

Estante virtual pessoal com os livros que li, estou lendo e quero ler.
Site estático (HTML, CSS e JavaScript puro), sem build e sem dependências, pronto para o GitHub Pages.

## Funcionalidades

- **Estantes por categoria** com capas, que podem ser recolhidas.
- **Busca** por título, autor ou ISBN (atalho: `/`), **filtro por status** e por categoria, **ordenação** por título, autor, ano, avaliação ou data de adição.
- **Painel de estatísticas**: total, lidos, lendo, quero ler e páginas lidas.
- **Detalhes do livro**: troque o status e dê estrelas com um clique.
- **Adicionar livro em segundos**: busque pelo título, autor ou ISBN e os dados são preenchidos automaticamente (Google Books + Open Library), inclusive a capa.
- **Capas do jeito que preferir**: arraste uma imagem, cole com `Ctrl+V`, escolha um arquivo, cole uma URL ou busque pelo ISBN. Imagens enviadas são reduzidas automaticamente.
- **Capa gerada** com título e autor quando não houver imagem (ou quando o link quebrar).
- **Importar do Goodreads**: aceita o CSV exportado em *My Books → Import and export*.
- **Backup e publicação**: exporte o `data.js` e faça commit.

## Estrutura

```
index.html   → estrutura da página
styles.css   → visual
script.js    → toda a lógica
data.js      → os livros publicados (é este arquivo que você atualiza)
```

## Como adicionar livros e publicar

O site salva suas alterações no navegador (localStorage). Para que todo mundo veja:

1. Abra o site e adicione, edite ou importe os livros.
2. Clique em **⋯ → Exportar data.js** (ou no aviso amarelo que aparece no topo).
3. Substitua o `data.js` do repositório pelo arquivo baixado e faça commit.

Dica: no GitHub dá para fazer isso direto pelo navegador, em **Add file → Upload files**.

> As capas enviadas do computador ficam embutidas no `data.js` (em base64). Para muitas capas, prefira usar URLs ou a busca automática, que deixam o arquivo leve.

## Publicar no GitHub Pages

1. No repositório, vá em **Settings → Pages**.
2. Em *Source*, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. Em alguns minutos o site estará em `https://SEU-USUARIO.github.io/BookShelf-Page/`.

## Rodar localmente

É só abrir o `index.html` no navegador. A busca online precisa de internet.
