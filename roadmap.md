# Roadmap

## Importação da listagem de validade
- [x] Recomeçar na primeira página quando o link mudar ao rolar e reunir todos os itens sem duplicação
- [x] Confirmar aba fixa da Validade Próxima e atualização automática ao abrir, sem colar o link novamente
- [x] Testar a paginação e validar o fluxo sem alterar editor, planilha, PDF ou dados da validade

## Entrada direta do Encarte de Validade
- [x] Remover Origem, planilha, PDF e demonstração dessa etapa; abrir direto nos preços
- [x] Buscar automaticamente a listagem fixa ao iniciar sem produtos e permitir atualização manual
- [x] Testar primeiro acesso, dados salvos, falha/repetição e regressões

## Banners e Story — editor separado
- [x] Usar artes Home 1920×480, Mobile 600×400 e Story 1080×1920, com fundo substituível
- [x] Selecionar produtos por encarte/página ou código/nome, recorte de fundo, arrasto, tamanho e camadas
- [x] Placa e datas do Story editáveis, selo neon personalizado e aplicação em cópia PNG de encarte
- [x] Exportar PNG exato, salvar rascunhos isolados e verificar fluxo e regressões

## Edição do Encarte Semanal — isolada da validade
- [x] Um ou vários códigos por box, buscar a foto de cada código e fonte da barra ajustável
- [x] Desfazer Ctrl+Z, arrastar e redimensionar fotos, sobrepor fotos e descrição com quebras de linha
- [x] Verificar testes e prévia sem modificar editor, planilha, PDF ou dados da validade

- [x] Fix build errors blocking publish (missing jspdf + strict TS errors)
- [x] Link Google Drive connection to project + route app calls via connector gateway
- [x] Fix last failing test + confirm build OK (62/62 tests pass, build OK)

## Editor 9:16 — correções e recursos estilo Canva (brief detalhado do usuário)
- [x] Inventário das funções atuais de edição (checklist de regressão)
- [x] Bug 1: redimensionar foto não pode alterar o box do card (overflow oculto, imagem centralizada, proporção mantida)
- [x] Bug 2: restaurar ajustes em massa com escopos (este item / página / encarte / textos do mesmo tipo) + presets salvos
- [x] Bug 3: slider de tamanho da foto no painel, com campo numérico, sincronizado com o canvas
- [x] Varredura de bugs na aba de edição (listar causa + arquivo antes de corrigir)
- [x] Novos: seleção por clique e múltipla (Shift/Ctrl), alças de redimensionamento, arrasto + setas, guias de alinhamento/snap
- [x] Novos: painel de propriedades contextual (texto/foto/preço/box/barras)
- [x] Novos: camadas (ordem, ocultar, bloquear), duplicar/excluir/copiar/colar, Ctrl+Z/Ctrl+Y, painel de atalhos
- [x] Regras: boxes brancos separados, fotos sem sombra, nada cortado na prévia/editor/exportação, sobras centralizadas
- [x] Dados: autosave, persistência, migração sem perda, confirmar antes de descartar
- [x] Testes obrigatórios do brief (localStorage vazio/antigo, 10/12/1/2 produtos, fotos variadas, nomes longos, exportação, mobile/desktop)
- [x] Entrega: lista de bugs (causa+arquivo), recursos novos, checklist de regressão, o que não foi testado

## Encarte de Coleções (separado do encarte de validade)
- [x] Arte de fundo trocável (padrão: Esquenta Black Cescom 1080x1920) + grade configurável (topo/base, divisões de colunas, linhas)
- [ ] Preencher produtos por link/planilha (foto, descrição, código) com regra de produto "principal" e variações
