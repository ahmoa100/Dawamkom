const boot=`
function updateHome(state){
 const find=id=>document.getElementById(id);
 const title=find('employee-punch-label'), punch=find('employee-punch'), time=find('employee-timer');
 if(title && state.kind)title.textContent=state.kind==='out'?state.outLabel:state.inLabel;
 if(punch)punch.disabled=state.busy||!state.kind;
 if(time)time.textContent=state.time;
 if(state.arrival && find('manager-preview-in'))find('manager-preview-in').textContent=state.arrival;
 if(state.departure && find('manager-preview-out'))find('manager-preview-out').textContent=state.departure;
 const syncNote=find('employee-punch-sync');
 if(syncNote){syncNote.hidden=!state.syncNote;syncNote.textContent=state.syncNote||'';}
 if(state.closedAttendance){
  if(state.closedAttendance.button){
   if(title)title.textContent=state.closedAttendance.button;
   if(punch)punch.disabled=true;
  }
  if(find('employee-shift'))find('employee-shift').textContent=state.closedAttendance.label;
  if(find('manager-preview-punch-state'))find('manager-preview-punch-state').textContent=state.closedAttendance.label;
  if(find('manager-preview-work'))find('manager-preview-work').textContent=state.closedAttendance.total;
 }
 const toast=find('employee-toast');
 toast.hidden=!state.notice;
 if(state.notice){toast.textContent=state.notice.text;toast.dataset.tone=state.notice.tone;}
}
document.addEventListener('click',event=>{
 if(event.target.closest('#employee-punch')){
  event.preventDefault();
  window.ReactNativeWebView.postMessage('punch');
 }
});
`;
export function offlineHomeMarkup(home) {
 const ar=home.language!=='en';
 const css=home.css.replace(/data:font\/woff2(?:;\s*charset=[^;]+)?;base64,([\w+/=]+)(?:\?v=[\w-]+)?/g,'data:font/woff2;base64,$1');
 return '<!doctype html><html lang="'+(ar?'ar':'en')+'" dir="'+(ar?'rtl':'ltr')+
 '" class="'+home.classes+'" data-theme="'+home.theme+'" data-appearance="'+home.theme+
 '" data-design="'+home.design+'" data-dawamkom-app="true"><head><meta charset="utf-8">'+
 '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+
 '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; connect-src \'none\'; form-action \'none\'">'+
 '<style>'+css+'</style></head><body class="employee-portal'+(home.manager?' manager-preview':'')+(home.mobile?' mobile-attendance-card':'')+'">'+home.header+
 '<div id="employee-toast" role="status" hidden></div><main class="preview-access employee-content">'+
 '<section id="employee-dashboard">'+home.home+home.nav+'</section></main>'+
 '<script>'+boot+'</script></body></html>';
}

export function validOfflineHome(message) {
 return ['css','header','home','nav'].every(key=>typeof message?.[key]==='string')&&message.css.length<1600000&&
   message.header.length+message.home.length+message.nav.length<280000&&
   /^(?:employee-[\w-]+(?:\s+|$))*$/.test(message.classes??'')&&
   ['light','dark'].includes(message.theme)&&['local',''].includes(message.design);
}
