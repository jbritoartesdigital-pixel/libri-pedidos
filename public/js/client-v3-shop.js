import {formatFeatures} from './client-v3-shop-compare.js?v=2';
import {groupShopIncludes} from './client-v3-shop-includes.js?v=2';
import {shopFullDemo,shopVideoOnly} from './client-v3-shop-demos.js?v=13';
import {shopArtwork} from './client-v3-shop-art.js?v=5';
export const SHOP_FAMILIES=[['invitation','Convites digitais','Histórias e convites para encantar seus convidados.'],['identity','Identidade Visual','Uma coleção exclusiva de artes para a sua festa.'],['retrospective','Retrospectivas','Transforme suas lembranças em um filme especial.']];
export const shopEscape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=shopEscape;
const labels={birthday:'Aniversário infantil',birthday_adult:'Aniversário adulto',baptism:'Batizado',graduation:'Formatura',corporate:'Corporativo', '15_years':'15 anos',wedding:'Casamentos',celebration:'Chás e celebrações',other:'Outras celebrações'};
const btn=(action,value,text,cls='shop-link')=>'<button type="button" class="'+cls+'" data-action="'+action+'" data-value="'+e(value)+'">'+text+'</button>';
export const shopHeading=(k,title,subtitle='')=>'<header class="shop-heading">'+(k?'<span class="shop-kicker">'+e(k)+'</span>':'')+'<h1>'+e(title)+'</h1>'+(subtitle?'<p>'+e(subtitle)+'</p>':'')+'</header>';
const approvedRetro={'050':'mini-memorias','070':'memorias','100':'recordacoes','150':'nossa-historia','200':'momentos-eternos','250':'uma-vida-em-memorias'};
const approvedFormats={infantil:['cinematic_interactive','cinematic_video','interactive_animated','interactive_essential','interactive_gif'],'15-anos':['cinematic_interactive','cinematic_video','infinite','interactive_animated','interactive_essential'],casamento:['book','infinite','interactive_essential','premium'],'outras-celebracoes':['book','cinematic_interactive','cinematic_video','infinite','interactive_animated','interactive_essential','interactive_gif']};
export function approvedCover(event,product,family,real=true){
 if(!real)return ''; // Always retain the three original collection covers.
 const base='/images/store-covers/';
 if(family==='invitation'){
  const newCovers={cinematic:'cinematografico',cinematic_video:'cinematografico-video',cinematic_interactive:'cinematografico-interativo',interactive_essential:'essencial',interactive_gif:'em-movimento',interactive_animated:'envelope-animado'};
  if(newCovers[product]&&(product==='cinematic'||event==='birthday'))return '/images/libri-capas-20261211/'+newCovers[product]+'.webp';
 }
 if(family==='identity'){const code=real?String(product).replace(/^atelie_/,''):'colecao';return ['essencia','encanto','universo','colecao'].includes(code)?base+'atelie/'+code+'.webp':'';}
 if(family==='retrospective'){const suffix=String(product).match(/(?:^|_)(050|070|100|150|200|250)(?:_|$)/)?.[1];const code=real?approvedRetro[suffix]:'colecao';return code?base+'retrospectivas/'+code+'.webp':'';}
 const folder=event==='birthday'?'infantil':event==='15_years'?'15-anos':event==='wedding'?'casamento':'outras-celebracoes';
 return approvedFormats[folder].includes(product)?base+folder+'/'+product+'.webp':'';
}
function cover(event,product,family,real=true){const approved=approvedCover(event,product,family,real),collection=!real?'/images/libri-colecao-'+({invitation:'convites',identity:'identidade',retrospective:'retrospectiva'}[family]||'convites')+'.webp':'';return '<div class="shop-cover'+(!real?' shop-collection-cover':'')+'" data-shop-kind="'+e(family)+'" data-shop-format="'+e(product)+'"'+(approved||collection?' data-approved-cover="'+e(approved||collection)+'"':'')+(real&&!approved?' data-shop-cover="'+e(product)+'" data-shop-event="'+e(event||'birthday')+'"':'')+'>'+shopArtwork(event||'birthday',product,family)+(real?'<span class="shop-art-label">Arte ilustrativa</span>':'')+'</div>';}
// Commercial descriptions distinguish the experience, without changing contracted scope.
const benefits={
 cinematic:['Personagens que falam','Uma história animada personalizada, em vídeo ou com botões interativos.'],
 premium:['Envelope exclusivo + monograma','Uma experiência sofisticada: envelope personalizado, monograma do casal e convite interativo de navegação contínua.'],
 book:['Um livro digital para folhear','Um livro personalizado, com páginas que os convidados folheiam para descobrir os detalhes da celebração.'],
 infinite:['Deslize para descobrir','Um convite em formato de site, com seções que se revelam ao deslizar a tela.'],
 interactive_essential:['Arte estática com botões','Uma opção mais simples e delicada, com arte estática personalizada e botões interativos, como localização, confirmação e presentes. Ideal para quem busca praticidade e economia, sem animações.'],
 interactive_gif:['Complemento da celebração','Relembre a festa com uma abertura temática, cenário animado em loop e informações personalizadas. Não substitui o convite cinematográfico.'],
 interactive_animated:['Abertura de envelope','O envelope se abre e revela o convite com botões clicáveis.'],
 cinematic_video:['Um filme personalizado','Uma história animada com personagens, cenas e falas conforme a proposta, entregue em vídeo para compartilhar pelo WhatsApp.'],
 cinematic_interactive:['História animada + botões','Uma história animada com personagens, cenas e falas conforme a proposta, seguida de um convite com recursos clicáveis.']
};
const identityCopy={
 essencia:['A base criativa da sua festa','Ideal para aplicar uma identidade exclusiva nos seus próprios personalizados.','3 poses ou variações · 2 elementos · 1 estampa · sem papelaria'],
 encanto:['Identidade e personalizados combinando','Uma identidade ampliada com artes de papelaria prontas para imprimir.','4 poses ou variações · 5 elementos · 2 estampas · 2 artes de papelaria'],
 universo:['Uma festa com identidade em cada detalhe','Ideal para coordenar a decoração e os personalizados com uma coleção mais completa de artes digitais.','5 poses ou variações · 8 elementos · 3 estampas · 4 artes de papelaria']
};
const retroCopy={
 RETRO_050:'Pequenos momentos, grandes sentimentos.',
 RETRO_070:'Os momentos mais especiais reunidos em um filme.',
 RETRO_100:'Uma seleção mais completa da sua história.',
 RETRO_150:'Uma jornada pelos momentos mais marcantes.',
 RETRO_200:'Mais espaço para reviver cada fase especial.',
 RETRO_250:'Uma história completa, contada através das suas lembranças.'
};
export function shopCommercialCopy(event,item,family){
 const code=item.code;
 if(family==='identity'&&identityCopy[code]){const [highlight,description,summary]=identityCopy[code];return {highlight,description,summary};}
 if(family==='retrospective'&&retroCopy[code])return {highlight:retroCopy[code],description:'',summary:item.description||''};
 if(family!=='invitation'||!benefits[code])return {highlight:'',description:item.description||'Criação digital personalizada.',summary:''};
 let [highlight,description]=benefits[code];
 if(code==='cinematic_video'||code==='cinematic_interactive'){
  const interactive=code==='cinematic_interactive';
  if(event==='birthday'){
   highlight=interactive?'Nossa experiência cinematográfica principal: história + interação':'Seu filho protagonista de um filme';
   description='Seu filho vira protagonista de uma aventura animada no tema da festa, com personagens que falam e cenas personalizadas. '+(interactive?'O convite termina com recursos interativos.':'Receba o vídeo para compartilhar pelo WhatsApp.');
  }else if(event==='15_years'){
   highlight=interactive?'Filme da debutante + botões':'A debutante protagonista de um filme';
   description='A debutante protagoniza uma história animada, com cenas e falas inspiradas na proposta da festa. '+(interactive?'Inclui convite com recursos interativos.':'Receba o vídeo para compartilhar pelo WhatsApp.');
  }
 }
 return {highlight,description,summary:''};
}
const cinemaDemoLink=(event,format)=>{const demo=format==='cinematic_video'?shopVideoOnly:shopFullDemo(event,format)||shopFullDemo('birthday',format);return demo?'<a class="shop-link shop-cinema-demo" href="'+e(demo.url)+'" target="_blank" rel="noopener noreferrer">'+(format==='cinematic_video'?'Ver exemplo em vídeo':'Ver exemplo interativo')+' <span aria-hidden="true">↗</span></a>':'';};
const fullDemoLink=(event,format)=>{const demo=shopFullDemo(event,format);return demo?'<a class="shop-link shop-full-demo" href="'+e(demo.url)+'" target="_blank" rel="noopener noreferrer" aria-label="Ver demonstração completa: '+e(demo.title)+'">Abrir modelo demonstrativo <span aria-hidden="true">↗</span></a>':'';};
const cardPrice=price=>{const value=String(price??'');return value.startsWith('A partir de ')?'<strong class="shop-price"><span class="shop-price-prefix">A partir de</span> <span class="shop-price-value">'+e(value.slice(12))+'</span></strong>':'<strong class="shop-price"><span class="shop-price-value">'+e(value)+'</span></strong>';};
const copyMarkup=(copy)=> (copy.highlight?'<strong class="shop-card-differential">'+e(copy.highlight)+'</strong>':'')+(copy.description?'<p class="shop-benefit">'+e(copy.description)+'</p>':'')+(copy.summary?'<p class="shop-card-scope">'+e(copy.summary)+'</p>':'');
const card=(event,item,family,action='shop-detail',copyEvent=event)=>'<article class="shop-product shop-catalog-card"><button type="button" class="shop-image-button" data-action="'+action+'" data-value="'+e(item.code)+'" aria-label="Conhecer '+e(item.name)+'">'+cover(event,item.coverCode||item.code,family)+'<div class="shop-product-copy"><h2>'+e(item.name)+'</h2>'+cardPrice(item.price)+copyMarkup(shopCommercialCopy(copyEvent,item,family))+'<span class="shop-product-link">'+(family==='invitation'?'Conhecer modelo':'Conhecer pacote')+' <span aria-hidden="true">›</span></span></div></button></article>';
const collectionCovers={invitation:['birthday','collection_invitation'],identity:['birthday','collection_identity'],retrospective:['birthday','collection_retrospective']};
export function shopHome(priceForFamily,featured=[],settings={},delivery='',portfolio=''){return (settings.headline&&settings.headline!=='Toda celebração começa com uma história.'?'<section class="shop-hero"><div class="shop-hero-copy"><h1>'+e(settings.headline)+'</h1></div></section>':'')+'<section class="shop-collection-section"><div class="shop-section-heading"><h2>Encontre sua coleção</h2></div><p class="shop-collection-hint">Convites, identidade visual e retrospectivas <span aria-hidden="true">↓</span></p>'+shopTrustLine(settings)+'<div class="shop-family-grid">'+SHOP_FAMILIES.map(([code,name])=>{const [event,format]=collectionCovers[code];return '<article class="shop-family-card"><button type="button" class="shop-image-button" data-action="shop-family" data-value="'+code+'" aria-label="'+e(({invitation:'Ver convites',identity:'Ver identidades visuais',retrospective:'Ver retrospectivas'})[code]||'Ver coleção')+'">'+cover(event,format,code,false)+'<div class="shop-product-copy"><h2>'+e(name)+'</h2>'+'<strong class="shop-price">'+e(priceForFamily(code)||'Consultar disponibilidade')+'</strong>'+'<p class="shop-benefit">'+e(SHOP_FAMILIES.find(x=>x[0]===code)?.[2]||'')+'</p><span class="shop-product-link">'+e(({invitation:'Ver convites',identity:'Ver identidades visuais',retrospective:'Ver retrospectivas'})[code]||'Ver coleção')+' <span aria-hidden="true">›</span></span></div></button></article>';}).join('')+'</div></section>'+portfolio+(delivery?'<details class="shop-agenda-disclosure"><summary>Consultar agenda</summary>'+delivery+'</details>':'')+shopProof(settings)+shopTestimonials(settings)+'<section class="shop-how"><span class="shop-kicker">Do sonho à entrega</span><h2>Como funciona</h2><ol class="shop-how-steps"><li><span>01</span><strong>Escolha sua criação</strong><p>Explore os modelos e personalize seu pedido.</p></li><li><span>02</span><strong>Confirme seu pedido</strong><p>Confira o valor e a previsão de entrega antes de pagar.</p></li><li><span>03</span><strong>Envie os detalhes</strong><p>Preencha o briefing após a confirmação do pagamento. A Libri prepara sua criação.</p></li></ol>'+btn('shop-contact','','Fale com nosso ateliê','shop-primary shop-help-cta')+'</section>'+shopFooter(settings.contact); }
function shopTrustLine(s){const number=s.proofNumber??'+90',title=s.proofTitle??'Trabalhos finalizados desde junho de 2026';if(!number||!title)return '';return '<p class="shop-collection-hint shop-trust-line"><strong>'+e(number)+'</strong> '+e(title)+'</p>';}
function shopProof(s){const number=s.proofNumber??'+90',title=s.proofTitle??'Trabalhos finalizados desde junho de 2026',subtitle=s.proofSubtitle??'Histórias únicas, criadas com carinho.';if(!number&&!title)return '';return '<section class="shop-proof" aria-label="Nossa experiência"><div><strong class="shop-proof-number">'+e(number)+'</strong><h2>'+e(title)+'</h2><p>'+e(subtitle)+'</p></div></section>';}
function shopCompare(items){
 const visible=items.filter(x=>benefits[x.code]);if(visible.length<2)return '';
 return '<details class="shop-comparison"><summary>Comparar formatos</summary><div class="shop-compare-grid">'+visible.map(x=>'<article class="shop-compare-card"><div class="shop-compare-heading"><strong>'+e(x.name)+'</strong><b>'+e(x.price)+'</b></div><div class="shop-compare-features">'+(x.code==='cinematic'?['História cinematográfica personalizada','Em vídeo ou interativo','Escolha o formato e as cenas']:formatFeatures[x.code]).map((feature,i)=>'<span><small>'+['Experiência','Estrutura','Entrega'][i]+'</small>'+e(feature)+'</span>').join('')+'</div></article>').join('')+'</div></details>';
}
const faqGroups=[
 [
  "Sobre a contratação",
  [
   [
    "Como faço meu pedido?",
    "Escolha o serviço, o modelo e os adicionais desejados. Informe a data da celebração, confira a previsão de entrega e finalize o pagamento. Depois, preencha o briefing com todos os detalhes."
   ],
   [
    "Os modelos são personalizados?",
    "Sim! As imagens e os vídeos da loja são referências. Sua criação é produzida especialmente para sua celebração, considerando o tema e o modelo contratado."
   ],
   [
    "Posso contratar mais de um serviço?",
    "Sim! Você pode combinar convites, identidade visual e retrospectivas no mesmo pedido."
   ],
   [
    "Tenho desconto ao contratar mais de um serviço?",
    "Sim! Ao combinar duas categorias de serviços, você recebe 5% de desconto. Ao combinar convites, identidade visual e retrospectivas, recebe 10% de desconto. O benefício é aplicado aos serviços principais, conforme as condições comerciais vigentes."
   ]
  ]
 ],
 [
  "Convites digitais",
  [
   [
    "Meu filho pode aparecer no convite animado?",
    "Sim! Nos cinematográficos infantis, a criança pode ser representada como personagem de uma história animada, com cenas e falas de acordo com a proposta contratada."
   ],
   [
    "Qual a diferença entre convite em vídeo e interativo?",
    "O convite em vídeo é um arquivo para compartilhar. O interativo é acessado por um link e permite usar os recursos clicáveis contratados."
   ],
   [
    "Preciso instalar algum aplicativo?",
    "Não. Seus convidados podem assistir ao vídeo ou acessar o convite interativo diretamente pelo celular."
   ],
   [
    "Posso escolher qualquer tema para meu convite?",
    "Sim! Você não precisa escolher um tema disponível no nosso portfólio. Cada criação é personalizada, considerando suas referências, cores, personagens e preferências."
   ],
   [
    "Meu filho pode aparecer junto com os personagens favoritos dele?",
    "Sim! Nos modelos cinematográficos infantis, seu filho pode ser transformado em um personagem animado e viver uma aventura ao lado dos personagens do tema escolhido. A história, os cenários e as falas são personalizados conforme a proposta."
   ],
   [
    "Como funciona a confirmação de presença?",
    "Você pode escolher entre a confirmação simples pelo WhatsApp ou contratar a Confirmação de Presença Libri, que reúne as respostas dos convidados em um painel exclusivo para facilitar a organização da sua festa."
   ],
   [
    "Posso incluir sugestões de presentes no convite?",
    "Sim! Nos modelos interativos, você pode incluir sugestões de presentes, tamanhos de roupas, numeração de calçados, chave Pix ou link para uma lista de presentes, conforme os recursos contratados."
   ],
   [
    "Meu convite interativo tem prazo de validade?",
    "Sim. O link permanece disponível durante o período informado nas condições do modelo contratado. Durante esse período, você pode compartilhá-lo com seus convidados."
   ]
  ]
 ],
 [
  "Identidade visual e retrospectivas",
  [
   [
    "A identidade visual inclui produtos impressos?",
    "Não. A entrega é exclusivamente digital. As artes de papelaria contratadas são preparadas para impressão, que fica por conta da cliente."
   ],
   [
    "Posso contratar uma identidade sem mascotinho?",
    "Sim! As poses do mascotinho podem ser substituídas por variações de uma ilustração temática."
   ],
   [
    "Como envio as fotos da retrospectiva?",
    "Após a contratação, envie os materiais pelo WhatsApp, respeitando os limites do pacote escolhido."
   ],
   [
    "Quanto tempo terá minha retrospectiva?",
    "A duração depende das fotos, dos vídeos e da edição. Cada filme respeita o ritmo da história, sem duração final fixa."
   ]
  ]
 ],
 [
  "Prazos e pagamento",
  [
   [
    "Qual é o prazo de entrega?",
    "A previsão dos convites depende da agenda e do modelo escolhido. Identidades visuais e retrospectivas têm prazo mínimo de 15 dias corridos após pagamento, briefing e materiais necessários completos."
   ],
   [
    "Minha festa está próxima. Posso contratar?",
    "Entre em contato para verificar a possibilidade de encaixe urgente de convites. O encaixe depende de aprovação e possui adicional de 30% na condição padrão, informado antes do pagamento."
   ],
   [
    "Quais são as formas de pagamento?",
    "Pix ou cartão, com pagamento integral. O valor final é apresentado antes da confirmação do pedido."
   ]
  ]
 ],
 [
  "Aprovação e entrega",
  [
   [
    "Posso solicitar alterações?",
    "Sim, respeitando as condições do modelo contratado. Os ajustes devem ser solicitados em até 7 dias corridos após o envio da prévia, pelo WhatsApp."
   ],
   [
    "Como recebo minha criação?",
    "A entrega é digital, por arquivo ou link, conforme o serviço contratado."
   ],
   [
    "Por quanto tempo posso baixar meus arquivos?",
    "Os arquivos finais ficam disponíveis para download por 90 dias após a entrega, conforme o serviço. Recomendamos baixá-los e guardá-los em local seguro. A validade dos convites interativos segue as condições contratadas."
   ]
  ]
 ]
];
function shopFaq(){return '<section class="shop-faq"><h2>Perguntas frequentes</h2><p class="shop-faq-intro">Escolha um assunto para ver as respostas.</p><div class="shop-faq-grid">'+faqGroups.map(([title,items])=>'<details class="shop-faq-group"><summary class="shop-faq-category"><span><strong>'+e(title)+'</strong><small>'+items.length+' perguntas</small></span><span class="shop-faq-plus" aria-hidden="true">+</span></summary><div class="shop-faq-questions">'+items.map(([q,a])=>'<details class="shop-faq-question"><summary>'+e(q)+'</summary><p>'+e(a)+'</p></details>').join('')+'</div></details>').join('')+'</div>'+btn('shop-contact','','Ainda tem dúvidas? Fale comigo pelo WhatsApp','shop-primary shop-faq-contact')+'</section>';}

