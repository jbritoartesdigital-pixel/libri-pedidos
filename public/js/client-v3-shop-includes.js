// Editorial descriptions of contracted deliverables. No pricing or scope changes.
const interactive=['Até três recursos interativos inclusos.','Música opcional inclusa.','Link exclusivo para compartilhamento.'];
const cinema=['Abertura animada personalizada.','História cinematográfica com a quantidade de cenas contratada.','Personagens e cenários inspirados no tema da festa.'];
export const INVITATION_INCLUDES=Object.freeze({
 cinematic_interactive:[...cinema,'Arte final com botões interativos.','Acesso à localização, confirmação pelo WhatsApp e sugestões de presentes.','Link exclusivo para compartilhar com os convidados.'],
 cinematic_video:[...cinema,'Encerramento com as informações da celebração.','Vídeo digital pronto para compartilhar pelo WhatsApp.'],
 interactive_animated:['Abertura animada exclusiva que revela seu convite.','Arte principal personalizada.',...interactive],
 interactive_gif:['Abertura temática personalizada.','Cenário animado em loop.','Informações do lembrete integradas ao tema.',...interactive],
 interactive_essential:['Arte digital personalizada com o tema da celebração.',...interactive],
 infinite:['Composição visual personalizada.','Abertura visual e até seis seções conectadas.','Navegação contínua ao deslizar a tela.','Acessos interativos às informações da celebração.','Contagem regressiva opcional inclusa.','Link exclusivo para compartilhamento.'],
 book:['Capa personalizada.','Até seis páginas internas exclusivas.','Experiência digital de folhear um livro.','Informações da celebração distribuídas pelas páginas.','Acessos interativos e link exclusivo.'],
 premium:['Abertura em envelope personalizado.','Monograma exclusivo do casal.','Composição visual personalizada para o casamento.','Experiência de navegação contínua.','Até três recursos interativos inclusos.','Música opcional inclusa.','Link exclusivo para compartilhar com os convidados.']
});
const categories={
 identity:[
  ['Identidade da celebração',/brasão|logotipo|monograma|assinatura/i],
  ['Ilustrações e estampas',/ilustração|ilustrad[oa]|mascote|pose|estampa|elemento/i],
  ['Aplicações e apresentação',/papelaria|paleta|tipogr|PDF|apresentação|simulação/i],
  ['Ajustes',/ajuste|revisão|revisões/i]
 ],
 retrospective:[
  ['Edição e narrativa',/abertura|trilha|música|transiç|dedicat|legenda|capítulo|animaç|narraç|edição/i],
  ['Entrega do seu filme',/full hd|resoluç|trailer|vertical|formato|entrega/i],
  ['Ajustes',/ajuste|revisão|revisões/i]
 ]
};
export function groupShopIncludes(family,items){
 if(!items.length)return [];
 if(!categories[family])return [{title:'',items:[...items]}];
 const groups=categories[family].map(([title])=>({title,items:[]})),other={title:'Também incluído',items:[]};
 for(const value of items){
  const i=categories[family].findIndex(([,match])=>match.test(value));
  (i<0?other:groups[i]).items.push(value);
 }
 return [...groups,other].filter(g=>g.items.length);
}
