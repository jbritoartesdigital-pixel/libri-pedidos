# Publicação Libri sem trabalho duplicado

- Valide o PR não rascunho antes de integrar. O CI registra recibo da árvore efetivamente testada (sintaxe, testes unitários, migrations locais e Chromium).
- A publicação consulta a última release confirmada, classifica mudanças e aceita o recibo apenas de um PR da própria organização, mesclado à main, com execução aprovada e impressão digital idêntica. Somente comentários de release de nível superior no workflow de publicação são desconsiderados. Sem prova, com alterações estruturais ou auditoria manual, execute os gates completos.
- O gatilho de publicação permanece explícito: push autorizado na main com marcador de release no commit e alteração em publicar.yml, ou execução manual com preflight_only=false. Alterar o próprio workflow não publica a loja.
- Preparar capas e vídeos permanece barato e determinístico (extração local, sem FFmpeg). O cache de dependências pnpm e Chromium evita downloads repetidos.
- Consulte D1 antes de qualquer escrita. Zero migrations pendentes = sem backup/export/aplicação. Em push, somente migrations novas desde a última publicação confirmada podem ser aplicadas; outras exigem revisão manual. Limpeza 0027 continua exigindo autorização específica e contagens auditadas.
- Ativação comercial não é efeito colateral do deploy: requer input activate_catalog ou marcador [ativar-catalogo]. Antes de qualquer escrita real, mantenha bookmark e backup protegido.
- Verificações remotas de credenciais, secrets, bucket, dry-run e smoke de produção permanecem. Não crie pedidos, cobranças ou recursos para testar.
- Preflight manual por padrão não publica nem escreve no D1.
