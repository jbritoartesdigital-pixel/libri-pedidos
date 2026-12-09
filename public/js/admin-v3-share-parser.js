// Only explicitly labelled values, never infer names or payment terms from free text.
export function parseSharedOrderFields(text){
 const result={customer:{},event:{}},seen=new Set(),ambiguous=new Set();
 const keys={'nome da cliente':['customer','name'],'nome do cliente':['customer','name'],'cliente':['customer','name'],'whatsapp':['customer','whatsapp'],'telefone':['customer','whatsapp'],'e-mail':['customer','email'],'email':['customer','email'],'homenageado':['event','honoreeName'],'homenageada':['event','honoreeName'],'nome do aniversariante':['event','honoreeName'],'nome da aniversariante':['event','honoreeName'],'data da festa':['event','date'],'data do evento':['event','date']};
 for(const line of String(text||'').slice(0,12000).split(/\r?\n/)){
  const m=line.trim().match(/^\*?([^:\n]{1,70}):\*?\s*(.+)$/);if(!m)continue;
  const key=m[1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\*/g,'').trim(),target=keys[key];
  if(!target)continue;const [group,field]=target,id=group+'.'+field;let value=m[2].trim().replace(/^\*|\*$/g,'').trim();
  if(!value||value.length>120)continue;
  if(field==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))continue;
  if(field==='whatsapp'){
   if(!/^\+[\d()\s-]+$/.test(value))continue;
   const digits=value.replace(/\D/g,'');if(!/^\d{10,15}$/.test(digits))continue;value='+'+digits;
  }
  if(field==='date'){
   if(!/^\d{2}\/\d{2}\/\d{4}$/.test(value))continue;
   const [d,m,y]=value.split('/'),iso=y+'-'+m+'-'+d,date=new Date(iso+'T00:00:00Z');if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==iso)continue;
  }
  if(ambiguous.has(id))continue;
  if(seen.has(id)&&result[group][field]!==value){delete result[group][field];ambiguous.add(id);continue;}
  seen.add(id);result[group][field]=value;
 }
 return result;
}