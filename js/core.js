// Fungsi bersama untuk halaman karyawan & owner
const db=supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true}});
const $=s=>document.querySelector(s),rp=n=>'Rp '+Math.round(n||0).toLocaleString('id-ID');
const htmlText=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isGenericStaffName=name=>['user','owner'].includes(String(name??'').trim().toLowerCase());
const shiftNames=['Pagi','Malam'];
let me,units=[],prods=[],sess=[],exps=[],tab,TABS=[],per='hari',guardName='',shiftName='',shiftStorageKey='',activeShift=null,featureTransition=false;
let detailPageSessionId=null;
const pendingSessionItems=new Map(),pendingProductStocks=new Map(),menuWriteQueues=new Map();
const pendingMenuEvents=new Map(),pendingMenuEventTimers=new Map();

const unitOf=id=>units.find(u=>u.id==id)||{rate:0,name:'?'};
const elapsedSeconds=s=>Math.max(0,Math.floor((new Date(s.ended_at||Date.now())-new Date(s.started_at))/1000));
const playedDuration=s=>{const minutes=Math.floor(elapsedSeconds(s)/60);return `${Math.floor(minutes/60)} jam ${minutes%60} menit`};
const clock=n=>{const h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=n%60;return [h,m,s].map(v=>String(v).padStart(2,'0')).join(':')};
const remainingSeconds=s=>{const end=s.planned_end_at?new Date(s.planned_end_at).getTime():new Date(s.started_at).getTime()+s.planned_min*60000;return Math.max(0,Math.ceil((end-Date.now())/1000))};
const timer=s=>clock(s.planned_min?remainingSeconds(s):elapsedSeconds(s));
const cashierUnitSessions=active=>active.map(unit=>({unit,session:sess.find(s=>s.unit_id==unit.id&&s.status=='open')})).sort((a,b)=>{
 const rank=x=>x.session?(x.session.planned_min?0:1):2,rankDiff=rank(a)-rank(b);
 if(rankDiff)return rankDiff;
 if(a.session?.planned_min)return remainingSeconds(a.session)-remainingSeconds(b.session);
 return a.unit.name.localeCompare(b.unit.name,'id');
});
const timeUrgency=s=>{if(!s.planned_min)return'';const left=remainingSeconds(s);return left<=0?'time-expired':left<=60?'time-critical':left<=300?'time-warning':''};
const timeStatus=s=>{if(!s.planned_min)return'LOSS · BERJALAN';const left=remainingSeconds(s);return left<=0?'WAKTU HABIS':left<=300?'HAMPIR HABIS':'SEDANG BERJALAN'};
const plannedDurations=[60,120,180,240,300];
const durationName=m=>m<60?`${m} menit`:m%60?`${Math.floor(m/60)} jam ${m%60} menit`:`${m/60} jam`;
const timerLabel=s=>s.planned_min?'Sisa waktu':'Waktu berjalan';
const sessionDurationText=s=>`Durasi diambil: ${s.planned_min?durationName(s.planned_min):'LOSS'} · Sudah main: ${playedDuration(s)}`;
const sessionTimeDisplayHtml=s=>`<div class="session-time-display ${timeUrgency(s)}" data-session-time><div class="session-time-countdown"><small>${timerLabel(s)}</small><strong data-session-timer>${timer(s)}</strong></div><div class="session-time-elapsed"><small>Sudah main</small><strong data-play-duration>${playedDuration(s)}</strong></div><small class="session-duration-note">Durasi diambil: ${s.planned_min?durationName(s.planned_min):'LOSS'}</small></div>`;
const plannedHours=s=>s.planned_end_at?Math.max(0,new Date(s.planned_end_at)-new Date(s.started_at))/3600000:s.planned_min/60;
const fee=s=>s.planned_min?Math.round(unitOf(s.unit_id).rate*plannedHours(s)):Math.ceil(unitOf(s.unit_id).rate*elapsedSeconds(s)/3600);
const menu=s=>(s.items||[]).reduce((a,i)=>a+i.price*i.qty,0);
const menuLinePayments=s=>{const items=s.items||[],explicit=items.reduce((a,i)=>a+Math.min(i.price*i.qty,Math.max(0,Number(i.paid_amount||0))),0);let credit=Math.max(0,Number(s.menu_paid||0)-explicit);const lines=items.map(i=>{const total=i.price*i.qty,paid=Math.min(total,Math.max(0,Number(i.paid_amount||0))),used=Math.min(total-paid,credit);credit-=used;return{id:i.id,paid:paid+used,due:total-paid-used}});return{lines,credit}};
const tot=s=>(s.status=='done'?s.rental_fee:fee(s))+menu(s);
const paymentState=s=>{const rental=fee(s),menuTotal=menu(s),rentalPaid=Number(s.rental_paid||0),menuPaid=Number(s.menu_paid||0),rentalCredit=Math.max(0,rentalPaid-rental),lines=menuLinePayments(s),menuDue=lines.lines.reduce((a,i)=>a+i.due,0);return{rental,menuTotal,rentalPaid,menuPaid,rentalDue:Math.max(0,rental-rentalPaid),menuDue,credit:rentalCredit+lines.credit,due:Math.max(0,rental-rentalPaid)+menuDue}};
const sessionEventKey=s=>JSON.stringify([s.id,s.unit_id,s.status,s.started_at,s.ended_at,s.planned_min,s.planned_end_at,s.rental_fee,s.rental_paid,s.menu_paid,s.paid,s.method,s.staff_name,s.shift_name,(s.items||[]).map(i=>[i.id,i.name,Number(i.price)||0,Number(i.qty)||0,Number(i.paid_amount)||0])]);
function trackMenuEvent(s){
 const key=sessionEventKey(s),events=pendingMenuEvents.get(s.id)||new Map();
 events.set(key,(events.get(key)||0)+1);pendingMenuEvents.set(s.id,events);
 clearTimeout(pendingMenuEventTimers.get(s.id));
 pendingMenuEventTimers.set(s.id,setTimeout(()=>{pendingMenuEvents.delete(s.id);pendingMenuEventTimers.delete(s.id)},5000));
 return key
}
function untrackMenuEvent(id,key){
 const events=pendingMenuEvents.get(id),count=events?.get(key)||0;
 if(count<=1)events?.delete(key);else events.set(key,count-1);
 if(events&&!events.size){pendingMenuEvents.delete(id);clearTimeout(pendingMenuEventTimers.get(id));pendingMenuEventTimers.delete(id)}
}
function handleSessionChange(payload){
 const row=payload.new||payload.old;
 if(payload.eventType=='UPDATE'&&row){
  const events=pendingMenuEvents.get(row.id),key=sessionEventKey(row),count=events?.get(key)||0;
  if(count){untrackMenuEvent(row.id,key);return}
 }
 refresh()
}
const inP=(d,p)=>{d=new Date(d);const n=new Date();return p=='hari'?d.toDateString()==n.toDateString():p=='minggu'?n-d<6048e5:d.getMonth()==n.getMonth()&&d.getFullYear()==n.getFullYear()};
const dateKey=d=>{if(typeof d=='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d))return d;d=new Date(d);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const transactionDetails=s=>{
 const orders=(s.items||[]).map(i=>`<li>${htmlText(i.name)} ×${Number(i.qty)||0} · ${rp((Number(i.price)||0)*(Number(i.qty)||0))}</li>`).join('');
 return `<div class="transaction-details"><small>Mulai main: ${htmlText(new Date(s.started_at).toLocaleString('id-ID'))}</small><small>Selesai: ${s.ended_at?htmlText(new Date(s.ended_at).toLocaleString('id-ID')):'Belum tercatat'}</small><div class="transaction-orders"><small>Pesanan</small>${orders?`<ul>${orders}</ul>`:'<small>Tidak ada pesanan</small>'}</div></div>`;
};
const list=a=>a.map(s=>`<div class="card transaction-history-row"><div><b>${htmlText(unitOf(s.unit_id).name)}</b><small class="m">${htmlText(s.staff_name||'Penjaga tidak dicatat')} · ${htmlText(s.method||'')}</small>${transactionDetails(s)}</div><b>${rp(tot(s))}</b></div>`).join('')||'<p class="m">Belum ada data</p>';
const expenseRow=e=>{const author=e.author,role=author?.role=='owner'?'Owner':author?.role=='employee'?'Karyawan':'User',editable=me.role=='owner'&&!e.payroll_payout_id;return `<div class="card catalog-item"><span><b>${htmlText(e.category)}</b><small class="m">${htmlText(e.date)} · ${htmlText(e.note||'Tanpa keterangan')}</small><small class="m">Dicatat oleh ${htmlText(author?.name||'Pencatat tidak tercatat')} · ${author?.name?role:'-'}</small><strong>${rp(e.amount)}</strong></span>${editable?`<div class="catalog-actions"><button onclick="editExpense(${e.id})">Edit</button><button onclick="deleteExpense(${e.id})">Hapus</button></div>`:''}</div>`};
const expenseForm=()=>`<div class="card"><input id="ek" placeholder="${me.role=='employee'?'Barang yang dibeli':'Nama pengeluaran (listrik, belanja…)'}"><input id="ec" placeholder="Keterangan"><input id="ea" type="number" placeholder="Jumlah"><button class="pri" onclick="addE()">Simpan biaya</button></div>`;
const expenseGroupsView=(rows,emptyMessage='Belum ada pengeluaran')=>{
 const groups=new Map();
 rows.forEach(e=>{const date=e.date||'Tanggal tidak tercatat';if(!groups.has(date))groups.set(date,[]);groups.get(date).push(e)});
 return [...groups].sort(([a],[b])=>b.localeCompare(a)).map(([date,items])=>{
  const label=/^\d{4}-\d{2}-\d{2}$/.test(date)?new Date(`${date}T00:00:00`).toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):date;
  const total=items.reduce((sum,e)=>sum+Number(e.amount||0),0);
  return `<section class="card expense-day"><div class="row"><span><b>${htmlText(label)}</b><small class="m">${items.length} catatan</small></span><b>${rp(total)}</b></div>${items.map(expenseRow).join('')}</section>`;
 }).join('')||`<p class="m">${htmlText(emptyMessage)}</p>`;
};
const biayaView=()=>{
 const today=dateKey(new Date()),todayExpenses=exps.filter(e=>dateKey(e.date)==today);
 return `${expenseForm()}<h4>Pengeluaran hari ini</h4>${expenseGroupsView(todayExpenses,'Belum ada pengeluaran hari ini')}`;
};

