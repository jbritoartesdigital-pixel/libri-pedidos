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
