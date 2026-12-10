// Public brand demos and portfolio links selected by the store owner.
const origin='https://libriconvites.com.br';
const demo=(slug,title,format,event,preview='imagens/preview-otimizada.jpg',video='')=>Object.freeze({title,format,event,url:origin+'/'+slug+'/',preview:preview.startsWith('/')?preview:origin+'/'+slug+'/'+preview,type:'demo',video});
const work=(slug,title,format,event,preview='imagens/preview-otimizada.jpg',video='')=>Object.freeze({...demo(slug,title,format,event,preview,video),real:true,type:'work',catalogLink:true});
const casaNova='chadecasanovabarbaraeluiz';
const demos=Object.freeze([
 demo('modelo-frozen-essencial','Frozen · Essencial','interactive_essential','birthday','/images/libri-demo-frozen.jpg'),
 demo('modelo-frozen-gif','Frozen · GIF','interactive_gif','birthday','/images/libri-demo-frozen.jpg','https://midia.libriconvites.com.br/demo-helena-frozen/loop.mp4'),
 demo('modelo-frozen-animado','Frozen · Abertura animada','interactive_animated','birthday','/images/libri-demo-frozen.jpg','https://midia.libriconvites.com.br/demo-helena-frozen/abertura.mp4'),
 demo('modelo-carros','Carros · História curta','cinematic_interactive','birthday','/images/libri-demo-carros.jpg','https://midia.libriconvites.com.br/modelo-carros/abertura.mp4?v=1'),
 demo('modelo-safari','Safari · História longa','cinematic_interactive','birthday','imagens/final.png','https://midia.libriconvites.com.br/modelo-safari/abertura.mp4?v=1'),
 demo('modelo-branca-de-neve','Branca de Neve · História curta','cinematic_interactive','birthday','imagens/final.png','https://midia.libriconvites.com.br/modelo-branca-de-neve/abertura.mp4?v=1'),
 demo('modelo-cerejinha','Cerejinha · História longa','cinematic_interactive','birthday','imagens/final.png','https://midia.libriconvites.com.br/modelo-cerejinha/abertura.mp4?v=1'),
 demo('demo-clara-e-henrique','Clara & Henrique · Premium','premium','wedding','/images/libri-demo-infinito.jpg','/images/libri-demo-infinito.mp4'),
 Object.freeze({...demo('casamento-de-ana-paula-carlos-roberto','Ana & Roberto · Infinito','infinite','wedding','imagens/preview.jpg'),real:true,type:'work'}),
 work('casamento-de-geovana-marcos-antonio','Geovana & Marcos · Livro','book','wedding'),
 work('maryah-eduarda-15-anos','Maryah Eduarda · 15 anos','cinematic_interactive','15_years','imagens/preview-otimizada.jpg','https://midia.libriconvites.com.br/maryah-eduarda-15-anos/abertura.mp4?v=1'),
 work('maria-sophya-15-anos','Maria Sophya · 15 anos','cinematic_interactive','15_years','imagens/preview-otimizada.jpg','https://midia.libriconvites.com.br/maria-sophya-15-anos/abertura.mp4?v=1'),
 work('samantha-3-anos-e-batizado','Batizado · Essencial','interactive_essential','baptism'),
 work(casaNova,'Chá de Casa Nova · Infinito','infinite','celebration'),
 Object.freeze({...demo(casaNova,'Casa Nova · Referência para o Essencial','interactive_essential','wedding'),type:'reference',catalogLink:true}),
 Object.freeze({title:'Casamento em livro · Apresentação em vídeo',format:'book',event:'wedding',url:'https://www.instagram.com/reel/DgWGwLmuyL4/',preview:'',type:'reel'})
]);
export const shopPublicDemos=demos;
export const shopVideoOnly=Object.freeze({title:'Safari · História em vídeo',format:'cinematic_video',event:'birthday',url:'https://midia.libriconvites.com.br/modelo-safari/abertura.mp4?v=1',video:'https://midia.libriconvites.com.br/modelo-safari/abertura.mp4?v=1',preview:origin+'/modelo-safari/imagens/final.png',type:'demo'});
export const shopDemos=(event,format)=>(format==='cinematic_video'&&event==='birthday'?[shopVideoOnly]:demos.filter(x=>x.event===event&&x.format===format));

// Full interactive demos only: a reel or a short opening clip is not a complete invitation.
export const shopFullDemo=(event,format)=>{const matches=demos.filter(x=>x.format===format&&x.type==='demo'&&x.url.startsWith(origin+'/')&&x.url.endsWith('/'));return matches.find(x=>x.event===event)||null;};
