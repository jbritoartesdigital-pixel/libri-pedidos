// Distinct purchase attributes, not duplicated product descriptions.
export const formatFeatures=Object.freeze({
 cinematic_interactive:['História cinematográfica','Cenas à escolha','Botões interativos'],
 cinematic_video:['História cinematográfica','Cenas à escolha','Arquivo de vídeo'],
 interactive_animated:['Abertura animada','Arte principal','Botões interativos'],
 interactive_gif:['Complemento do evento','Abertura e loop','Recursos interativos'],
 interactive_essential:['Arte estática','Arte principal','Botões interativos'],
 infinite:['Rolagem contínua','Até 6 seções + abertura','Botões interativos'],
 book:['Páginas que viram','Capa + até 6 páginas','Botões interativos'],
 premium:['Envelope com monograma','Navegação contínua','Botões interativos']
});
export function sceneRecommendation(count){return Number(count)===3?'História curtinha':Number(count)===6?'História mais completa':'';}
export function storefrontStage(view){return ({home:'servico',events:'evento',subtype:'evento',browse:'modelo',catalog:'modelo',detail:'configuracao'})[view]||null;}
