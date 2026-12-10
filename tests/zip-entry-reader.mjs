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
