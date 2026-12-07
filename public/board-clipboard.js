import {captureTemplate,boardStickers,validBoardColor} from './board-library.js';
import {shapes,connectorKinds} from './board-shapes.js';
import {boardSketchTypes,validBoardPresentation} from './board-sketch.js';
const header='Dawamkom Board/1\n';
const number=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max;
export function copyBoardItems(board,ids){
 const items=captureTemplate(board.items,ids);
 const original=board.items.filter(i=>items.some(copy=>copy.id===i.id));
 return header+JSON.stringify({board:board.id,x:Math.min(...original.map(i=>i.x)),y:Math.min(...original.map(i=>i.y)),items});
}
export function readBoardItems(value){
 if(typeof value!=='string'||value.length>500000||!value.startsWith(header))return;
 try{
  const data=JSON.parse(value.slice(header.length)),items=data.items;
  if(!Array.isArray(items)||!items.length||items.length>200||!number(data.x,10000)||!number(data.y,10000))return;
  const byId=new Map(items.map(i=>[i.id,i]));
  if(byId.size!==items.length)return;
  for(const item of items){
   if(!Number.isSafeInteger(item.id)||item.id<=0||!number(item.x,10000)||!number(item.y,10000)||
    !['section','note','comment','stamp','sticker','table','shape',...boardSketchTypes].includes(item.type)||
    (item.type==='shape'&&!Object.hasOwn(shapes,item.shape))||
    (item.type==='sticker'&&!Object.hasOwn(boardStickers,item.sticker))||
    (item.type==='stamp'&&!['good','heart','bad','star','question'].includes(item.stamp))||
    (item.text!==undefined&&(typeof item.text!=='string'||item.text.length>4000))||
    (item.width!==undefined&&!number(item.width,3000))||(item.height!==undefined&&!number(item.height,['stamp','sticker','shape'].includes(item.type)?3000:200000))||
    [item.ink,item.paper].some(c=>c!==undefined&&!validBoardColor(c))||
    !validBoardPresentation(item)||
    (item.cells!==undefined&&(item.type!=='table'||!Array.isArray(item.cells)||item.cells.length>20||!item.cells.every(r=>Array.isArray(r)&&r.length<=10&&r.every(c=>typeof c==='string'&&c.length<=500))))||
    (item.links!==undefined&&(!Array.isArray(item.links)||item.links.length>100||!item.links.every(l=>byId.has(l.target)&&l.target!==item.id&&['n','s','e','w'].includes(l.from)&&['n','s','e','w'].includes(l.to)&&(!l.kind||connectorKinds.includes(l.kind))))))return;
   if(item.groupId!==undefined&&(typeof item.groupId!=='string'||!/^[a-f0-9-]{36}$/i.test(item.groupId)))return;
   if(['locked','flipX','flipY'].some(k=>item[k]!==undefined&&typeof item[k]!=='boolean'))return;
   if(item.layer!==undefined&&(!Number.isInteger(item.layer)||!number(item.layer,199)))return;
   const seen=new Set([item.id]);
   for(let parent=item.sectionId;parent!==undefined;parent=byId.get(parent).sectionId){
    if(seen.has(parent)||byId.get(parent)?.type!=='section')return;
    seen.add(parent);
   }
  }
  return data;
 }catch{return;}
}
