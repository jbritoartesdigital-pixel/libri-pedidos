import test from 'node:test';
import assert from 'node:assert/strict';
import {buildV3ModuleSchema} from '../public/js/briefing-schema-v3.v119.js';

const order={event_type:'birthday',event_subtype:'infantil',honoree_display_name:'Antonella',event_date:'2027-02-20'};
function schema(code='cinematic_interactive',data={},addons=[],extras=[]){
  const service={family:'convite',product_code:code,snapshot:{product:{code,name:'Convite'},addons,v3Extras:extras}};
  return buildV3ModuleSchema(order,[service],'convite',{shared:{theme_or_style:'Festa'},convite:data});
}
function fields(s){return s.sections.flatMap(section=>section.fields);}
function byKey(s,key){return fields(s).find(f=>f.key===key);}
function choices(f){return (f?.options||[]).map(o=>o.value??o);}

test('V3 reform asks mandatory representation without doll/realism choices',()=>{
  const s=schema();
  assert.deepEqual(choices(byKey(s,'appearance_choice')),['yes','no']);
  assert.equal(byKey(s,'appearance_choice').required,true);
  assert.equal(byKey(s,'visual_style'),undefined);
  assert.equal(byKey(s,'creative_freedom'),undefined);
  assert.equal(byKey(s,'desired_colors'),undefined);
  assert.equal(byKey(s,'artistic_style').required,undefined);
  assert.equal(byKey(s,'visual_feeling').required,false);
  assert.equal(byKey(s,'visual_feeling').max,2);
  assert.equal(byKey(s,'creative_preferences').maxLength,500);
  assert.equal(byKey(s,'personality_notes').maxLength,300);
  assert.equal(byKey(s,'family_memory').maxLength,300);
  assert.equal(byKey(s,'speech_preference').required,false);
  assert.equal(byKey(s,'music_choice').required,false);
  assert.ok(choices(byKey(s,'music_choice')).includes('no'));
  assert.equal(s.uploadRules.find(r=>r.fieldKey==='reference_files').max,3);
  assert.ok(!s.uploadRules.some(r=>r.fieldKey==='person_photos'));
});

test('V3 reform makes face photos conditional and keeps special outfits optional',()=>{
  const s=schema('cinematic_interactive',{appearance_choice:'yes',outfit_choice:'send_photo'});
  assert.equal(s.uploadRules.find(r=>r.fieldKey==='person_photos').min,1);
  assert.equal(s.uploadRules.find(r=>r.fieldKey==='person_photos').max,3);
  assert.equal(s.uploadRules.find(r=>r.fieldKey==='outfit_photos').max,2);
  assert.equal(byKey(s,'outfit_choice').required,false);
  assert.ok(byKey(s,'outfit_details'));
  const without=schema('cinematic_interactive',{appearance_choice:'no'});
  assert.ok(!without.uploadRules.some(r=>r.fieldKey==='person_photos'));
  assert.ok(!without.uploadRules.some(r=>r.fieldKey==='outfit_photos'));
});

test('V3 reform preserves optional location, WhatsApp RSVP and Other button',()=>{
  const s=schema('interactive_essential',{interactive_resources:['location','simple_rsvp','other'],simple_rsvp_contact:'other'});
  assert.equal(byKey(s,'location_url').required,false);
  assert.equal(byKey(s,'simple_rsvp_phone').required,true);
  assert.equal(byKey(s,'other_buttons').required,true);
  assert.ok(choices(byKey(s,'interactive_resources')).includes('other'));
  const paid=schema('interactive_essential',{},[{code:'libri_confirmation',name:'Confirmação Libri'}]);
  assert.ok(!choices(byKey(paid,'interactive_resources')).includes('simple_rsvp'));
});

test('V3 reform does not add cinematic dialogue to Essential',()=>{
  const s=schema('interactive_essential');
  assert.equal(byKey(s,'speech_preference'),undefined);
  assert.ok(byKey(s,'artistic_style'));
  assert.ok(byKey(s,'music_choice'));
});

test('gift choices remain conditional and historic decoration uploads remain read-only',()=>{
  const gift=schema('interactive_essential',{interactive_resources:['gifts'],gift_mode:'suggestions',gift_categories:['clothes','shoes']});
  assert.equal(byKey(gift,'gift_clothing_size').required,true);
  assert.equal(byKey(gift,'gift_shoe_size').required,true);
  const legacy=gift.uploadRules.find(r=>r.fieldKey==='decoration_photos');
  assert.equal(legacy.hidden,true);
  assert.equal(legacy.max,0);
  assert.equal(gift.uploadRules.find(r=>r.fieldKey==='reference_files').max,3);
});

test('book and retrospective keep their own product-specific fields',()=>{
  const book=schema('book');
  assert.ok(byKey(book,'book_important_content'));
  assert.equal(byKey(book,'speech_preference'),undefined);
  const retrospective={family:'retrospectiva',product_code:'retrospectiva_070',snapshot:{variant:{config:{retrospective:{maxPhotos:70,maxVideos:3,captionsIncluded:true}}}}};
  const retro=buildV3ModuleSchema(order,[retrospective],'retrospectiva',{retrospectiva:{}});
  assert.ok(byKey(retro,'music_mode'));
  assert.equal(byKey(retro,'artistic_style'),undefined);
});