async function load(){
 const r=await Promise.all([
  db.from('units').select().order('name'),
  db.from('products').select().order('name'),
  db.from('sessions').select().order('started_at',{ascending:false}).limit(1000),
  db.from('expenses').select('*, author:profiles(name,role)').order('date',{ascending:false})]);
 [units,prods,sess,exps]=r.map(x=>x.data||[]);
 prods.forEach(p=>{if(pendingProductStocks.has(p.id))p.stock=pendingProductStocks.get(p.id)});
 sess.forEach(s=>{if(pendingSessionItems.has(s.id))s.items=pendingSessionItems.get(s.id)});
}
const modal=(h,animate=true,fullPage=false,onOutside=()=>shut())=>{
 const md=$('#md');md.classList.remove('menu-open');
 md.innerHTML=`<div class="ov${animate?'':' instant'}${fullPage?' transaction-page-overlay':''}"><div class="sheet${fullPage?' transaction-page-sheet':''}">${h}</div></div><button class="menu-drawer-backdrop" aria-label="Tutup menu" onclick="closeMenuDrawer()"></button>`;
 const overlay=md.querySelector('.ov');
 overlay.addEventListener('click',event=>{if(event.target===overlay)onOutside()})
};
const shut=(preserveDetailPage=false)=>{$('#md').classList.remove('menu-open');$('#md').innerHTML='';if(!preserveDetailPage)detailPageSessionId=null};
const openMenuDrawer=()=>$('#md').classList.add('menu-open');
const closeMenuDrawer=()=>$('#md').classList.remove('menu-open');
function configureMenuPanel(selector,wasOpen=false,scrollTop=0){
 const md=$('#md'),sheet=md.querySelector('.sheet'),panel=md.querySelector(selector);
 if(!sheet||!panel)return;
 if(window.matchMedia('(max-width:1024px)').matches){
  panel.classList.add('mobile-menu-drawer');md.append(panel);panel.scrollTop=scrollTop;
  if(wasOpen)openMenuDrawer()
 }else{
  panel.classList.remove('mobile-menu-drawer');sheet.append(panel);panel.scrollTop=scrollTop
 }
}
window.addEventListener('resize',()=>{
 const md=$('#md'),panel=md.querySelector('.menu-panel');
 if(panel)configureMenuPanel('.menu-panel',md.classList.contains('menu-open'),panel.scrollTop)
});
const go=t=>{featureTransition=t!=tab;tab=t;render();featureTransition=false;if(me.role=='employee'&&t=='kasir'&&!activeShift)editShift();if(me.role=='owner'&&t=='gaji')void loadOwnerPayroll()};
const refresh=async()=>{await load();render()};
const logout=()=>location.replace('index.html?logout');

async function addE(){
 const category=$('#ek').value.trim(),note=$('#ec').value.trim(),amount=Number($('#ea').value);
 if(!category||!Number.isInteger(amount)||amount<=0){alert('Nama pengeluaran dan jumlah yang valid wajib diisi.');return}
 const{error}=await db.from('expenses').insert({category,note,amount,created_by:me.id});
 if(error){alert(error.code=='42501'?'Database menolak biaya ini. Jalankan migrasi biaya pada README di Supabase SQL Editor, lalu coba lagi.':error.message);return}refresh()
}

