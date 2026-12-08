# Álbum da Festa: contratação e ampliação
O checkout público vende somente Festa; os códigos Premium, Exclusive e +100 fotos continuam no catálogo interno e nos pedidos históricos.
A função momentsUpgradeOptions calcula a diferença entre o preço registrado do álbum e o preço vigente do destino. Não cria cobranças. Escopos ambíguos, brindes e álbuns com adicionais exigem análise, evitando perda de benefícios.
O catálogo de complementos V3 não pode oferecer um segundo álbum integral para quem já contratou um.
## Bloqueios antes da publicação
- O pagamento de complementos existente exige fase de produção pronta e janela de entrega; não é apropriado para expansão de álbum após entrega.
- Não foi localizado vínculo persistente e verificado entre o ID de evento do Moments e o pedido do Pedidos.
- Criar vínculo administrativo explícito, autorização privada e fluxo de pagamento independente da produção, com reconciliação idempotente.
- Somente após pagamento verificado: aplicar aumento monotônico de plano, limite e período no evento vinculado, preservando fotos e benefícios anteriores. Falhas devem ficar em reconciliação, sem nova cobrança.
- Validar V2/V3, carrinhos anteriores, pagamento, eventos expirados, concorrência e reembolso. Não habilitar checkout privado antes disso.

## Implementação e ordem de liberação
A integração RPC está na PR Moments #56; a PR Pedidos #192 inclui vínculo administrativo explícito, Pix/cartão, cobrança da diferença por meio do fluxo de complementos existente e aplicação idempotente após pagamento. Não reabre produção nem ocupa agenda. A flag LIBRI_MOMENTS_UPGRADES_ENABLED permanece false até confirmar implantação do schema aditivo e do Worker Moments, validação do binding e dos testes integrados. Na sequência, habilitar a flag e verificar leitura sem criar cobranças ou vincular álbuns reais sem conferir identidade. O fluxo de solicitação via WhatsApp é o fallback enquanto não houver vínculo confirmado. Não publicar ambos em ordem inversa.

A publicação solicitada em 08/12 autoriza habilitar o checkout de ampliação para álbuns previamente vinculados e conferidos. A flag na branch de release está true; não incorporar à main antes do deploy do Moments e do CI final do Pedidos. Sem vínculo válido, não há cobrança automática.
