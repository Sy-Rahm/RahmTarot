import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
export function randomUUID(){return crypto.randomUUID()}
export function randomBytes(n){
 const bytes=crypto.getRandomValues(new Uint8Array(n));
 return {toString(t){if(t!=='base64url')throw Error('encoding');return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')}};
}
export function createHash(name){
 if(name!=='sha256')throw Error('algorithm');
 return {update(s){const data=new TextEncoder().encode(s);return{digest(t){if(t!=='hex')throw Error('encoding');return bytesToHex(sha256(data))}}}};
}