function render(){
 const shiftControl=me.role=='employee'&&tab=='kasir'?(activeShift?` · Shift ${htmlText(shiftName)} · ${htmlText(guardName)} · <a onclick="finishShift()">Selesaikan shift</a>`:` · <a onclick="editShift()">Atur shift</a>`):'';
 $('#app').innerHTML=`<header><b class="brand"><img class="brand-mark" src="assets/three-game-mark.png" alt=""><span>THREE GAME</span></b><span class="m">${htmlText(me.name)} · ${htmlText(me.role)}${shiftControl} · <a onclick="logout()">Keluar</a></span></header><div class="workspace"><main${featureTransition?' class="feature-transition"':''}>${V[tab]()}</main><nav class="app-nav" aria-label="Navigasi utama">${TABS.map(t=>`<a class="${t[0]==tab?'on':''}" onclick="go('${t[0]}')">${t[1]}<small>${t[2]}</small></a>`).join('')}</nav></div>`;
}

// ---- Kasir (dipakai karyawan & owner) ----
function editShift(){if(activeShift)return;const suggestedName=[guardName,me.name].find(name=>name&&!isGenericStaffName(name))||'';modal(`<h3>Atur shift penjaga</h3><input id="guardName" placeholder="Nama penjaga" value="${htmlText(suggestedName)}"><select id="shiftName"><option value="">Pilih shift</option>${shiftNames.map(name=>`<option value="${name}" ${shiftName==name?'selected':''}>${name}</option>`).join('')}</select><button class="pri" onclick="saveShift()">Mulai shift</button>`)}
async function persistShift(name,shift){
 if(isGenericStaffName(name)){alert('Masukkan nama penjaga sebenarnya, bukan nama akun user/owner.');return false}
 if(!shiftNames.includes(shift)){alert('Pilih shift Pagi atau Malam.');return false}
 const{data,error}=await db.from('staff_shifts').insert({guard_name:name,shift_name:shift}).select().single();
 if(error){
  if(error.code=='23505'){
   const{data:existing,error:readError}=await db.from('staff_shifts').select().eq('staff_id',me.id).is('ended_at',null).maybeSingle();
   if(readError){alert(`Gagal membaca shift aktif: ${readError.message}`);return false}
   if(existing){activeShift=existing;guardName=existing.guard_name;shiftName=existing.shift_name;return true}
  }
  alert(error.code=='23505'?'Shift aktif sudah ada untuk akun ini. Muat ulang halaman untuk melanjutkan shift tersebut.':`Gagal menyimpan shift: ${error.message}`);return false
 }
 activeShift=data;guardName=data.guard_name;shiftName=data.shift_name;
 localStorage.removeItem(`${shiftStorageKey}-guard`);localStorage.removeItem(`${shiftStorageKey}-name`);
 return true
}
async function saveShift(){
 const name=$('#guardName').value.trim(),shift=$('#shiftName').value.trim();
 if(!name||!shift){alert('Nama penjaga dan nama shift wajib diisi.');return}
 if(!await persistShift(name,shift))return;
 shut();render()
}
async function saveLegacyShift(){
 if(!await persistShift(guardName,shiftName))return;
 render()
}
async function finishShift(){
 if(!activeShift)return;
 if(!confirm(`Akhiri shift ${shiftName} · ${guardName}?`))return;
 const{data,error}=await db.from('staff_shifts').update({ended_at:new Date().toISOString()}).eq('id',activeShift.id).is('ended_at',null).select().maybeSingle();
 if(error){alert(`Gagal mengakhiri shift: ${error.message}`);return}
 if(!data){alert('Shift ini sudah berakhir. Muat ulang halaman untuk memperbarui status.');return}
 activeShift=null;guardName='';shiftName='';render()
}
function start(id){if(!guardName||!shiftName){editShift();return}const u=unitOf(id);modal(`<h3>${u.name}</h3><p class="m">${rp(u.rate)}/jam · pilih durasi</p><div class="grid">${[...plannedDurations,0].map(m=>`<button onclick="begin(${id},${m})">${m?durationName(m):'LOSS'}</button>`).join('')}</div>`)}
async function begin(id,m){if(!guardName||!shiftName){alert('Atur nama penjaga dan shift sebelum mulai.');editShift();return}const{error}=await db.from('sessions').insert({unit_id:id,staff_name:guardName,shift_name:shiftName,planned_min:m||null});if(error){alert(error.message);return}shut();refresh()}