function shopFooter(contact={}){const city=[contact.city,contact.state].filter(Boolean).join(', ')||'Luziânia, Goiás';const email=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(contact.email||'')?contact.email:'';return shopFaq()+'<footer class="shop-footer"><div><span class="shop-kicker">Libri Convites</span><h2>Seu ateliê de celebrações</h2><p>'+e(city)+' · Atendimento digital</p>'+(contact.cnpj?'<p>CNPJ: '+e(contact.cnpj)+'</p>':'')+(contact.hours?'<p>'+e(contact.hours)+'</p>':'')+'</div><div>'+btn('shop-contact','','Conversar pelo WhatsApp','shop-link')+'<a href="https://www.instagram.com/libriconvites/" target="_blank" rel="noopener noreferrer">Instagram @libriconvites</a>'+(email?'<a href="mailto:'+e(email)+'">'+e(email)+'</a>':'')+'</div></footer>';}
function shopDetailHelp(){return '<details class="shop-detail-help"><summary>Produção, pagamento e aprovação</summary><p>Pagamento integral no Pix ou cartão. Após o pagamento, preencha o briefing. Consulte prazos e condições antes de contratar.</p>'+btn('shop-contact','','Falar com o ateliê')+'</details>';}
function shopTestimonials(s){
 const items=Array.isArray(s.testimonials)?s.testimonials:[];if(!items.length)return '';
 const slides=items.map((t,i)=>'<article role="group" aria-roledescription="depoimento" aria-label="'+(i+1)+' de '+items.length+'"><span aria-hidden="true" class="shop-quote-mark">“</span><blockquote id="shop-quote-'+i+'">'+e(t.quote)+'</blockquote><button type="button" class="shop-quote-toggle" aria-controls="shop-quote-'+i+'" aria-expanded="false" hidden>Ler mais</button><strong>'+e(t.name)+'</strong>'+(t.service?'<small>'+e(t.service)+'</small>':'')+'</article>').join('');
 return '<section class="shop-testimonials" aria-label="Depoimentos de clientes"><div class="shop-section-heading"><h2>Quem celebrou com a Libri</h2></div><div class="shop-testimonial-grid" tabindex="0" aria-label="Deslize para ler os depoimentos">'+slides+'</div>'+(items.length>1?'<div class="shop-testimonial-controls"><button type="button" data-testimonial-prev aria-label="Depoimento anterior">‹</button><span data-testimonial-position aria-live="off">1 / '+items.length+'</span><button type="button" data-testimonial-next aria-label="Próximo depoimento">›</button><button type="button" data-testimonial-pause aria-label="Pausar rotação automática">Pausar</button></div>':'')+'</section>';
}
export function mountShopTestimonials(root){
 const region=root.querySelector('.shop-testimonials'),rail=region?.querySelector('.shop-testimonial-grid');if(!rail)return;
 for(const card of rail.querySelectorAll('article')){const quote=card.querySelector('blockquote'),toggle=card.querySelector('.shop-quote-toggle');if(!quote||!toggle)continue;const measure=()=>{if(!card.classList.contains('shop-quote-expanded'))toggle.hidden=quote.scrollHeight<=quote.clientHeight+1;};toggle.addEventListener('click',()=>{const expanded=card.classList.toggle('shop-quote-expanded');toggle.setAttribute('aria-expanded',String(expanded));toggle.textContent=expanded?'Ler menos':'Ler mais';});measure();if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(measure);observer.observe(quote);}}
 const cards=[...rail.children],counter=region.querySelector('[data-testimonial-position]'),pause=region.querySelector('[data-testimonial-pause]');if(cards.length<2||!counter||!pause)return;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;let index=0,paused=reduced,hover=false,focused=false,lastTouch=0,timer;
 function show(i){index=(i+cards.length)%cards.length;rail.scrollTo({left:cards[index].offsetLeft-cards[0].offsetLeft,behavior:reduced?'instant':'smooth'});counter.textContent=(index+1)+' / '+cards.length;}
 function update(){const left=rail.scrollLeft;index=cards.reduce((best,c,i)=>Math.abs(c.offsetLeft-cards[0].offsetLeft-left)<Math.abs(cards[best].offsetLeft-cards[0].offsetLeft-left)?i:best,0);counter.textContent=(index+1)+' / '+cards.length;}
 function reflect(){pause.textContent=paused?'Reproduzir':'Pausar';pause.setAttribute('aria-label',paused?'Ativar rotação automática':'Pausar rotação automática');}
 region.querySelector('[data-testimonial-prev]').addEventListener('click',()=>{lastTouch=Date.now();show(index-1);});
 region.querySelector('[data-testimonial-next]').addEventListener('click',()=>{lastTouch=Date.now();show(index+1);});
 pause.addEventListener('click',()=>{paused=!paused;reflect();});
 rail.addEventListener('scroll',update,{passive:true});rail.addEventListener('pointerdown',()=>{lastTouch=Date.now();},{passive:true});
 rail.addEventListener('keydown',event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();lastTouch=Date.now();show(index+(event.key==='ArrowRight'?1:-1));}});
 region.addEventListener('pointerenter',()=>{hover=true;});region.addEventListener('pointerleave',()=>{hover=false;});
 region.addEventListener('focusin',()=>{focused=true;});region.addEventListener('focusout',event=>{if(!region.contains(event.relatedTarget))focused=false;});
 reflect();timer=setInterval(()=>{if(!region.isConnected){clearInterval(timer);return;}const b=region.getBoundingClientRect();if(!paused&&!hover&&!focused&&!document.hidden&&Date.now()-lastTouch>8000&&b.top<innerHeight&&b.bottom>0)show(index+1);},6500);
}
const occasionArt={
 birthday:'<path d="M7 16h26v13H7zM7 20c3 0 3-3 6-3s3 3 7 3 4-3 7-3 3 3 6 3M10 29v3m20-3v3M20 11v5M20 4c-4 4-2 7 0 7s4-3 0-7z"/><path d="M5 32h30"/>',
 wedding:'<circle cx="15" cy="23" r="9"/><circle cx="25" cy="23" r="9"/><path d="m20 5 3-3 3 3-3 5-3-5zM10 7l-2-3m24 3 2-3"/>',
 '15_years':'<path d="M7 15 11 25h18l4-10-8 5-5-9-5 9-8-5zM11 29h18M20 3v4M5 7l3 2m27-2-3 2"/><circle cx="7" cy="14" r="1.5"/><circle cx="33" cy="14" r="1.5"/>',
 other:'<path d="M8 13h24v19H8zM6 10h28v6H6zM20 10v22M20 10C10 10 9 2 14 3c4 1 6 7 6 7s2-6 6-7c5-1 4 7-6 7z"/><path d="m34 3 1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/>'
};
const occasionCopy={birthday:'Para os pequenos',wedding:'O grande dia','15_years':'Uma nova fase',other:'Todos os outros momentos'};
export function shopEvents(family,events){
 const primary=['birthday','wedding','15_years'];
 const tile=(code,title)=>'<span class="shop-occasion-emblem" aria-hidden="true"><svg viewBox="0 0 40 38" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">'+occasionArt[code]+'</svg></span><strong>'+e(title)+'</strong><small>'+e(occasionCopy[code])+'</small><span class="shop-occasion-chevron" aria-hidden="true">›</span>';
 const main=primary.flatMap(key=>events.filter(x=>x[0]===key));
 const others=events.filter(x=>!primary.includes(x[0]));
 const eventButton=([code,name])=>btn('shop-event',code,tile(code,code==='wedding'?'Casamento':labels[code]||name),'shop-event-card shop-occasion-tile');
 return shopHeading(SHOP_FAMILIES.find(x=>x[0]===family)?.[1]||'Celebrações','O que vamos celebrar?')+'<div class="shop-event-grid shop-event-grid-editorial">'+main.map(eventButton).join('')+(others.length?btn('shop-event','other',tile('other','Outras celebrações'),'shop-event-card shop-event-other shop-occasion-tile'):'')+'</div>';
}
const museSoundIcon='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><g class="muse-muted"><path d="m16 9 6 6m0-6-6 6"/></g><g class="muse-audible"><path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/></g></svg>';
export function shopPortfolio(entries,{home=false,filtered=false}={}){
 if(!entries.length)return '<section class="shop-portfolio" aria-label="Galeria"><h2>Galeria</h2><p>Novos exemplos serão publicados em breve.</p></section>';
 const isMuse=entries.every(x=>x.type==='clip'&&x.video);
 const cards=entries.map((x,i)=>{
  const ratio=Number(x.ratio)>0?Math.min(4,Math.max(.25,Number(x.ratio))):9/16;
  if(x.type==='clip'&&x.video)return '<article class="shop-portfolio-card shop-muse-card" style="--muse-ratio:'+ratio+'"><div class="shop-portfolio-media shop-portfolio-live"><span class="shop-muse-loading" aria-hidden="true"><span></span></span><video data-muse-src="'+e(x.video)+'" muted loop playsinline preload="none" aria-label="'+e(x.title)+'"></video><button type="button" class="shop-muse-sound" aria-label="Ativar som de '+e(x.title)+'" aria-pressed="false">'+museSoundIcon+'</button><button type="button" class="shop-muse-retry" hidden>Reproduzir vídeo</button></div><div class="shop-portfolio-copy"><h3>'+e(x.title)+'</h3></div></article>';
  return '<article class="shop-portfolio-card"><a class="shop-portfolio-media" href="'+e(x.url)+'" target="_blank" rel="noopener noreferrer" aria-label="Ver exemplo de '+e(x.title)+'">'+(x.preview?'<img loading="'+(i===0&&home?'eager':'lazy')+'" decoding="async" src="'+e(x.preview)+'" alt="'+e(x.title)+'">':'<span class="shop-portfolio-placeholder">'+shopArtwork(x.event||'birthday',x.format||'interactive_essential',x.family||'invitation')+'</span>')+'</a><div class="shop-portfolio-copy"><small>'+e(x.family==='identity'?'Identidade visual':x.family==='retrospective'?'Retrospectiva':'Convites digitais')+'</small><h3>'+e(x.title)+'</h3>'+(x.price?'<p>'+e(x.price)+'</p>':'')+'<a class="shop-portfolio-link" href="'+e(x.url)+'" target="_blank" rel="noopener noreferrer">Ver exemplo <span aria-hidden="true">↗</span></a></div></article>';
 });
 return '<section class="shop-portfolio" aria-label="Galeria"><div class="shop-section-heading shop-gallery-heading"><h2>Galeria</h2>'+(isMuse?'<div class="shop-gallery-arrows"><button type="button" class="shop-gallery-prev" aria-label="Vídeos anteriores">‹</button><button type="button" class="shop-gallery-next" aria-label="Próximos vídeos">›</button></div>':'')+'</div> <div class="shop-portfolio-rail'+(isMuse?' shop-muse-rail':'')+'" tabindex="0" aria-label="Exemplos de convites">'+cards.join('')+'</div><div class="shop-portfolio-controls"><button type="button" class="shop-gallery-pause" aria-label="Pausar galeria">Pausar</button></div></section>';
}
export function mountShopPortfolio(root){
 for(const node of root.querySelectorAll('[data-approved-cover]')){if(node.dataset.coverMounted)continue;node.dataset.coverMounted='1';const img=new Image();img.alt='';img.decoding='async';img.onload=()=>{if(node.isConnected)node.replaceChildren(img);};img.src=node.dataset.approvedCover;}
 for(const img of root.querySelectorAll('.shop-portfolio-media img')){const remove=()=>img.remove();img.addEventListener('error',remove,{once:true});if(img.complete&&!img.naturalWidth)remove();}
 for(const rail of root.querySelectorAll('.shop-portfolio-rail')){
  if(rail.dataset.autoMounted)continue;rail.dataset.autoMounted='1';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,section=rail.closest('.shop-portfolio');
  const originals=[...rail.children];
  if(!reduced&&originals.length>1){for(const card of originals){const clone=card.cloneNode(true);clone.classList.add('shop-loop-clone');clone.setAttribute('aria-hidden','true');clone.querySelectorAll('button,a,input,[tabindex]').forEach(el=>el.tabIndex=-1);rail.append(clone);}}
  const control=rail.parentElement.querySelector('.shop-gallery-pause'),videos=[...rail.querySelectorAll('video[data-muse-src]')],visible=new Set();
  let paused=reduced,last=0,position=rail.scrollLeft,scrollPaused=false,nextAt=0;
  const cards=[...rail.children],prev=section.querySelector('.shop-gallery-prev'),next=section.querySelector('.shop-gallery-next');
  function advance(direction,wrap=false){
   const max=rail.scrollWidth-rail.clientWidth,current=rail.scrollLeft;
   if(max<=2)return;
   const offsets=cards.map(c=>c.offsetLeft-cards[0].offsetLeft);
   const target=direction>0?offsets.find(x=>x>current+5):offsets.slice().reverse().find(x=>x<current-5);
   const left=direction>0&&current>=max-5?(wrap?0:max):direction<0&&current<=5?0:Math.min(max,target??(direction>0?max:0));
   rail.scrollTo({left,behavior:reduced?'instant':'smooth'});
  }
  prev?.addEventListener('click',()=>{nextAt=performance.now()+10000;advance(-1);});
  next?.addEventListener('click',()=>{nextAt=performance.now()+10000;advance(1);});
  function sound(v,on){v.muted=!on;const b=v.parentElement?.querySelector('.shop-muse-sound');if(b){b.setAttribute('aria-label',(on?'Silenciar ':'Ativar som de ')+v.getAttribute('aria-label'));b.setAttribute('aria-pressed',String(on));}}
  function playVisible(){
   for(const v of videos){
    if(!paused&&!document.hidden&&visible.has(v)){if(!v.src)v.src=v.dataset.museSrc;if(v.paused)v.play().catch(()=>{if(v.isConnected&&visible.has(v)&&!paused&&!document.hidden)v.parentElement.querySelector('.shop-muse-retry').hidden=false;});}
    else{v.pause();sound(v,false);}
   }
  }
  const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting&&entry.intersectionRatio>=.5)visible.add(entry.target);else visible.delete(entry.target);}playVisible();},{threshold:[0,.5]});
  for(const v of videos){
   v.muted=true;observer.observe(v);
   const media=v.parentElement,retry=media.querySelector('.shop-muse-retry');
   const ready=()=>{media.classList.add('is-ready');media.classList.remove('is-unavailable');retry.hidden=true;};
   v.addEventListener('loadedmetadata',()=>{if(v.videoWidth&&v.videoHeight){const actual=v.videoWidth/v.videoHeight,card=v.closest('.shop-muse-card'),previous=Number(card.style.getPropertyValue('--muse-ratio'));if(Math.abs(actual-previous)>.025)card.style.setProperty('--muse-ratio',String(actual));}});
   v.addEventListener('loadeddata',ready);v.addEventListener('playing',ready);
   let retries=0;v.addEventListener('error',()=>{media.classList.remove('is-ready');if(retries<1&&visible.has(v)){retries++;setTimeout(()=>{if(v.isConnected&&v.error&&visible.has(v)){v.load();playVisible();}},800);}else{retry.hidden=false;media.classList.add('is-unavailable');}});
   retry.addEventListener('click',()=>{if(!visible.has(v))return;paused=false;if(v.error){retries=0;v.src=v.dataset.museSrc;v.load();}sync();});

   const button=v.parentElement.querySelector('.shop-muse-sound');
   button?.addEventListener('click',()=>{if(!visible.has(v))return;const on=v.muted;for(const other of videos)sound(other,false);paused=false;sync();sound(v,on);v.play().catch(()=>{sound(v,false);});});
  }
  const sync=()=>{rail.classList.toggle('shop-rail-moving',!videos.length&&!paused&&!scrollPaused);if(control){control.textContent=paused?'Reproduzir':'Pausar';control.setAttribute('aria-label',paused?'Reproduzir galeria':'Pausar galeria');}playVisible();};
  const stop=()=>{scrollPaused=true;nextAt=performance.now()+10000;position=rail.scrollLeft;rail.classList.remove('shop-rail-moving');};
  rail.addEventListener('pointerdown',stop,{passive:true});rail.addEventListener('focusin',stop);rail.addEventListener('pointerup',()=>{scrollPaused=false;nextAt=performance.now()+10000;},{passive:true});rail.addEventListener('pointercancel',()=>{scrollPaused=false;nextAt=performance.now()+10000;},{passive:true});rail.addEventListener('focusout',()=>{scrollPaused=false;nextAt=performance.now()+10000;});rail.addEventListener('wheel',()=>{nextAt=performance.now()+10000;},{passive:true});
  control?.addEventListener('click',()=>{paused=!paused;scrollPaused=paused;nextAt=performance.now()+7000;position=rail.scrollLeft;sync();});
  const visibility=()=>playVisible();document.addEventListener('visibilitychange',visibility);sync();
  function frame(time){if(!rail.isConnected){observer.disconnect();document.removeEventListener('visibilitychange',visibility);for(const v of videos)v.pause();return;}const dt=Math.min(50,time-(last||time));last=time;const clone=rail.querySelector('.shop-loop-clone');const seam=clone?clone.offsetLeft-originals[0].offsetLeft:0;if(!paused&&!scrollPaused&&!document.hidden&&time>=nextAt&&(!videos.length||visible.size)&&!videos.some(v=>!v.muted)&&seam>0&&rail.scrollWidth-rail.clientWidth>=seam){if(Math.abs(rail.scrollLeft-position)>3)position=rail.scrollLeft;position+=dt*.022;if(position>=seam)position-=seam;rail.scrollLeft=position;}else position=rail.scrollLeft;requestAnimationFrame(frame);}requestAnimationFrame(frame);
 }
}
export function shopBrowse(events,filter,items,portfolio=''){return shopHeading(filter?'Convites digitais':'',filter?(labels[filter]||'Outras celebrações'):'Convites digitais')+'<div class="shop-filters" aria-label="Filtrar por celebração">'+[['','Todos'],...events].map(([code,name])=>'<button type="button" data-action="shop-filter" data-value="'+e(code)+'" aria-pressed="'+(filter===code)+'">'+e(labels[code]||name)+'</button>').join('')+'</div><div class="shop-catalog-meta">'+items.length+' '+(items.length===1?'modelo':'modelos')+'</div><div class="shop-product-grid">'+items.map(item=>card(item.event,item,'invitation','shop-feature',filter||'')).join('')+'</div>'+shopCompare(items)+portfolio;}
export function shopCatalogue(family,event,items){return shopHeading(family==='invitation'?'Convites digitais':'Coleção Libri',family==='invitation'?(labels[event]||'Escolha seu modelo'):(SHOP_FAMILIES.find(x=>x[0]===family)?.[1]||'Escolha seu pacote'))+(family==='invitation'?'<div class="shop-occasion-actions">'+btn('shop-events','','Trocar celebração','shop-event-change')+btn('shop-browse','','Ver todos os formatos','shop-event-change')+'</div>':'')+'<div class="shop-catalog-meta"><span>'+items.length+' '+(items.length===1?'produto':'produtos')+'</span></div><div class="shop-product-grid">'+items.map(item=>card(event,item,family)).join('')+'</div>'+(family==='invitation'?shopCompare(items):'<p class="shop-catalog-delivery">Prazo mínimo de 15 dias após pagamento e dados e materiais completos, conforme o serviço.</p>')+(items.length?'':'<p>Nenhum produto disponível para esta celebração no momento.</p>');}
export function shopCinematicChoice(event,items){
 const copy={cinematic_video:['Cinematográfico em Vídeo','Um vídeo para enviar pelo WhatsApp, sem botões clicáveis.'],cinematic_interactive:['Cinematográfico Interativo (com botões)','Nossa experiência principal: filme personalizado com recursos interativos contratados.']};
 return shopHeading(labels[event]||'Convites digitais','Cinematográfico','01. Escolha como deseja convidar')+'<p class="shop-cinema-intro">A mesma qualidade cinematográfica, duas formas de convidar.</p><div class="shop-cinema-formats">'+items.map(item=>{const [title,description]=copy[item.code];return '<article class="shop-cinema-format">'+cover(event,item.code,'invitation')+'<div><h2>'+e(title)+'</h2>'+cardPrice(item.price)+'<p>'+e(description)+'</p>'+btn('shop-cinematic-format',item.code,'Escolher este formato','shop-primary')+cinemaDemoLink(event,item.code)+'</div></article>';}).join('')+'</div><p class="shop-cinema-intro">Na próxima etapa, você verá todos os pacotes de cenas e seus valores.</p>';
}
export function shopCartCover(event,product,family){return cover(event,product,family);}
export function shopDetail({family,event,item,includes,configuration,examples,price,available,needsScenes=false,showScenePrice=false,error,delivery='',cinematicOptions=[]}){
 const alternate=cinematicOptions.find(x=>x.code!==item.code);const formats=alternate?'<div class="shop-format-change"><button type="button" data-action="shop-cinematic-format" data-value="'+e(alternate.code)+'">Trocar para '+(alternate.code==='cinematic_video'?'vídeo':'interativo')+' <span aria-hidden="true">↔</span></button></div>':'';
 const copy=shopCommercialCopy(event,item,family);
 const description=(copy.highlight?'<p class="shop-detail-quick">'+e(copy.highlight)+'</p>':'')+(copy.summary?'<p class="shop-detail-quick">'+e(copy.summary)+'</p>':'');
 const extraDescription=copy.description?'<details class="shop-detail-section shop-detail-explain"><summary>Entenda melhor</summary><p>'+e(copy.description)+'</p></details>':'';
 return '<article class="shop-detail shop-detail-editorial"><div class="shop-detail-title">'+shopHeading(family==='invitation'?(labels[event]||'Convites digitais'):(SHOP_FAMILIES.find(x=>x[0]===family)?.[1]||'Coleção Libri'),item.name)+'<strong class="shop-price shop-detail-price" aria-live="polite">'+e(price)+'</strong>'+(family==='invitation'?'<a class="shop-product-demo-jump" href="#shop-product-demo">▶ Ver convite em ação</a>':'')+'</div><div class="shop-detail-media">'+cover(event,item.coverCode||item.code,family)+'</div><div class="shop-detail-copy">'+formats+description+(configuration?'<div class="shop-personalize" id="shop-personalize">'+configuration+'</div>':'')+(error?'<p role="alert" class="shop-error">'+e(error)+'</p>':'')+'<div class="shop-purchase">'+(showScenePrice?'<div class="shop-selection-total"><span>Valor do convite</span><strong class="shop-purchase-price" aria-live="polite">'+e(available?price:'Escolha as cenas')+'</strong></div>':'')+'<button type="button" class="shop-primary" data-action="shop-add" data-shop-purchase '+(!available&&!needsScenes?'disabled':'')+'>'+(available?'Continuar':needsScenes?'Escolher quantidade de cenas ↑':'Indisponível')+'</button></div>'+(family==='invitation'?'<div id="shop-product-demo" class="shop-examples" data-shop-examples="'+e(item.coverCode||item.code)+'">'+(examples||'')+'</div>'+fullDemoLink(event,item.code):'')+(family!=='invitation'?'<small>Prazo mínimo de 15 dias corridos após pagamento, briefing e materiais necessários completos.</small>':'')+(includes.length?'<details class="shop-detail-section shop-includes"><summary>O que você recebe</summary><div class="shop-includes-groups">'+groupShopIncludes(family,includes).map(group=>(group.title?'<h3>'+e(group.title)+'</h3>':'')+'<ul>'+group.items.map(x=>'<li><span class="shop-includes-check" aria-hidden="true">✓</span><span>'+e(x)+'</span></li>').join('')+'</ul>').join('')+'</div></details>':'')+extraDescription+delivery+shopDetailHelp()+'</div></article>';
}
