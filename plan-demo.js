(function(){
 const names=['Personal Free','Personal Plus','Personal Pro','Business Pro'];
 const descriptions={
 'Personal Free':'الخطة المجانية — جهات الاتصال والمجموعات والبحث الأساسي والمفضلة.',
 'Personal Plus':'تم اختيار Plus للمعاينة — البحث المتقدم والحقول المخصصة والتذكيرات والتنظيم الموسع.',
 'Personal Pro':'تم اختيار Pro للمعاينة — مزايا Plus مع OCR والاستيراد والتصدير والنسخ الاحتياطي والتحليلات.',
 'Business Pro':'تم اختيار Business Pro للمعاينة — مزايا الدليل مع CRM للعملاء والموردين والتعاملات والتقارير.'
 };
 function applyPlan(plan){
  if(!names.includes(plan))return;
  document.querySelectorAll('#planCards .plan[data-plan]').forEach(card=>{
   const active=card.getAttribute('data-plan')===plan;
   card.classList.toggle('selected',active);
   card.setAttribute('aria-pressed',String(active));
   const button=card.querySelector('button');
   if(button)button.textContent=active?'✓ الباقة المختارة':(card.getAttribute('data-plan')==='Personal Free'?'تجربة المجاني':'اختيار '+card.getAttribute('data-plan').replace('Personal ',''));
  });
  const set=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value};
  set('selectedPlanName',plan);
  set('selectedPlanDesc',descriptions[plan]);
  set('selectedPlanState','محددة للمعاينة فقط');
  const selector=document.getElementById('demoPlan');if(selector)selector.value=plan;
  const badge=document.getElementById('currentPlanBadge');if(badge)badge.textContent=plan;
  try{if(typeof window.renderPlanState==='function')window.renderPlanState()}catch(e){}
  const comparison=document.getElementById('comparison');
  if(comparison){
   const levels={'Personal Free':0,'Personal Plus':1,'Personal Pro':2,'Business Pro':3};
   const features=[['البحث المتقدم والفلاتر الموسعة',1,'Plus'],['الحقول المخصصة والتذكيرات',1,'Plus'],['OCR واستخراج البيانات',2,'Pro'],['الاستيراد والتصدير المتقدم',2,'Pro'],['النسخ الاحتياطي والاستعادة',2,'Pro'],['مساعد AQX والتحليلات',2,'Pro'],['إدارة العملاء والموردين CRM',3,'Business Pro'],['سجل التعاملات وتقارير الأعمال',3,'Business Pro']];
   comparison.innerHTML=features.map(([label,level,tier])=>'<div class="feature"><span>'+label+'</span><span class="'+(levels[plan]>=level?'yes':'no')+'">'+(levels[plan]>=level?'✓ متاح في باقتك':'🔒 يتطلب '+tier)+'</span></div>').join('');
  }
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('active',b.dataset.page==='plans'));
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id==='page-plans'));
  const crumb=document.getElementById('crumb');if(crumb)crumb.textContent='الباقات والاشتراك';
  const toast=document.getElementById('toast');if(toast){toast.textContent='تم اختيار '+plan+' للمعاينة فقط — لا يوجد دفع أو اشتراك فعلي';toast.classList.add('show');}
  window.__AQX_DEMO_PLAN__=plan;
 }
 window.choosePlan=applyPlan;
 document.addEventListener('click',function(e){
  const card=e.target.closest('#planCards .plan[data-plan]');
  if(!card)return;
  e.preventDefault();e.stopImmediatePropagation();
  applyPlan(card.getAttribute('data-plan'));
 },true);
 document.addEventListener('change',function(e){if(e.target&&e.target.id==='demoPlan')applyPlan(e.target.value)},true);
 document.addEventListener('keydown',function(e){
  const card=e.target.closest&&e.target.closest('#planCards .plan[data-plan]');
  if(card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();applyPlan(card.getAttribute('data-plan'))}
 },true);
 const params=new URLSearchParams(location.search);
 if(params.get('view')==='plans'){
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id==='page-plans'));
  const crumb=document.getElementById('crumb');if(crumb)crumb.textContent='الباقات والاشتراك';
 }
 applyPlan(window.__AQX_DEMO_PLAN__||'Personal Free');
})();