function menuProductActionsHtml(s,p,id){
 const qty=Number(s.items?.find(i=>i.id==p.id)?.qty)||0;
 return `${qty?`<button aria-label="Kurangi ${htmlText(p.name)}" onclick="changeItem(${id},${p.id},-1)">−</button><b class="menu-quantity">Diambil ${qty}</b>`:''}<button class="menu-add-mark" aria-label="Tambah ${htmlText(p.name)}" onclick="add(${id},${p.id})" ${p.stock===0?'disabled':''}>+</button>`
}
function menuProductHtml(s,p,id){
 return `<div class="menu-product" data-menu-product-id="${p.id}"><span class="menu-product-info"><b>${htmlText(p.name)}</b><small>${rp(p.price)} · ${p.stock==null?'Stok bebas':`Stok ${p.stock}`}</small></span><span class="menu-product-actions">${menuProductActionsHtml(s,p,id)}</span></div>`
}
function menuCatalogHtml(s,id){
 const baseCats=['Minuman','Makanan','Snack'],cats=[...baseCats,...new Set(prods.map(p=>p.category).filter(c=>!baseCats.includes(c)).sort())];
 const menuItems=prods.filter(p=>p.active&&(p.stock!==0||(s.items||[]).some(i=>i.id==p.id)));
 return cats.map(c=>{const items=menuItems.filter(p=>p.category==c);return items.length?`<section class="menu-category"><h5>${htmlText(c)}</h5><div class="menu-catalog-grid">${items.map(p=>menuProductHtml(s,p,id)).join('')}</div></section>`:''}).join('')||'<p class="m">Belum ada menu</p>'
}
function sessionOrderHtml(s,id,selected=new Set()){
 const lines=menuLinePayments(s).lines;
 return (s.items||[]).map((i,index)=>{const line=lines[index],due=line?.due||0;return `<div class="order-item"><label class="menu-pay-choice"><input type="checkbox" class="menu-pay-select" value="${i.id}" onchange="updateSelectedMenu(${id})" ${selected.has(Number(i.id))?'checked':''} ${due?'':'disabled'}><span><b>${htmlText(i.name)} ×${i.qty}</b><small class="m">${rp(i.price*i.qty)} · ${due?`Sisa ${rp(due)}`:'Sudah dibayar'}</small></span></label><div class="item-actions"><button onclick="changeItem(${id},${i.id},-1)">−</button><button onclick="changeItem(${id},${i.id},1)">+</button><button onclick="removeItem(${id},${i.id})">Hapus</button></div></div>`}).join('')||'<p class="m">Belum ada menu dipesan</p>'
}
function detail(id,method='Tunai',animate=true,scrollToPayment=false){const md=$('#md'),sheetScrollTop=$('#md .sheet')?.scrollTop||0,pageScrollTop=window.scrollY,focusedPaymentIndex=[...md.querySelectorAll('.payment-buttons button')].indexOf(document.activeElement),s=sess.find(x=>x.id==id),pay=paymentState(s),unitName=htmlText(unitOf(s.unit_id).name);
 const orderHtml=sessionOrderHtml(s,id);
 modal(`<div class="transaction-page-heading"><div><span class="eyebrow">DETAIL TRANSAKSI</span><h2>${unitName}</h2></div></div><div class="payment-panel">
  <div class="payment-session-heading"><div><h3>${unitName}</h3><div class="payment-live-time session-time-display" data-live-session="${id}" data-session-time><div class="session-time-countdown"><small>${timerLabel(s)}</small><strong id="detailTimer" data-session-timer>${timer(s)}</strong></div><div class="session-time-elapsed"><small>Sudah main</small><strong data-play-duration>${playedDuration(s)}</strong></div><small class="session-duration-note">Durasi diambil: ${s.planned_min?durationName(s.planned_min):'LOSS'}</small></div></div><div class="payment-session-actions"><button class="time-edit" onclick="editTime(${id})">Ubah waktu</button><button class="time-edit" onclick="moveSession(${id},$('#mt').value)">Pindah TV</button></div></div>
  <h4>Pembayaran</h4>
  <div class="payment-lines"><div><span>Rental</span><b id="detailRental">${rp(pay.rental)}</b></div><div><span>Menu</span><b id="detailMenu">${rp(pay.menuTotal)}</b></div><div><span>Sudah dibayar</span><b id="detailPaid">${rp(pay.rentalPaid+pay.menuPaid)}</b></div></div>
  <div class="payment-credit" id="detailCreditRow" ${pay.credit?'':'hidden'}><span>Kredit / kelebihan bayar</span><b id="detailCredit">${rp(pay.credit)}</b></div>
  <div class="total-panel"><span><small>Sisa tagihan</small><strong id="detailDue">${rp(pay.due)}</strong></span></div>
  <select id="mt"><option ${method=='Tunai'?'selected':''}>Tunai</option><option ${method=='QRIS'?'selected':''}>QRIS</option></select>
  <button class="menu-drawer-trigger" onclick="openMenuPage(${id},$('#mt').value)">Tambah menu</button>
   <div class="payment-orders"><h4>Menu dipesan · pilih yang akan dibayar</h4>${orderHtml}</div>
  <div class="payment-buttons"><button onclick="payRental(${id})" ${pay.rentalDue?'':'disabled'}>Bayar rental <span id="payRentalAmount">${rp(pay.rentalDue)}</span></button><button id="paySelectedMenuButton" onclick="paySelectedMenu(${id})" disabled>Bayar menu yang dipilih <span id="payMenuAmount">${rp(0)}</span></button></div>
  <button class="pri morph-button" onclick="fin(${id},undefined,this)"><span class="morph-button-label">Selesaikan & bayar sisa <span id="payBalance">${rp(pay.due)}</span></span><span class="morph-button-indicator" aria-hidden="true"></span></button>
 </div>`,animate,detailPageSessionId==id);
 if(!animate){
  const sheet=$('#md .sheet');
  if(sheet)sheet.scrollTop=sheetScrollTop;
  requestAnimationFrame(()=>{
   const currentSheet=$('#md .sheet');
   if(currentSheet)currentSheet.scrollTop=sheetScrollTop;
   window.scrollTo(0,pageScrollTop);
   if(focusedPaymentIndex>=0){
    const focusedButton=$('#md .payment-buttons')?.querySelectorAll('button')[focusedPaymentIndex];
    if(focusedButton&&!focusedButton.disabled)focusedButton.focus({preventScroll:true})
   }
  })
 }
 updateSelectedMenu(id)
 if(scrollToPayment){
  closeMenuDrawer();
  requestAnimationFrame(()=>{
   const sheet=$('#md .sheet'),buttons=$('#md .payment-buttons');
   if(sheet&&buttons){
    sheet.scrollTo({top:buttons.getBoundingClientRect().top-sheet.getBoundingClientRect().top+sheet.scrollTop-12,behavior:'smooth'});
    const enabledButton=buttons.querySelector('button:not(:disabled)');
    enabledButton?.focus({preventScroll:true})
   }
  })
 }
}
function openTransactionDetail(id){detailPageSessionId=id;detail(id,'Tunai',true)}
function openPayment(id){detailPageSessionId=id;detail(id,'Tunai',true,true)}
function openMenuPage(id,method='Tunai'){
 const s=sess.find(x=>x.id==id&&x.status=='open');
 if(!s){alert('Sesi aktif tidak ditemukan.');return}
 method=method=='QRIS'?'QRIS':'Tunai';
 const returnToPayment=Boolean($('#mt'));
 modal(`<section class="menu-page" data-live-session="${id}" data-method="${method}">
  <div class="menu-page-header"><div><span class="eyebrow">MENU SESI</span><h2>Tambah menu</h2><p class="m">${htmlText(unitOf(s.unit_id).name)} · Tekan + untuk menambah dan − untuk mengurangi.</p></div></div>
  <div class="menu-page-catalog">${menuCatalogHtml(s,id)}</div>
 </section>`,true,false,()=>returnToPayment?detail(id,method,false):shut());
 $('#md .ov').classList.add('menu-page-overlay');
 $('#md .sheet').classList.add('menu-page-sheet')
}
function addMenuFromCard(id){
 openMenuPage(id)
}
function quickFinish(id){
 const s=sess.find(x=>x.id==id&&x.status=='open');if(!s){alert('Sesi aktif tidak ditemukan.');return}
 if(menuWriteQueues.get(id)?.running){alert('Tunggu sampai perubahan menu selesai disimpan sebelum menyelesaikan sesi.');return}
 const pay=paymentState(s),items=s.items||[],menuLines=menuLinePayments(s).lines,due=pay.due;
 const orderRows=items.map((item,index)=>{
  const qty=Number(item.qty)||0,price=Number(item.price)||0,line=menuLines[index];
  return `<div class="quick-finish-order"><span><b>${htmlText(item.name)} ×${qty}</b><small>${rp(qty*price)}${line?.paid?` · Sudah dibayar ${rp(line.paid)}`:''}</small></span><b>${rp(qty*price)}</b></div>`;
 }).join('')||'<p class="m">Belum ada menu tambahan</p>';
 modal(`<section class="quick-finish-page">
  <div class="quick-finish-heading"><span class="eyebrow">RINCIAN PEMBAYARAN</span><h2>Selesaikan sesi · ${htmlText(unitOf(s.unit_id).name)}</h2></div>
  <div class="quick-finish-lines"><div><span>Rental · ${s.planned_min?durationName(s.planned_min):'LOSS'}</span><b>${rp(pay.rental)}</b></div><div><span>Total menu</span><b>${rp(pay.menuTotal)}</b></div><div><span>Sudah dibayar</span><b>${rp(pay.rentalPaid+pay.menuPaid)}</b></div></div>
  <div class="quick-finish-orders"><h4>Menu yang diambil</h4>${orderRows}</div>
  <div class="quick-finish-due"><span>Sisa tagihan</span><b>${rp(due)}</b></div>
  <label class="quick-finish-method">Metode pembayaran<select id="quickFinishMethod"><option>Tunai</option><option>QRIS</option></select></label>
  <button class="pri morph-button" onclick="fin(${id},$('#quickFinishMethod').value,this)"><span class="morph-button-label">Selesaikan & bayar sisa ${rp(due)}</span><span class="morph-button-indicator" aria-hidden="true"></span></button>
 </section>`)
}
const sessionActionsHtml=(s,name)=>`<div class="session-utility-actions" aria-label="Pengaturan sesi TV ${htmlText(name)}" onclick="if(event.target.closest('button'))event.stopPropagation()"><button onclick="editTime(${s.id})">Ubah waktu</button><button onclick="moveSession(${s.id})">Pindah TV</button></div><div class="session-actions" aria-label="Aksi sesi TV ${htmlText(name)}" onclick="if(event.target.closest('button'))event.stopPropagation()"><button onclick="addMenuFromCard(${s.id})">Tambah menu</button><button onclick="openPayment(${s.id})">Bayar menu/rental</button><button class="session-finish" onclick="quickFinish(${s.id})">Selesaikan</button></div>`;
function moveSession(id,method='Tunai'){
 const session=sess.find(s=>s.id==id&&s.status=='open');if(!session){alert('Sesi aktif tidak ditemukan.');return}
 const available=units.filter(u=>u.active&&u.id!=session.unit_id&&!sess.some(s=>s.unit_id==u.id&&s.status=='open'));
 if(!available.length){alert('Tidak ada TV lain yang aktif dan tersedia.');return}
 const source=unitOf(session.unit_id);
 modal(`<h3>Pindah TV dari ${htmlText(source.name)}</h3><p class="m">Waktu, pesanan, dan pembayaran sesi akan tetap sama.</p><div class="grid">${available.map(u=>`<button onclick="moveSessionTo(${id},${u.id},'${method}')"><b>${htmlText(u.name)}</b><small class="m">${htmlText(u.type)} · ${rp(u.rate)}/jam</small></button>`).join('')}</div>`);
}
async function moveSessionTo(id,targetId,method){
 const session=sess.find(s=>s.id==id&&s.status=='open'),target=units.find(u=>u.id==targetId&&u.active);
 if(!session||!target){alert('Sesi atau TV tujuan sudah tidak tersedia.');await refresh();return}
 const source=unitOf(session.unit_id);
 if(!confirm(`Pindahkan sesi dari ${source.name} ke ${target.name}? Waktu, pesanan, dan pembayaran tidak berubah.`))return;
 const[unitResult,sessionResult]=await Promise.all([
  db.from('units').select('id').eq('id',targetId).eq('active',true).maybeSingle(),
  db.from('sessions').select('id').eq('unit_id',targetId).eq('status','open').neq('id',id).limit(1)
 ]);
 if(unitResult.error||sessionResult.error){alert(unitResult.error?.message||sessionResult.error?.message);return}
 if(!unitResult.data){alert('TV tujuan sudah tidak aktif.');await refresh();return}
 if(sessionResult.data?.length){alert('TV tujuan baru saja digunakan. Pilih TV lain.');await refresh();return}
 const{data,error}=await db.from('sessions').update({unit_id:targetId}).eq('id',id).eq('unit_id',session.unit_id).eq('status','open').select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Sesi sudah berubah dan tidak dapat dipindahkan.');await refresh();return}
 shut(true);await refresh();detail(id,method)
}
async function stockChange(pid,delta){const{error}=delta>0?await db.rpc('return_stock',{pid,q:delta}):await db.rpc('take_stock',{pid,q:-delta});return error?.message||''}
const describeError=error=>error instanceof Error?error.message:String(error);
async function rollbackMenuStock(pid,delta,message){
 let rollbackError='';
 try{rollbackError=await stockChange(pid,-delta)}catch(error){rollbackError=describeError(error)}
 return `${message}${rollbackError?` Stok gagal dipulihkan: ${rollbackError}.`:''}`;
}
async function persistMenuAction(sid,{pid,delta,items}){
 let stockError='';
 try{stockError=await stockChange(pid,delta)}catch(error){return `Gagal mengubah stok: ${describeError(error)}`}
 if(stockError)return `Gagal mengubah stok: ${stockError}`;
 const session=sess.find(s=>s.id==sid);if(!session)return rollbackMenuStock(pid,delta,'Sesi tidak ditemukan; pesanan tidak disimpan.');
 const eventKey=trackMenuEvent({...session,items});
 let result;
 try{result=await db.from('sessions').update({items}).eq('id',sid).eq('status','open').select('id').maybeSingle()}
 catch(error){untrackMenuEvent(sid,eventKey);return rollbackMenuStock(pid,delta,`Gagal menyimpan pesanan: ${describeError(error)}`)}
 if(result.error||!result.data){untrackMenuEvent(sid,eventKey);return rollbackMenuStock(pid,delta,result.error?.message||'Sesi sudah ditutup; pesanan tidak disimpan.')}
 return '';
}
async function flushMenuQueue(sid,queue){
 queue.running=true;
 while(true){
  let failure='';
  while(queue.actions.length&&!failure)failure=await persistMenuAction(sid,queue.actions.shift());
  if(failure){
   queue.failed=true;queue.actions.length=0;
   pendingSessionItems.delete(sid);queue.productIds.forEach(pid=>pendingProductStocks.delete(pid));
   try{await load();updateSessionCard(sid);updateSessionCards();updateUsageSummary()}catch(error){failure+=` Gagal memuat ulang data: ${describeError(error)}`}
   if(Number($('#md [data-live-session]')?.dataset.liveSession)==sid){
    if(sess.some(s=>s.id==sid&&s.status=='open'))detail(sid,queue.method,false);
    else shut()
   }
   menuWriteQueues.delete(sid);alert(`Pesanan tidak tersimpan: ${failure}`);return
  }
  if(queue.actions.length)continue;
  queue.running=false;menuWriteQueues.delete(sid);
  pendingSessionItems.delete(sid);queue.productIds.forEach(pid=>pendingProductStocks.delete(pid));
  return
 }
}
function optimisticMenuChange(sid,pid,delta,items,method){
 const s=sess.find(x=>x.id==sid),p=prods.find(x=>x.id==pid);
 if(!s||!p||menuWriteQueues.get(sid)?.failed)return;
 s.items=items;pendingSessionItems.set(sid,items.map(item=>({...item})));
 if(p.stock!=null){p.stock+=delta;pendingProductStocks.set(pid,p.stock)}
 updateSessionCard(sid);updateSessionDetail(sid,pid);
 let queue=menuWriteQueues.get(sid);
 if(!queue){queue={actions:[],productIds:new Set(),running:false,failed:false,method};menuWriteQueues.set(sid,queue)}
 queue.actions.push({pid,delta,items:items.map(item=>({...item}))});queue.productIds.add(pid);
 if(!queue.running)void flushMenuQueue(sid,queue)
}
function updateSessionDetail(sid,pid){
 const s=sess.find(x=>x.id==sid),live=$('#md [data-live-session]');
 if(!s||Number(live?.dataset.liveSession)!==Number(sid))return;
 const product=prods.find(p=>p.id==pid),productElement=$(`#md [data-menu-product-id="${pid}"]`);
 if(product&&productElement){
  const activeElement=document.activeElement,activeAction=activeElement?.getAttribute('aria-label'),actions=productElement.querySelector('.menu-product-actions');
  productElement.querySelector('.menu-product-info small').textContent=`${rp(product.price)} · ${product.stock==null?'Stok bebas':`Stok ${product.stock}`}`;
  actions.innerHTML=menuProductActionsHtml(s,product,sid);
  if(activeAction){
   const buttons=[...actions.querySelectorAll('button')],focused=buttons.find(button=>button.getAttribute('aria-label')==activeAction&&!button.disabled)||buttons.find(button=>!button.disabled);
   focused?.focus({preventScroll:true})
  }
 }
 const orders=$('#md .payment-orders');
 if(orders){
  const selected=new Set([...orders.querySelectorAll('.menu-pay-select:checked')].map(input=>Number(input.value))),scrollTop=orders.scrollTop;
  orders.innerHTML=`<h4>Menu dipesan · pilih yang akan dibayar</h4>${sessionOrderHtml(s,sid,selected)}`;
  orders.scrollTop=scrollTop
 }
 const pay=paymentState(s);
 if($('#detailRental')){
  $('#detailRental').textContent=rp(pay.rental);$('#detailMenu').textContent=rp(pay.menuTotal);
  $('#detailPaid').textContent=rp(pay.rentalPaid+pay.menuPaid);$('#detailCredit').textContent=rp(pay.credit);
  $('#detailCreditRow').hidden=!pay.credit;$('#detailDue').textContent=rp(pay.due);
  $('#payRentalAmount').textContent=rp(pay.rentalDue);$('#payRentalAmount').parentElement.disabled=!pay.rentalDue;
  $('#payBalance').textContent=rp(pay.due);
  updateSelectedMenu(sid)
 }
}
function updateSessionCard(sid){
 const card=document.querySelector(`.unit[data-session-id="${sid}"]`),monitor=document.querySelector(`.monitor-card[data-session-id="${sid}"]`);
 const unitId=card?.dataset.unitId||monitor?.dataset.unitId,unit=units.find(u=>u.id==unitId);if(!unit)return;
 const session=sess.find(s=>s.unit_id==unit.id&&s.status=='open');
 if(card){
  if(!unit.active)card.remove();
  else if(session?.id==sid){
   const amount=card.querySelector('.total-panel strong');
   if(amount)amount.textContent=rp(paymentState(session).due)
  }else card.outerHTML=unitCardHtml(unit,session)
 }
 if(monitor){
  if(!unit.active)monitor.remove();
  else if(session)updateOwnerMonitorCard(monitor,session);
  else{
   monitor.classList.remove('monitor-active','time-warning','time-critical','time-expired');monitor.classList.add('monitor-free');monitor.removeAttribute('data-session-id');
   monitor.querySelector('.monitor-indicator')?.classList.remove('in-use');
   const state=monitor.querySelector('.monitor-state');if(state)state.textContent='Tersedia';
   monitor.querySelector('.monitor-reading')?.remove();monitor.querySelector('[data-session-time]')?.remove();monitor.querySelector('[data-session-status]')?.remove();monitor.querySelector('[data-play-duration]')?.remove();
   if(!monitor.querySelector('.monitor-hint')){const hint=document.createElement('p');hint.className='m monitor-hint';hint.textContent='Belum ada sesi aktif';monitor.append(hint)}
  }
 }
 updateUsageSummary()
}
function updateOwnerMonitorCard(card,session){
 const urgency=timeUrgency(session);
 card.dataset.sessionId=session.id;card.classList.remove('monitor-free');card.classList.add('monitor-active');setUrgencyClass(card,urgency);
 card.querySelector('.monitor-indicator')?.classList.add('in-use');
 const state=card.querySelector('.monitor-state');if(state)state.textContent='Sedang digunakan';
 card.querySelector('.monitor-hint')?.remove();
 let timeDisplay=card.querySelector('[data-session-time]');
 if(timeDisplay)timeDisplay.outerHTML=sessionTimeDisplayHtml(session);
 else card.querySelector('.monitor-unit-heading')?.insertAdjacentHTML('afterend',sessionTimeDisplayHtml(session));
 let status=card.querySelector('[data-session-status]');
 if(!status){status=document.createElement('span');status.className='tag';status.dataset.sessionStatus='';card.append(status)}
 setUrgencyClass(status,urgency);status.textContent=timeStatus(session)
}
function updateUsageSummary(){
 const values=document.querySelectorAll('.monitor-summary b');
 if(values.length<2)return;
 const active=units.filter(u=>u.active),occupied=active.filter(u=>sess.some(s=>s.unit_id==u.id&&s.status=='open')).length;
 values[0].textContent=occupied;values[1].textContent=active.length-occupied
}
function setUrgencyClass(element,urgency){
 element.classList.remove('time-warning','time-critical','time-expired');
 if(urgency)element.classList.add(urgency)
}
function updateSessionCards(){
 sess.filter(s=>s.status=='open').forEach(s=>{
  const urgency=timeUrgency(s),unitCard=document.querySelector(`.unit[data-session-id="${s.id}"]`),monitorCard=document.querySelector(`.monitor-card[data-session-id="${s.id}"]`);
  if(unitCard){
   setUrgencyClass(unitCard,urgency);
   const status=unitCard.querySelector('[data-session-status]'),amount=unitCard.querySelector('.total-panel strong');
   const timeDisplay=unitCard.querySelector('[data-session-time]');
   if(timeDisplay){setUrgencyClass(timeDisplay,urgency);timeDisplay.querySelector('[data-session-timer]').textContent=timer(s);timeDisplay.querySelector('[data-play-duration]').textContent=playedDuration(s)}
   if(status){setUrgencyClass(status,urgency);status.textContent=timeStatus(s)}
   if(amount)amount.textContent=rp(paymentState(s).due)
  }
  if(monitorCard){
   setUrgencyClass(monitorCard,urgency);
   const status=monitorCard.querySelector('[data-session-status]'),timeDisplay=monitorCard.querySelector('[data-session-time]');
   if(timeDisplay){setUrgencyClass(timeDisplay,urgency);timeDisplay.querySelector('[data-session-timer]').textContent=timer(s);timeDisplay.querySelector('[data-play-duration]').textContent=playedDuration(s)}
   if(status){setUrgencyClass(status,urgency);status.textContent=timeStatus(s)}
  }
 })
}
function add(sid,pid){
 const s=sess.find(x=>x.id==sid),p=prods.find(x=>x.id==pid);if(!s||!p||menuWriteQueues.get(sid)?.failed)return;
 if(p.stock!=null&&p.stock<=0){alert('Stok menu habis.');return}
 const method=$('#mt')?.value||$('#md .menu-page')?.dataset.method||'Tunai',items=(s.items||[]).map(i=>({...i})),item=items.find(i=>i.id==pid);
 item?item.qty++:items.push({id:pid,name:p.name,price:p.price,qty:1,paid_amount:0});
 optimisticMenuChange(sid,pid,-1,items,method)
}
function changeItem(sid,pid,delta){
 const s=sess.find(x=>x.id==sid),item=s?.items?.find(i=>i.id==pid);if(!s||!item||menuWriteQueues.get(sid)?.failed)return;
 const p=prods.find(x=>x.id==pid);if(!p)return;
 if(delta>0&&p.stock!=null&&p.stock<delta){alert('Stok menu tidak cukup.');return}
 const method=$('#mt')?.value||$('#md .menu-page')?.dataset.method||'Tunai',items=s.items.map(i=>({...i})),target=items.find(i=>i.id==pid);
 if(delta<0&&menu(s)-target.price<Number(s.menu_paid||0)){alert('Menu yang sudah dibayar tidak bisa dikurangi.');return}
 target.qty+=delta;if(target.qty<=0)items.splice(items.indexOf(target),1);else target.paid_amount=Math.min(target.price*target.qty,Number(target.paid_amount||0));
 optimisticMenuChange(sid,pid,-delta,items,method)
}
async function removeItem(sid,pid){
 const s=sess.find(x=>x.id==sid),item=s?.items?.find(i=>i.id==pid);if(!s||!item)return;
 if(menu(s)-item.price*item.qty<Number(s.menu_paid||0)){alert('Menu yang sudah dibayar tidak bisa dihapus.');return}
 if(confirm(`Hapus ${item.name} dari pesanan?`))await changeItem(sid,pid,-item.qty)
}
function updateSelectedMenu(id){
 const s=sess.find(x=>x.id==id),button=$('#paySelectedMenuButton');if(!s||!button)return;
 const selected=new Set([...document.querySelectorAll('#md .menu-pay-select:checked')].map(x=>Number(x.value))),lines=menuLinePayments(s).lines;
 const amount=lines.reduce((sum,line)=>sum+(selected.has(line.id)?line.due:0),0);
 $('#payMenuAmount').textContent=rp(amount);button.disabled=!selected.size||amount<=0;
}
async function payRental(id){
 const s=sess.find(x=>x.id==id);if(!s)return;
 const appScrollTop=$('#app main')?.scrollTop||0;
 const pay=paymentState(s),amount=pay.rentalDue;
 if(amount<=0){alert('Tidak ada sisa tagihan untuk dibayar.');return}
 const method=$('#mt').value;
 const update={rental_paid:Number(s.rental_paid||0)+amount,paid:Number(s.paid||0)+amount,method};
 const{data,error}=await db.from('sessions').update(update).eq('id',id).eq('status','open').select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Sesi sudah ditutup; pembayaran tidak dicatat.');return}
 await refresh();
 const main=$('#app main');if(main)main.scrollTop=appScrollTop;
 detail(id,method,false)
}
async function paySelectedMenu(id){
 const s=sess.find(x=>x.id==id);if(!s)return;
 const appScrollTop=$('#app main')?.scrollTop||0;
 if(menuWriteQueues.get(id)?.running){alert('Tunggu sampai perubahan menu selesai disimpan sebelum melakukan pembayaran.');return}
 const selected=new Set([...document.querySelectorAll('#md .menu-pay-select:checked')].map(x=>Number(x.value))),lines=menuLinePayments(s).lines;
 const amount=lines.reduce((sum,line)=>sum+(selected.has(line.id)?line.due:0),0);
 if(!selected.size||amount<=0){alert('Pilih menu yang masih memiliki sisa pembayaran.');return}
 const items=s.items.map((item,index)=>{const line=lines[index];return selected.has(line.id)?{...item,paid_amount:line.paid+line.due}:item});
 const method=$('#mt').value,update={items,menu_paid:Number(s.menu_paid||0)+amount,paid:Number(s.paid||0)+amount,method};
 const{data,error}=await db.from('sessions').update(update).eq('id',id).eq('status','open').select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Sesi sudah ditutup; pembayaran menu tidak dicatat.');return}
 await refresh();
 const main=$('#app main');if(main)main.scrollTop=appScrollTop;
 detail(id,method,false)
}
function editTime(id){
 const s=sess.find(x=>x.id==id);if(!s)return;
 const elapsed=elapsedSeconds(s),choices=plannedDurations;
 modal(`<h3>Ubah waktu bermain</h3><p class="m">${timerLabel(s)}: ${timer(s)}</p><p>Waktu berjalan: ${clock(elapsed)}. Pilih total durasi sejak mulai:</p>
 <div class="grid">${choices.map(m=>`<button onclick="applyDuration(${id},${m})" ${m*60<=elapsed?'disabled':''}>${durationName(m)}</button>`).join('')}</div>
 ${s.planned_min?`<button class="pri" onclick="changeToLoss(${id})">Ubah ke LOSS</button>`:'<p class="m">Pilih durasi untuk mengubah sesi LOSS.</p>'}`);
}
async function applyDuration(id,minutes){
 const s=sess.find(x=>x.id==id);if(!s)return;
 if(minutes*60<=elapsedSeconds(s)){alert('Durasi harus lebih lama daripada waktu yang sudah berjalan.');return}
 const newFee=Math.round(unitOf(s.unit_id).rate*minutes/60);
 if(newFee<Number(s.rental_paid||0)){alert('Durasi baru lebih rendah daripada rental yang sudah dibayar.');return}
 const{data,error}=await db.from('sessions').update({planned_min:minutes,planned_end_at:null}).eq('id',id).eq('status','open').select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Sesi sudah ditutup; waktu tidak diubah.');return}shut(true);await refresh();detail(id)
}
async function changeToLoss(id){
 const s=sess.find(x=>x.id==id);if(!s)return;
 const lossFee=fee({...s,planned_min:null,planned_end_at:null}),credit=Math.max(0,Number(s.rental_paid||0)-lossFee);
 if(credit&&!confirm(`Waktu tetap dihitung sejak sesi dimulai. Sisa pembayaran rental ${rp(credit)} akan menjadi kredit dan dipakai mengurangi biaya LOSS berikutnya. Lanjutkan?`))return;
 const{data,error}=await db.from('sessions').update({planned_min:null,planned_end_at:null}).eq('id',id).eq('status','open').select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Sesi sudah ditutup; mode tidak diubah.');return}shut(true);await refresh();detail(id)
}
const finishButtonDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fin(id,method,button){
 if(button?.disabled)return;
 button?.classList.add('is-shrinking');
 if(button){button.disabled=true;button.setAttribute('aria-busy','true');button.setAttribute('aria-label','Memproses pembayaran')}
 await finishButtonDelay(220);
 button?.classList.remove('is-shrinking');
 button?.classList.add('is-loading');
 try{
 const s=sess.find(x=>x.id==id);if(!s)return;
 let finishingShift=me.role=='employee'?activeShift:null;
 if(me.role=='employee'&&!finishingShift){
  const{data,error}=await db.from('staff_shifts').select().eq('staff_id',me.id).order('started_at',{ascending:false}).limit(1).maybeSingle();
  if(error){alert(`Gagal membaca shift terakhir: ${error.message}`);return}
  finishingShift=data;
  if(!finishingShift){alert('Atur shift terlebih dahulu agar transaksi tercatat pada shift petugas yang menyelesaikannya.');editShift();return}
 }
 const endedAt=new Date().toISOString(),closed={...s,ended_at:endedAt},settlement=paymentState(closed),rental=settlement.rental,menuTotal=settlement.menuTotal,total=rental+menuTotal;
 if(settlement.credit>0&&!confirm(`Sisa tagihan ${rp(settlement.due)} dan kredit/kelebihan bayar ${rp(settlement.credit)}. Bayar sisa tagihan dan kembalikan kredit sebelum menutup sesi?`))return;
 const items=(s.items||[]).map(i=>({...i,paid_amount:i.price*i.qty}));
 const paymentMethod=method||$('#mt')?.value||'Tunai';
 const attribution=finishingShift?{staff_id:me.id,staff_name:finishingShift.guard_name,shift_name:finishingShift.shift_name}:{};
 const{data,error}=await db.from('sessions').update({status:'done',ended_at:endedAt,rental_fee:rental,paid:total,rental_paid:rental,menu_paid:menuTotal,items,method:paymentMethod,...attribution}).eq('id',id).eq('status','open').select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Sesi sudah ditutup; pembayaran akhir tidak dicatat.');return}
 button?.classList.remove('is-loading');
 button?.classList.add('is-complete');
 button?.setAttribute('aria-label','Pembayaran selesai');
 const label=button?.querySelector('.morph-button-label');
 if(label)label.textContent='Selesai';
 await finishButtonDelay(650);
 shut();refresh()
 }finally{
  if(button?.isConnected){
   button.classList.remove('is-shrinking','is-loading','is-complete');
   button.removeAttribute('aria-busy');button.removeAttribute('aria-label');
   button.disabled=false
  }
 }
}

