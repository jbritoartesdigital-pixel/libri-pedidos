import {buildV2BriefingSimulationSchema} from './briefing-schema-v2.v119.js?v=127';
import {buildAtelieBriefingBlueprint} from './briefing-schema-atelie.v119.js';
const fail=(message,status=422)=>{const e=new Error(message);e.status=status;throw e;};
const field=(key,label,type='text',options={})=>({key,label,type,...options});
const section=(id,title,fields)=>({id,title,fields});
const sharedKeys=new Set(['theme_or_style','joint_celebration','joint_honorees','age','special_info','event_time','venue_name','venue_address']);
const filled=v=>Array.isArray(v)?v.length>0:v!==null&&v!==undefined&&String(v).trim()!=='';
export function retroSpec(snapshot){
  const r=snapshot.variant?.config?.retrospective;
  if(!r||!Number.isSafeInteger(r.maxPhotos)||r.maxPhotos<1||!Number.isSafeInteger(r.maxVideos)||r.maxVideos<0)
    fail('Os limites contratados da retrospectiva ainda precisam ser definidos.',409);
  const quantity=code=>(snapshot.v3Extras||[]).filter(x=>x.code===code).reduce((n,x)=>n+x.quantity,0);
  return {...r,maxPhotos:r.maxPhotos+25*quantity('retro_more_photos'),maxVideos:r.maxVideos+5*quantity('retro_more_videos'),
    maxTotalVideoSeconds:Number.isSafeInteger(r.maxTotalVideoSeconds)?r.maxTotalVideoSeconds+300*quantity('retro_more_videos'):null,
    captionsIncluded:r.captionsIncluded||quantity('retro_captions')>0,
    rawVideoSeconds:600*quantity('retro_long_video')};
}
export function buildV3ModuleSchema(order,services,module,drafts={}){
  const shared=drafts.shared||{};
  const data=drafts[module]||{};
  const invitation=services.find(s=>s.family==='convite');
  const addedInvite=!!invitation?.origin_supplement_id;
  const honoreeCount=order.event_type==='birthday'&&Number.isInteger(invitation?.snapshot?.honoreeCountContracted)?invitation.snapshot.honoreeCountContracted:null;
  const eventSubtype=String(order.event_subtype||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const wedding=order.event_type==='wedding',debut=order.event_type==='15_years',adult=order.event_type==='birthday'&&eventSubtype.includes('adulto');
  const choices=(pairs)=>pairs.map(([value,label])=>({value,label}));
  const opt=(key,label,type='text',options={})=>field(key,label,type,options);
  const inviteSchema=invitation?buildV2BriefingSimulationSchema({
    product:invitation.snapshot.product,eventType:order.event_type,addons:invitation.snapshot.addons||[],
    data:addedInvite?{...shared,...drafts.convite}:{...drafts.convite,...shared}
  }):null;
  if(module==='shared'){
    if(inviteSchema&&!addedInvite){
      const sections=inviteSchema.sections.filter(s=>s.id==='event');
      if(honoreeCount){
        for(const sec of sections){
          sec.fields=sec.fields.filter(f=>!['joint_celebration','joint_honorees','age'].includes(f.key));
          sec.fields.push(field('age',honoreeCount>1?'Idade do aniversariante principal':'Quantos anos vai fazer?','number',{required:!adult,min:1,max:120}));
          for(let i=1;i<honoreeCount;i++)sec.fields.push(field('extra_honoree_name_'+i,'Nome do aniversariante adicional '+i,'text',{required:true}),field('extra_honoree_age_'+i,'Idade do aniversariante adicional '+i,'number',{required:true,min:1,max:120}));
        }
      }
      const fields=sections[0].fields;
      if(wedding){
        for(const f of fields){if(f.key==='event_time')f.label='Horário da cerimônia';if(f.key==='venue_name')f.label='Local da cerimônia';if(f.key==='venue_address')f.label='Endereço da cerimônia';}
        fields.push(opt('wedding_display_names','Como os nomes devem aparecer no convite?'),opt('reception_mode','Onde será a recepção?','choice',{options:choices([['same','Mesmo local'],['different','Outro local'],['none','Não haverá recepção']])}));
        if(shared.reception_mode==='different')fields.push(opt('reception_name','Local da recepção','text',{required:true}),opt('reception_address','Endereço da recepção','textarea',{required:true}),opt('reception_time','Horário da recepção','time'));
        fields.push(opt('wedding_parents','Desejam incluir o nome dos pais?','choice',{options:choices([['yes','Sim'],['no','Não']])}));
        if(shared.wedding_parents==='yes')fields.push(opt('bride_parents','Pais da noiva','textarea'),opt('groom_parents','Pais do noivo','textarea'));
      }
      if(debut||wedding)fields.push(opt('dress_code','Traje sugerido aos convidados'));
      if(eventSubtype.includes('batizado')||order.event_type==='baptism'){for(const f of fields){if(f.key==='venue_name')f.label='Igreja ou local da cerimônia';if(f.key==='event_time')f.label='Horário da cerimônia';}fields.push(opt('baptism_reception','Local e endereço da recepção, se houver','textarea'));}
      if(eventSubtype.includes('formatura'))fields.push(opt('graduation_course','Curso'),opt('graduation_institution','Instituição'));
      if(eventSubtype.includes('bodas'))fields.push(opt('anniversary_years','Anos de casamento','number',{min:1,max:100}));
      if(eventSubtype.includes('cha de bebe')||eventSubtype.includes('revelacao'))fields.push(opt('baby_name','Nome do bebê, se já definido'));
      return {sections,uploadRules:[]};
    }
    const fields=[field('theme_or_style','Tema ou estilo da comemoração','text',{required:true})];
    if(order.event_type==='birthday'){
      fields.push(field('joint_celebration','A festa tem mais de um aniversariante?','choice',{required:true,options:[{value:'no',label:'Não'},{value:'yes',label:'Sim'}]}));
      fields.push(shared.joint_celebration==='yes'
        ?field('joint_honorees','Nomes e idades','textarea',{required:true})
        :field('age','Idade','number',{required:true,min:1,max:120}));
    }
    fields.push(field('special_info','Informações gerais adicionais','textarea'));
    return {sections:[section('event','Sobre a comemoração',fields)],uploadRules:[]};
  }
  const service=services.find(s=>s.family===module);
  if(!service)fail('Este serviço não faz parte do pedido.',404);
  if(module==='convite'){
    const sections=inviteSchema.sections.filter(s=>!['event','references'].includes(s.id)).map(s=>({...s,title:({appearance:'Quem aparece no convite',visual:'Estilo do convite',product:'Personalize seu convite',addons:'Seus adicionais'})[s.id]||s.title,fields:s.fields.filter(f=>f.key!=='desired_colors'||filled(data.desired_colors)).map(f=>({
      ...f,...(f.key==='outfit_choice'?{required:false,label:'Como será a roupa?',help:'Opcional. A Libri pode escolher.'}:f.key==='visual_feeling'?{required:false,label:'Que sensação você quer para o convite?',options:[...(f.options||[]).filter(o=>o.value!=='libri_decides'),...choices([['emotional','Emocionante'],['playful','Lúdico'],['soft','Suave'],['grand','Grandioso']]),{value:'libri_decides',label:'Confio na criatividade da Libri'}]}:f.key==='interactive_resources'?{label:'Quais botões deseja incluir no convite?',max:null,help:'Selecione todas as opções desejadas.',options:[...(f.options||[]).map(o=>({...o,label:o.value==='simple_rsvp'?'Confirmação de presença':o.value==='gifts'?'Sugestões de presentes':o.label})),{value:'other',label:'Outro'}]}:{})
    }))})); 
    const visual=sections.find(s=>s.id==='visual');
    if(visual){
      visual.fields.push(...inviteSchema.sections.filter(s=>s.id==='references').flatMap(s=>s.fields).map(f=>({...f,label:'Alguma inspiração ou observação?',help:''})));
      visual.fields.push(opt('creative_freedom','Como prefere que a Libri desenvolva o convite?','choice',{options:choices([['free','Confio totalmente na criatividade da Libri'],['guided','Tenho preferências, mas a Libri pode criar livremente'],['specific','Tenho uma ideia específica']])}));
      if(data.creative_freedom==='specific'||data.creative_freedom==='guided')visual.fields.push(opt('creative_idea','Conte um pouco sobre sua ideia','textarea'));
      if(wedding)visual.fields.push(opt('guest_guidance','Orientações aos convidados (crianças, acompanhantes ou chegada)','textarea'),opt('wedding_identity','Possuem identidade visual ou monograma?','choice',{options:choices([['yes','Sim'],['no','Não']])}));
      if(debut||wedding)visual.fields.push(opt('special_message','Frase, versículo ou mensagem especial','textarea'));
    }
    const product=sections.find(s=>s.id==='product'),code=service.product_code||service.snapshot.product.code;
    if(product){
      const fields=product.fields,resources=data.interactive_resources||[];
      if(resources.includes('other'))fields.push(opt('other_buttons','Quais outros botões deseja incluir?','textarea',{required:true}));
      if(['interactive_gif','interactive_animated'].includes(code))fields.push(opt('animation_detail','Existe algum elemento que gostaria de ver animado?','textarea',{help:'Opcional. Conforme as possibilidades do modelo contratado.'}));
      if(['book','infinite','premium'].includes(code)){
        const contentKey=code==='book'?'book_important_content':'infinite_important_content';
        const old=fields.find(f=>f.key===contentKey);
        if(old){old.required=false;old.label='Quer contar algo especial ou sugerir conteúdo?';}
        const contentChoices=code==='book'?[['message','Mensagem especial'],['photos','Fotos reais'],['story','Uma pequena história'],['tribute','Homenagem'],['libri','Deixo a Libri criar']]:[['story','Nossa história'],['photos','Galeria de fotos'],['message','Mensagens especiais'],['guest_info','Informações aos convidados'],['other','Outro conteúdo']];
        fields.push(opt('content_choices','Quais conteúdos gostaria de incluir?','multi_choice',{options:choices(contentChoices)}));
        if(code==='premium')fields.push(opt('premium_experience','Como imagina a apresentação?','choice',{options:choices([['romantic','Romântica e emocionante'],['elegant','Elegante e sofisticada'],['immersive','Envolvente, com revelações e surpresas'],['libri','Confio na criatividade da Libri']])}));
      }
    }
    if((service.snapshot.v3Extras||[]).some(x=>x.code==='invite_gift_list')){
      let addons=sections.find(s=>s.id==='addons');if(!addons){addons=section('addons','Seus adicionais',[]);sections.push(addons);}
      addons.fields.push(opt('gift_list_items','Lista personalizada: presentes desejados','textarea',{required:true,help:'Até 30 itens, um por linha. Informe nomes, valores e links se tiver.'}),opt('gift_list_pix_notes','Preferências de Pix para a lista','textarea',{help:'Opcional. Se desejar, informe como prefere receber presentes.'}));
    }
    // Keep event-wide answers together; avoid empty sections.
    for(const sec of sections)if(sec.id==='visual')sec.title='Direção criativa';
    if(addedInvite){const extras=inviteSchema.sections.filter(s=>s.id==='event').flatMap(s=>s.fields).filter(f=>!sharedKeys.has(f.key)||['event_time','venue_name','venue_address'].includes(f.key));if(extras.length)sections.unshift(section('added_event','Dados adicionais do convite',extras));}
    // The service terms cover private production use; never request a second declaration here.
    const gift=service.snapshot.blackLibri?.gift;
    if(gift?.config?.giftOnly){
      const prize=gift.config.blackLibriPrizeCode;
      const fields=[field('black_gift_notes','Preferências para o presente '+gift.name,'textarea',{required:true,help:'Informe o texto, tema, cores, personagem ou mensagem desejada; se preferir, escreva que a Libri pode decidir.'})];
      if(['mini_retrospective','child_birthday'].includes(prize)){
        fields.push(field('black_gift_media_authorization','Possui autorização do responsável para utilizar as fotos neste presente?','choice',{required:true,options:['sim','não']}),
          field('black_gift_media_sent','Envie as fotos pelo WhatsApp da Libri, como documentos, identificando seu pedido e o presente. Já enviou?', 'choice',{required:true,options:['sim','não']}));
      }
      sections.push(section('black_gift','Seu presente Black Libri',fields));
    }
    const original=inviteSchema.uploadRules,person=original.find(r=>r.fieldKey==='person_photos'),outfit=original.find(r=>r.fieldKey==='outfit_photos'),refs=original.find(r=>r.fieldKey==='reference_files');
    const personal=r=>({...r,authorized:data.private_photo_authorization!=='não'});
    const uploadRules=[
      ...(person?[personal({...person,label:wedding?'Fotos do casal':debut?'Foto do rosto da debutante':'Foto do rosto',help:wedding?'Fotos juntos ou separados, como preferirem.':'Uma foto nítida da pessoa.',min:data.appearance_choice==='yes'?1:0}),...(!wedding?[personal({...person,fieldKey:'person_full_body',label:'Foto de corpo inteiro',help:'Opcional: uma foto em pé.',min:0,max:3})]:[]),personal({...outfit||person,fieldKey:outfit?'outfit_photos':'clothing_reference_photos',label:wedding?'Referências dos trajes':debut?'Referências do vestido':'Foto da roupa',help:'Opcional: envie a roupa desejada.',min:0,max:2})]:[]),
      ...(wedding&&data.wedding_identity==='yes'?[{...refs,fieldKey:'wedding_identity_files',label:'Identidade visual ou monograma',min:0,max:5}]:[]),
      ...(data.content_choices?.includes('photos')?[personal({...refs,fieldKey:'gallery_photos',label:'Fotos para a galeria ou livro',help:'Envie as fotos que deseja incluir.',min:0,max:20})]:[]),
      ...((service.snapshot.v3Extras||[]).some(x=>x.code==='invite_gift_list')?[{...refs,fieldKey:'gift_list_photos',label:'Fotos dos presentes',help:'Opcional: referências dos itens.',min:0,max:30}]:[]),
      ...(person&&honoreeCount>1?Array.from({length:honoreeCount-1},(_,i)=>personal({...person,fieldKey:'extra_honoree_face_'+(i+1),label:'Rosto · '+(shared['extra_honoree_name_'+(i+1)]||'aniversariante adicional '+(i+1)),help:'Uma foto nítida do rosto.',min:data.appearance_choice==='yes'?1:0,max:5})):[]),
      {...refs,fieldKey:'decoration_photos',label:'Foto da decoração',help:'Opcional: cores, mesa ou decoração da festa.',min:0,max:4},
      {...refs,label:'Outras referências',help:'Opcional: inspirações que ajudem na criação.',min:0}
    ];
    return {...inviteSchema,sections:sections.filter(s=>s.fields.length),uploadRules:uploadRules.map(r=>({...r,authorized:r.authorized!==false}))};
  }
  if(module==='identidade_visual'){
    const config=service.snapshot.variant?.config?.atelie||{};
    const pkg=service.product_code.replace(/^atelie_/,'');
    const atelie=buildAtelieBriefingBlueprint({event:{honoreeName:order.honoree_display_name,type:order.event_type,date:order.event_date},
      packageCode:pkg,contractedApplications:config.contractedApplications||[],requiresChildPhoto:true,
      data:{...data,theme:shared.theme_or_style,age:shared.age,multipleHonorees:shared.joint_celebration==='yes'?'sim':'não',honoreesNamesAges:shared.joint_honorees}});
    const sections=atelie.sections.filter(s=>s.id!=='celebracao').map(s=>({...s,fields:s.fields.filter(f=>f.key!=='theme').map(f=>
      f.key==='includedPosesInfo'&&config.includedMascotPoses?{...f,label:'Poses incluídas no pacote: '+config.includedMascotPoses}:f)}));
    const uploadRules=sections.flatMap(s=>s.fields.filter(f=>f.type==='upload').map(f=>({fieldKey:f.key,label:f.label,min:f.key==='childPhotos'?1:0,max:f.key==='childPhotos'?4:6,maxBytes:15*1024*1024,authorized:true})));
    return {sections:sections.map(s=>({...s,fields:s.fields.filter(f=>f.type!=='upload')})),uploadRules};
  }
  if(module==='retrospectiva'){
    const r=retroSpec(service.snapshot);
    return {sections:[section('story','A história que vamos contar',[
      field('story','Conte um pouco da história e dos momentos importantes','textarea',{required:true}),
      field('music_mode','Como vamos escolher a música?','choice',{required:true,options:['Libri escolhe','quero sugerir']}),
      ...(data.music_mode==='quero sugerir'?[field('music_reference','Música ou referência','text',{required:true})]:[]),
      field('dedication','Mensagem, homenagem ou dedicatória','textarea'),
      field('sequence_notes','Ordem das fotos, períodos ou pessoas importantes','textarea'),
      ...(r.captionsIncluded?[field('caption_notes','Legendas desejadas','textarea')]:[]),
      field('media_authorization','Possui autorização para usar os materiais enviados na criação contratada?','choice',{required:true,options:['sim','não']})
    ])],uploadRules:[],materials:{channel:'whatsapp',maxPhotos:r.maxPhotos,maxVideos:r.maxVideos,maxVideoSeconds:r.maxVideoSeconds||null,maxTotalVideoSeconds:r.maxTotalVideoSeconds,rawVideoSeconds:r.rawVideoSeconds,requiresAdminReceipt:true,storesFilesInR2:false}};
  }
  fail('Módulo inválido.');
}
