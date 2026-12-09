// Explicitly public, brand-owned demonstration routes from libri-convites-html.
const origin='https://libriconvites.com.br';
const demo=(slug,title,format,event,preview='imagens/preview-otimizada.jpg')=>Object.freeze({title,format,event,url:origin+'/'+slug+'/',preview:origin+'/'+slug+'/'+preview,type:'demo'});
// Public portfolio posts matched to delivered formats; never link private Drive folders or live RSVP.
const reel=(title,format,event,shortcode)=>Object.freeze({title,format,event,url:'https://www.instagram.com/reel/'+shortcode+'/',preview:'',type:'reel'});
const demos=Object.freeze([
 reel('Minnie vermelha · Convite cinematográfico interativo','cinematic_interactive','birthday','DgtEH74OQvF'),
 reel('Meninas Superpoderosas · Convite cinematográfico interativo','cinematic_interactive','birthday','DggWTgxO0t0'),
 reel('Tardezinha tropical · Convite cinematográfico interativo','cinematic_interactive','birthday_adult','DgmAEBEzRuP'),
 reel('Jardim de borboletas · 15 anos','cinematic_interactive','15_years','DgbI5MxuRnZ'),
 demo('modelo-frozen-essencial','Frozen · Essencial','interactive_essential','birthday','imagens/final.jpg'),
 demo('modelo-frozen-gif','Frozen · GIF','interactive_gif','birthday','imagens/final.jpg'),
 demo('modelo-frozen-animado','Frozen · Abertura animada','interactive_animated','birthday','imagens/final.jpg'),
 demo('modelo-carros','Carros · História curta','cinematic_interactive','birthday','imagens/final.jpg'),
 demo('modelo-safari','Safari · História longa','cinematic_interactive','birthday'),
 demo('modelo-branca-de-neve','Branca de Neve · História curta','cinematic_interactive','birthday'),
 demo('modelo-cerejinha','Cerejinha · História longa','cinematic_interactive','birthday'),
 demo('demo-clara-e-henrique','Clara & Henrique · Convite de casamento com rolagem','infinite','wedding'),
 Object.freeze({title:'Casamento em livro · Apresentação em vídeo',format:'book',event:'wedding',url:'https://www.instagram.com/reel/DgWGwLmuyL4/',preview:'',type:'reel'})
]);
export const shopDemos=(event,format)=>demos.filter(x=>x.event===event&&x.format===format);