const kasirView=()=>{
 const active=units.filter(u=>u.active).sort((a,b)=>a.name.localeCompare(b.name,'id'));
 const occupied=active.filter(u=>sess.some(s=>s.unit_id==u.id&&s.status=='open')).length;
 const cards=cashierUnitSessions(active);
 return `<section class="monitor-header"><div><span class="eyebrow">STATUS KASIR</span><h2>Status penggunaan TV</h2><p class="m">Lihat unit yang sedang digunakan dan sisa waktunya.</p></div><div class="monitor-summary"><span><b>${occupied}</b><small>Dipakai</small></span><i></i><span><b>${active.length-occupied}</b><small>Tersedia</small></span></div></section>
 <div class="grid">${cards.map(({unit:u,session:s})=>unitCardHtml(u,s)).join('')}</div>`;
};
const unitCardHtml=(u,s)=>{
 const urgency=s?timeUrgency(s):'';
 return `<div class="card unit ${s?'busy':''} ${urgency}" data-unit-id="${u.id}" ${s?`data-session-id="${s.id}"`:''} onclick="${s?`openTransactionDetail(${s.id})`:`start(${u.id})`}"><div class="unit-type-row"><span class="tag unit-type">${htmlText(u.type)}</span></div><div class="unit-heading"><b>${htmlText(u.name)}</b><img class="unit-art" src="${htmlText(u.image_data||'assets/three-game-cashier.png')}" alt=""></div>${s?`${sessionTimeDisplayHtml(s)}<span class="tag ${urgency}" data-session-status>${timeStatus(s)}</span><div class="total-panel"><span><small>Sisa tagihan</small><strong>${rp(paymentState(s).due)}</strong></span></div>${sessionActionsHtml(s,u.name)}`:'<span class="tag ok">Tersedia</span>'}</div>`
};

