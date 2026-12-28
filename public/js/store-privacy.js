// Shared, first-party store privacy preference. No marketing cookies or tracking SDKs.
const KEY='libriPrivacyV1';
const CONTACT_KEY='libriContactConsentV1';
export function recoveryContactAllowed(){try{return localStorage.getItem(CONTACT_KEY)==='allow';}catch{return false;}}
function setContactPreference(value){try{localStorage.setItem(CONTACT_KEY,value?'allow':'deny');}catch{}window.dispatchEvent(new CustomEvent('libri-contact-privacy-change',{detail:{allowed:value}}));}
if(typeof window!=='undefined')window.addEventListener('storage',e=>{if(e.key===CONTACT_KEY)window.dispatchEvent(new CustomEvent('libri-contact-privacy-change',{detail:{allowed:e.newValue==='allow'}}));});
let sessionChoice=null;
function preference(){try{const value=localStorage.getItem(KEY);if(['allow','allow_named','deny'].includes(value))return value;}catch{}return sessionChoice;}
if(typeof window!=='undefined')window.addEventListener('storage',e=>{if(e.key!==KEY)return;sessionChoice=['allow','allow_named','deny'].includes(e.newValue)?e.newValue:null;window.dispatchEvent(new CustomEvent('libri-privacy-change',{detail:{previous:e.oldValue,value:sessionChoice}}));});
export function analyticsAllowed(){return ['allow','allow_named'].includes(preference());}
export function namedAnalyticsAllowed(){return preference()==='allow_named';}
export function extendedAnalyticsAllowed(){return analyticsAllowed();}
function setPreference(value){
 if(!['allow','allow_named','deny'].includes(value))return;
 const previous=preference();sessionChoice=value;try{localStorage.setItem(KEY,value);}catch{}
 window.dispatchEvent(new CustomEvent('libri-privacy-change',{detail:{previous,value}}));
 if(value==='deny')try{sessionStorage.removeItem('libriStoreJourneyV1');}catch{}
}
export function mountStorePrivacy({store=true}={}){
 if(!document.body||document.getElementById('libri-privacy'))return;
 const wrapper=document.createElement('footer');wrapper.id='libri-privacy';wrapper.className='libri-privacy';
 wrapper.innerHTML='<div class="libri-privacy-links"><button type="button" data-privacy="privacy">Privacidade</button><button type="button" data-privacy="cookies">Cookies e armazenamento</button>'+(store?'<button type="button" data-privacy="preferences">Preferências de privacidade</button>':'')+'</div>';
 document.body.append(wrapper);
 const dialog=document.createElement('dialog');dialog.className='libri-privacy-dialog';dialog.setAttribute('aria-labelledby','libri-privacy-title');document.body.append(dialog);
 const content={
 privacy:'<p>Os dados de contato e da comemoração são usados para preparar a contratação, processar o pagamento, prestar o serviço e atender a cliente. Se você autorizar o atendimento de compra não concluída, a Libri poderá usar seu WhatsApp para essa finalidade. Você pode retirar a autorização nas preferências ou pelos canais oficiais. O briefing pode conter fotos e referências enviadas após a contratação. O acesso ao pedido deve ser mantido privado; não compartilhe seu link pessoal.</p><p>O pagamento é processado pelo Mercado Pago. A Libri mantém registros necessários ao atendimento, histórico, comprovação das transações e obrigações aplicáveis. Prazos de acesso aos arquivos são informados nas condições do serviço.</p><p>Para solicitar acesso ou correção de dados, tratar dúvidas de privacidade ou exercer seus direitos, fale com a Libri pelos canais oficiais: <a href="https://www.instagram.com/libriconvites/" target="_blank" rel="noopener noreferrer">@libriconvites</a>.</p>',
 cookies:'<p>Utilizamos armazenamento local e de sessão para preservar escolhas, preferências e a tentativa de pagamento, evitando perda de progresso e cobranças duplicadas. Esses recursos essenciais não dependem da aceitação de análise opcional.</p><p>Se permitir análise sem nome, registramos etapas com um identificador temporário e podemos associar a jornada a um pedido para medir conversão. Para a análise opcional de navegação, também registramos a categoria da origem e da mídia (por exemplo, Instagram e anúncio), dispositivo, país, região, cidade aproximada pela rede e modelos visualizados ou adicionados à sacola. Não armazenamos o endereço IP, URL de referência completa ou valores livres de parâmetros de campanha nesses registros. Esses dados aparecem em relatórios agregados. Ao escolher análise com nome, também registramos o nome informado na saudação e a última etapa para entender compras não concluídas. Não coletamos telefone, Instagram, respostas de briefing ou credenciais para análise. Os registros são eliminados periodicamente após 90 dias sem nova etapa. Retirar a autorização solicita a remoção do nome e, se a análise for recusada, dos dados ampliados da jornada atual, com nova tentativa quando a conexão voltar; para outras jornadas, fale com a Libri pelos canais oficiais. Recusar não altera os preços nem impede a compra.</p><p>A autorização opcional para contato pelo WhatsApp usa o número que você informar na etapa de dados, separadamente da análise de navegação. Não são enviados contatos automáticos. Esta loja não instala cookies opcionais de publicidade. O ambiente de pagamento externo tem suas próprias políticas.</p>',
 preferences:'<p>O armazenamento essencial mantém o pedido e a recuperação de pagamento. A análise é opcional. Aceite ou recuse a análise de etapas, origem, dispositivo, localização aproximada e interesse em modelos, sem nome. A autorização para atendimento pelo WhatsApp é separada da análise: usada somente para ajudar a concluir um pedido iniciado, sem disparo automático. Contatos autorizados são armazenados por até 90 dias e podem ser revogados neste navegador ou pelos canais oficiais. Autorizações antigas de identificação continuam revogáveis. Retirar a identificação solicita a remoção do nome da jornada atual quando houver comunicação com o servidor; registros comerciais necessários ao pedido não são apagados.</p>'
 };
 function open(type){
 const title=type==='privacy'?'Privacidade':type==='cookies'?'Cookies e armazenamento':'Preferências de privacidade';
 dialog.innerHTML='<div class="libri-privacy-head"><h2 id="libri-privacy-title">'+title+'</h2><button type="button" data-privacy="close" aria-label="Fechar">×</button></div>'+content[type]+(type==='preferences'?'<p><label><input type="checkbox" id="libri-analysis-opt" '+(analyticsAllowed()?'checked':'')+'> Análise de navegação sem nome</label></p><p><label><input type="checkbox" id="libri-contact-opt" '+(recoveryContactAllowed()?'checked':'')+'> Contato pelo WhatsApp para ajudar a concluir minha compra</label></p><div class="libri-privacy-actions"><button type="button" data-privacy="essential_only">Somente essenciais</button><button type="button" data-privacy="save_preferences">Salvar preferências</button></div>':'<button type="button" data-privacy="close">Entendi</button>');
 if(!dialog.open)dialog.showModal();
 }
 function action(e){const type=e.target.closest('[data-privacy]')?.dataset.privacy;if(!type)return;if(type==='close'){dialog.close();return;}if(type==='accept_all'||type==='essential_only'){setContactPreference(type==='accept_all');setPreference(type==='accept_all'?'allow':'deny');dialog.close();renderBanner();return;}if(type==='save_preferences'){setContactPreference(dialog.querySelector('#libri-contact-opt')?.checked===true);setPreference(dialog.querySelector('#libri-analysis-opt')?.checked?'allow':'deny');dialog.close();renderBanner();return;}if(['allow','allow_named','deny'].includes(type)){setPreference(type);dialog.close();renderBanner();return;}open(type);}
 wrapper.addEventListener('click',action);dialog.addEventListener('click',action);
 const banner=document.createElement('aside');banner.className='libri-privacy-banner';banner.setAttribute('aria-label','Análise de navegação opcional');wrapper.before(banner);banner.addEventListener('click',action);
 function renderBanner(){
  let chosen=false;try{chosen=localStorage.getItem(CONTACT_KEY)!==null;}catch{}banner.hidden=!store||(preference()!==null&&chosen);
  if(!banner.hidden)banner.innerHTML='<strong>Privacidade e cookies</strong><p>O armazenamento essencial mantém seu pedido. Com sua autorização, analisamos a navegação e podemos ajudar você a concluir sua compra pelo WhatsApp.</p><div class="libri-privacy-actions"><button type="button" data-privacy="essential_only">Somente essenciais</button><button type="button" data-privacy="accept_all">Aceitar todos</button><button type="button" data-privacy="preferences">Personalizar</button></div>';
 }
 renderBanner();
}
