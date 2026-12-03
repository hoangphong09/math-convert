import fs from 'fs'; import CFB from 'cfb';
const D=process.argv[2]; const i=process.argv[3];
const c=CFB.read(fs.readFileSync(D+`oleObject${i}.bin`),{type:'buffer'});const b=Buffer.from(CFB.find(c,'Equation Native').content);
console.log(b.length, b.subarray(28).toString('hex').match(/.{1,64}/g).join('\n'));
