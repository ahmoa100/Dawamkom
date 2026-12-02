// All paths use the same 32-unit drawing space in the picker, preview and saved object.
export const shapeGroups = {
 connectors: ['موصلات','Connectors',{
  elbow:['سهم بزاوية','Elbow arrow','M4 26h8q3 0 3-3V9q0-3 3-3h10m-5-4 5 4-5 4'],
  curve:['سهم منحني','Curved arrow','M4 26C23 26 8 6 28 6m-5-4 5 4-5 4'],
  arrow:['سهم مستقيم','Straight arrow','M4 27 27 4m-8 0h8v8'],line:['خط','Line','M4 28 28 4']}],
 basic:['أساسية','Basic',{
  rectangle:['مستطيل','Rectangle','M4 5h24v22H4z'],circle:['دائرة','Circle','M16 3a13 13 0 1 0 .01 0z'],
  diamond:['معيّن','Diamond','M16 2 30 16 16 30 2 16z'],triangle:['مثلث','Triangle','M16 3 30 28H2z'],
  inverted:['مثلث مقلوب','Inverted triangle','M2 4h28L16 29z'],pill:['كبسولة','Pill','M12 7h8a9 9 0 0 1 0 18h-8a9 9 0 0 1 0-18z'],
  pentagon:['خماسي','Pentagon','M16 2 30 12l-5 17H7L2 12z'],octagon:['مثمن','Octagon','M10 3h12l7 7v12l-7 7H10l-7-7V10z'],
  plus:['علامة زائد','Plus','M12 3h8v9h9v8h-9v9h-8v-9H3v-8h9z'],
  left:['سهم لليسار','Left arrow','M2 16 13 5v6h16v10H13v6z'],right:['سهم لليمين','Right arrow','M30 16 19 5v6H3v10h16v6z'],
  chevron:['شارة سهم','Chevron','M2 7h18l10 9-10 9H2l9-9z'],star:['نجمة','Star','m16 2 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z'],
  speech:['فقاعة','Speech bubble','M3 5h26v18H14l-7 6v-6H3z']}],
 flow:['مخطط انسيابي','Flowchart',{
  data:['بيانات','Data','M9 5h21l-7 22H2z'],input:['إدخال','Input','M2 5h22l6 22H9z'],
  database:['قاعدة بيانات','Database','M4 7a12 4 0 0 1 24 0v18a12 4 0 0 1-24 0zM4 7a12 4 0 0 0 24 0'],
  storage:['تخزين','Stored data','M7 5h18c6 0 6 22 0 22H7c-6 0-6-22 0-22zM25 5c-6 0-6 22 0 22'],
  file:['ملف','File','M4 5h16l8 8v14H4zM20 5v8h8'],folder:['مجلد','Folder','M3 9V5h10l3 4h13v18H3zM3 10h26'],
  document:['مستند','Document','M3 5h26v20c-9-7-17 6-26 0z'],documents:['مستندات','Multiple documents','M7 5V2h23v20M3 7h23v19c-8-7-15 6-23 0z'],
  process:['عملية فرعية','Subprocess','M2 5h28v22H2zM7 5v22m18-22v22'],offpage:['متابعة خارج الصفحة','Off-page reference','M3 4h26v17l-13 9-13-9z'],
  manual:['عمل يدوي','Manual operation','M2 5h28l-6 22H8z'],manualInput:['إدخال يدوي','Manual input','M3 4l26 5v18H3z'],
  prepare:['تهيئة','Preparation','M7 5h18l6 11-6 11H7L1 16z'],internal:['تخزين داخلي','Internal storage','M3 5h26v22H3zM8 5v22M3 10h26'],
  sum:['جمع','Summing junction','M16 3a13 13 0 1 0 .01 0zM16 3v26M3 16h26'],junction:['تقاطع','Junction','M16 3a13 13 0 1 0 .01 0zM7 7l18 18m0-18L7 25']}],
 advanced:['متقدمة','Advanced',{
  pulse:['نبض','Pulse','M2 5h28v22H2zM5 17h5l3-8 5 15 3-8h6'],archive:['أرشيف','Archive','M2 4h28v6H2zM5 10v18h22V10M12 15h8'],
  key:['مفتاح','Key','M19 3a8 8 0 1 1-3 15L8 28H3v-5l8-10a8 8 0 0 1 8-10zM20 8h2'],
  chat:['محادثة','Chat','M4 29l2-7a12 12 0 1 1 5 5z'],cloud:['سحابة','Cloud','M8 25a6 6 0 1 1 0-12 9 9 0 0 1 17-2 7 7 0 0 1 0 14z'],
  chip:['معالج','Processor','M6 6h20v20H6zM11 11h10v10H11zM11 2v4m9-4v4M11 26v4m9-4v4M2 11h4m-4 9h4m20-9h4m-4 9h4'],
  disks:['أقراص','Disks','M4 7a12 4 0 0 1 24 0v18a12 4 0 0 1-24 0zM4 7a12 4 0 0 0 24 0M4 16a12 4 0 0 0 24 0'],
  monitor:['شاشة','Monitor','M2 4h28v19H2zM16 23v5m-7 0h14'],mail:['بريد','Envelope','M2 6h28v20H2zM2 7l14 11L30 7'],
  page:['صفحة','Text document','M6 2h13l7 7v21H6zM19 2v8h7M10 15h12m-12 5h12m-12 5h8'],code:['كود','Code','M2 5h28v22H2zM12 11l-5 5 5 5m8-10 5 5-5 5'],
  bolt:['برق','Lightning','M19 1 4 19h10l-1 12L29 12H18z'],pin:['موقع','Location','M16 30S4 20 4 13a12 12 0 1 1 24 0c0 7-12 17-12 17zM16 9a4 4 0 1 0 .01 0z'],
  phone:['هاتف','Phone','M9 2h14v28H9zM15 26h2'],package:['طرد','Package','M2 9 16 2l14 7v15l-14 7-14-7zM2 9l14 8 14-8m-14 8v14M9 5l14 8'],
  coin:['عملة','Coin','M16 2a14 14 0 1 0 .01 0zM21 11c-8-6-15 3-5 5s4 11-5 5m5-14v18'],
  shield:['درع','Shield','M3 8l13-6 13 6v8c0 7-8 12-13 15C9 27 3 23 3 16z'],send:['إرسال','Send','M2 13 30 2 20 30l-6-12zM14 18 30 2'],
  server:['خادم','Server','M3 4h26v10H3zM3 18h26v10H3zM7 9h2m-2 14h2'],cube:['مكعب','Cube','M2 9 16 2l14 7v15l-14 7-14-7zM2 9l14 8 14-8m-14 8v14'],
  gear:['إعدادات','Settings','m12 3 1-2h6l1 4 4 2 4-1 3 5-3 3v4l3 3-3 5-4-1-4 2-1 4h-6l-1-4-4-2-4 1-3-5 3-3v-4l-3-3 3-5 4 1zM16 11a5 5 0 1 0 .01 0z'],
  drive:['محرك أقراص','Drive','M3 19 8 6h16l5 13v8H3zM3 19h26M7 23h2m4 0h2'],terminal:['طرفية','Terminal','M2 4h28v24H2zM7 10l5 5-5 5m9 0h7'],
  user:['شخص','Person','M16 2a6 6 0 1 0 .01 0zM3 29v-3c0-9 26-9 26 0v3z'],wallet:['محفظة','Wallet','M2 6h28v21H2zM2 11h28m-28 7h9l3 3h4l3-3h9'],
  globe:['عالم','Globe','M16 2a14 14 0 1 0 .01 0zM2 16h28M16 2c-9 6-9 22 0 28 9-6 9-22 0-28z']}]
};
export const shapes=Object.fromEntries(Object.values(shapeGroups).flatMap(([, , entries])=>Object.entries(entries)));
export const connectorKinds=Object.keys(shapeGroups.connectors[2]);
export function shapeIcon(key){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 32 32');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','shape-glyph');
 path.setAttribute('d',shapes[key][2]);path.setAttribute('vector-effect','non-scaling-stroke');svg.append(path);return svg;
}