// ---- Mulai halaman: role = 'owner' | 'employee' ----
async function boot(role,tabs,first){
 const{data:{session}}=await db.auth.getSession();
 if(!session)return location.replace('index.html');
 me=(await db.from('profiles').select().eq('id',session.user.id).single()).data;
 if(!me||me.role!=role)return location.replace('index.html');
 shiftStorageKey=`threegame-shift-${session.user.id}`;
 if(role=='employee'){
  const{data:shift,error:shiftError}=await db.from('staff_shifts').select().eq('staff_id',me.id).is('ended_at',null).maybeSingle();
  if(shiftError){alert(`Gagal membaca shift aktif: ${shiftError.message}. Pastikan migrasi shift sudah dijalankan di Supabase.`);return}
  activeShift=shift;
  if(activeShift){guardName=activeShift.guard_name;shiftName=activeShift.shift_name}
  else{
   const legacyGuard=localStorage.getItem(`${shiftStorageKey}-guard`),legacyShift=localStorage.getItem(`${shiftStorageKey}-name`);
   guardName=[legacyGuard,me.name].find(name=>name&&!isGenericStaffName(name))||'';shiftName=shiftNames.includes(legacyShift?.trim())?legacyShift.trim():'';
  }
 }
 TABS=tabs;tab=first;await refresh();
 if(role=='employee'&&tab=='kasir'&&!activeShift){
  if(guardName&&shiftName)await saveLegacyShift();
  else editShift()
 }
 setInterval(()=>{
  if(tab!='kasir')return;
  updateSessionCards();
  const live=$('#md [data-live-session]');
  if(!live)return;
  const s=sess.find(x=>x.id==live.dataset.liveSession);
  if(!s)return;
  const urgency=timeUrgency(s),liveTimer=live.querySelector('[data-session-timer]')||$('#detailTimer'),liveElapsed=live.querySelector('[data-play-duration]'),liveDisplay=live.querySelector('[data-session-time]'),liveStatus=live.querySelector('[data-session-status]');
  if(liveTimer)liveTimer.textContent=timer(s);
  if(liveElapsed)liveElapsed.textContent=playedDuration(s);
  if(liveDisplay)setUrgencyClass(liveDisplay,urgency);
  if(liveStatus){setUrgencyClass(liveStatus,urgency);liveStatus.textContent=timeStatus(s)}
  const detailTimer=$('#detailTimer');
  if(!detailTimer)return;
  const pay=paymentState(s);
  $('#detailRental').textContent=rp(pay.rental);
  $('#detailMenu').textContent=rp(pay.menuTotal);
  $('#detailPaid').textContent=rp(pay.rentalPaid+pay.menuPaid);
  $('#detailCredit').textContent=rp(pay.credit);
  $('#detailCreditRow').hidden=!pay.credit;
  $('#detailDue').textContent=rp(pay.due);
  $('#payRentalAmount').textContent=rp(pay.rentalDue);
  $('#payBalance').textContent=rp(pay.due);
  $('#payRentalAmount').parentElement.disabled=!pay.rentalDue;
  updateSelectedMenu(s.id);
 },1000);
 db.channel('rt').on('postgres_changes',{event:'*',schema:'public',table:'sessions'},handleSessionChange).subscribe();
}
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
