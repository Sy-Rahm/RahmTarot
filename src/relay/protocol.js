// Authenticated HPKE contexts for one ordered channel per guest. Contexts, PIN and room data never go into the relay database.
import {CipherSuite,DhkemP256HkdfSha256,HkdfSha256,Aes256Gcm} from "@hpke/core";
const suite=new CipherSuite({kem:new DhkemP256HkdfSha256(),kdf:new HkdfSha256(),aead:new Aes256Gcm()});
const encode=new TextEncoder(),decode=new TextDecoder("utf-8",{fatal:true});
const bad=()=>Error("초대를 확인할 수 없어요.");
export function pack(b){
 const bytes=new Uint8Array(b);
 let s="";
 for(let i=0;i<bytes.length;i+=12000)s+=String.fromCharCode(...bytes.subarray(i,i+12000));
 return btoa(s).replaceAll("/","_").replaceAll("+","-").replace(/=+$/,"");
}
export const secret=()=>pack(crypto.getRandomValues(new Uint8Array(32)));
export const valid=s=>typeof s==="string"&&/^[\w-]{43}$/.test(s);
function raw(s,limit=4500000){
 if(typeof s!=="string"||s.length>limit||!/^[a-zA-Z0-9_-]+$/.test(s))throw bad();
 const data=atob(s.replaceAll("-","+").replaceAll("_","/")),bytes=new Uint8Array(data.length);
 for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i);
 if(pack(bytes)!==s)throw bad();
 return bytes;
}
export async function identity(){
 const kp=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},false,["deriveBits"]);
 return {kp,pub:pack(await suite.kem.serializePublicKey(kp.publicKey))};
}
export async function channel(own,other,challenge,role){
 if(!['reader','guest'].includes(role)||!valid(challenge))throw bad();
 const key=await suite.kem.deserializePublicKey(raw(other,87));
 const info=name=>encode.encode("rahmtarot/v1/"+name+"/"+challenge);
 const sender=await suite.createSenderContext({senderKey:own.kp,recipientPublicKey:key,info:info(role)});
 let recipient=null,first=true;
 return {async seal(obj){
   const bytes=encode.encode(JSON.stringify(obj));
   if(bytes.length>(role==='reader'?3145900:24576))throw bad();
   const body=pack(await sender.seal(bytes));
   if(!first)return body;
   first=false;return pack(sender.enc)+"."+body;
  },
  async open(frame){
   if(!recipient){
    const [k,body,...rest]=frame.split(".");
    if(rest.length||!body)throw bad();
    recipient=await suite.createRecipientContext({recipientKey:own.kp,senderPublicKey:key,enc:raw(k,87),info:info(role==="reader"?"guest":"reader")});
    frame=body;
   }
   const bytes=new Uint8Array(await recipient.open(raw(frame,role==="reader"?34000:4400000)));
   try{return JSON.parse(decode.decode(bytes))}finally{bytes.fill(0)}
  }
 };
}
