import assert from 'node:assert/strict';

// Read stored entries by central directory, not a regex over the whole archive.
export function zipTextEntry(bytes, suffix) {
  const buffer=Buffer.from(bytes);
  const end=buffer.length-22;
  assert.equal(buffer.readUInt32LE(end),0x06054b50,'ZIP end record');
  const count=buffer.readUInt16LE(end+10);
  let offset=buffer.readUInt32LE(end+16);
  const matches=[];
  for(let i=0;i<count;i++){
    assert.equal(buffer.readUInt32LE(offset),0x02014b50,'ZIP central directory');
    const size=buffer.readUInt32LE(offset+24),nameSize=buffer.readUInt16LE(offset+28);
    const extraSize=buffer.readUInt16LE(offset+30),commentSize=buffer.readUInt16LE(offset+32);
    const name=buffer.toString('utf8',offset+46,offset+46+nameSize);
    if(name.endsWith('/'+suffix)||name===suffix){
      assert.equal(buffer.readUInt16LE(offset+10),0,'stored entry');
      const local=buffer.readUInt32LE(offset+42);
      assert.equal(buffer.readUInt32LE(local),0x04034b50,'local header');
      const start=local+30+buffer.readUInt16LE(local+26)+buffer.readUInt16LE(local+28);
      matches.push(buffer.toString('utf8',start,start+size));
    }
    offset+=46+nameSize+extraSize+commentSize;
  }
  assert.equal(matches.length,1,'one matching ZIP entry: '+suffix);
  return matches[0];
}


// Verify exact root-relative paths in both ZIP headers, without a wrapper folder.
export function assertZipRoot(bytes, requiredPaths) {
  const buffer=Buffer.from(bytes), end=buffer.length-22;
  assert.equal(buffer.readUInt32LE(end),0x06054b50);
  const count=buffer.readUInt16LE(end+10), paths=[];
  assert.ok(count>0);
  let offset=buffer.readUInt32LE(end+16);
  for(let i=0;i<count;i++){
    assert.equal(buffer.readUInt32LE(offset),0x02014b50);
    const nameSize=buffer.readUInt16LE(offset+28);
    const name=buffer.toString('utf8',offset+46,offset+46+nameSize);
    paths.push(name);
    const local=buffer.readUInt32LE(offset+42);
    assert.equal(buffer.readUInt32LE(local),0x04034b50);
    assert.equal(buffer.toString('utf8',local+30,local+30+buffer.readUInt16LE(local+26)),name);
    offset+=46+nameSize+buffer.readUInt16LE(offset+30)+buffer.readUInt16LE(offset+32);
  }
  for(const path of requiredPaths) assert.ok(paths.includes(path),'missing exact root-relative path: '+path);
  const roots=new Set(requiredPaths.map(path=>path.split('/')[0]));
  // Every entry must start at a known useful root, not a project wrapper.
  for(const path of paths) assert.ok(roots.has(path.split('/')[0]) || /^(?:DOCUMENTOS|FOTOS|REFERENCIAS|ROUPA|DECORACAO|GALERIA|LISTA_DE_PRESENTES|IDENTIDADE_VISUAL|RETROSPECTIVA|ARQUIVOS_INDISPONIVEIS\.txt)$/i.test(path.split('/')[0]),'unexpected root: '+path);
}
