// Halaman OWNER: Laporan, Kasir, Katalog, Biaya, Gaji
let reportRange=null,reportSessions=[],reportFrom='',reportTo='',reportError='',reportStaff='';
let expenseRange=null,expenseFrom='',expenseTo='',expenseError='';
let payrollStaff=[],payrollDailyEntries=[],payrollPayments=[],payrollSelectedStaffId='',payrollWorkDate=dateKey(new Date()),payrollLoading=false,payrollError='',payrollRequest=0;
const payrollPaymentLocks=new Set();
const payrollEntryDeleteLocks=new Set();
const payrollPaymentDeleteLocks=new Set();
const payrollSelectedEntryIds=new Set();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const categories=['Minuman','Makanan','Snack'];
function resizeUnitPhoto(file){
 return new Promise((resolve,reject)=>{
  if(!file.type.startsWith('image/')){reject(new Error('Pilih file gambar yang valid.'));return}
  const reader=new FileReader();
  reader.onerror=()=>reject(new Error('File gambar tidak dapat dibaca.'));
  reader.onload=()=>{
   const image=new Image();
   image.onerror=()=>reject(new Error('Format gambar tidak dapat dibuka di browser ini.'));
   image.onload=()=>{
    try{
     const width=image.naturalWidth,height=image.naturalHeight;
     if(!width||!height){reject(new Error('Ukuran gambar tidak valid.'));return}
     const scale=Math.min(1,640/Math.max(width,height)),canvas=document.createElement('canvas');
     canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
     const context=canvas.getContext('2d');
     if(!context){reject(new Error('Gambar tidak dapat diproses oleh browser.'));return}
     context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
     context.drawImage(image,0,0,canvas.width,canvas.height);
     resolve(canvas.toDataURL('image/jpeg',.8));
    }catch(error){reject(error instanceof Error?error:new Error('Gagal mengoptimalkan gambar.'))}
   };
   image.src=reader.result;
  };
  reader.readAsDataURL(file);
 });
}
const row=(item,kind)=>`<div class="card catalog-item"><span><b>${esc(item.name)}</b><small class="m">${kind=='unit'?`${esc(item.type)} · ${rp(item.rate)}/jam`:`${esc(item.category)} · ${rp(item.price)} · stok ${item.stock??'∞'}`}</small></span><div class="catalog-actions"><button onclick="edit${kind=='unit'?'Unit':'Product'}(${item.id})">Edit</button><button onclick="del('${kind=='unit'?'units':'products'}',${item.id})">Hapus</button></div></div>`;
const transactionList=a=>a.map(s=>`<div class="card transaction-row"><div><b>${esc(unitOf(s.unit_id).name)}</b><small class="m">${esc(s.staff_name||'Penjaga tidak dicatat')} · Shift ${esc(s.shift_name||'tidak dicatat')}</small>${transactionDetails(s)}</div><span class="transaction-actions"><b>${rp(tot(s))}</b><button onclick="deleteTransaction(${s.id})">Hapus</button></span></div>`).join('')||'<p class="m">Belum ada data</p>';
const choosePeriod=p=>{per=p;reportRange=null;reportSessions=[];reportFrom='';reportTo='';reportError='';render()};
const chooseReportStaff=name=>{reportStaff=name;render()};
const inRange=(d,r)=>{const k=dateKey(d);return(!r.from||k>=r.from)&&(!r.to||k<=r.to)};
function ownerExpenseView(){
 const rows=expenseRange?exps.filter(e=>inRange(e.date,expenseRange)):exps;
 const total=rows.reduce((sum,e)=>sum+Number(e.amount||0),0);
 return `${expenseForm()}
 <div class="card report-search"><h4>Cari biaya berdasarkan tanggal</h4><div class="date-fields"><label>Dari<input id="expenseFrom" type="date" value="${expenseFrom}"></label><label>Sampai<input id="expenseTo" type="date" value="${expenseTo}"></label></div>
 <div class="report-actions"><button class="pri" onclick="searchExpenses()">Cari tanggal</button><button onclick="clearExpenseFilter()">Hapus filter</button></div>${expenseError?`<p class="error">${esc(expenseError)}</p>`:''}</div>
 <div class="card"><small class="m">${expenseRange?'Total biaya sesuai filter':'Total semua biaya'}</small><h2>${rp(total)}</h2><small class="m">${rows.length} catatan</small></div>
 <h4>Pengeluaran per hari</h4>${expenseGroupsView(rows)}`;
}
function searchExpenses(){
 expenseFrom=$('#expenseFrom').value;expenseTo=$('#expenseTo').value;expenseError='';
 if(expenseFrom&&expenseTo&&expenseFrom>expenseTo){expenseError='Tanggal awal harus sebelum atau sama dengan tanggal akhir.';render();return}
 expenseRange=expenseFrom||expenseTo?{from:expenseFrom,to:expenseTo}:null;render()
}
function clearExpenseFilter(){expenseFrom='';expenseTo='';expenseError='';expenseRange=null;render()}
async function readPayrollRows(queryPage){
 const rows=[];let offset=0;
 while(true){
  const{data,error}=await queryPage().range(offset,offset+999);
  if(error)throw new Error(error.message);
  rows.push(...(data||[]));
  if(!data||data.length<1000)return rows;
  offset+=1000
 }
}
async function loadOwnerPayroll(){
 const request=++payrollRequest;
 payrollLoading=true;payrollError='';render();
 try{
  const[staff,entries,payments]=await Promise.all([
   readPayrollRows(()=>db.from('payroll_staff').select('id,name,created_at').order('name').order('id')),
   readPayrollRows(()=>db.from('payroll_daily_entries').select('id,staff_id,work_date,salary_amount,bonus_amount,created_at').order('created_at',{ascending:false}).order('id',{ascending:false})),
   readPayrollRows(()=>db.from('payroll_payouts').select('id,staff_id,salary_amount,bonus_amount,entry_count,entry_id_through,entry_ids,work_date_from,work_date_to,paid_date,paid_at').order('paid_at',{ascending:false}).order('id',{ascending:false}))
  ]);
  if(request!==payrollRequest)return;
  payrollStaff=staff;payrollDailyEntries=entries;payrollPayments=payments;
  if(!payrollStaff.some(person=>person.id==payrollSelectedStaffId))payrollSelectedStaffId=String(payrollStaff[0]?.id||'');
  const pendingIds=new Set(payrollEntries().flatMap(person=>person.pendingEntries.map(entry=>String(entry.id))));
  for(const entryId of payrollSelectedEntryIds)if(!pendingIds.has(entryId))payrollSelectedEntryIds.delete(entryId);
  payrollLoading=false;render()
 }catch(error){
  if(request!==payrollRequest)return;
  payrollError=`Gagal memuat data gaji: ${error instanceof Error?error.message:String(error)}. Pastikan migrasi sql/payroll.sql sudah dijalankan di Supabase.`;
  payrollLoading=false;render()
 }
}
function payrollEntries(){
 const paymentsByStaff=new Map();
 payrollPayments.forEach(payment=>{
  const payments=paymentsByStaff.get(payment.staff_id)||[];
  payments.push(payment);paymentsByStaff.set(payment.staff_id,payments)
 });
 return payrollStaff.map(staff=>{
  const history=paymentsByStaff.get(staff.id)||[],paidEntryIds=new Set(history.flatMap(payment=>(payment.entry_ids||[]).map(id=>String(id))));
  const pendingEntries=payrollDailyEntries.filter(entry=>entry.staff_id==staff.id&&!paidEntryIds.has(String(entry.id)));
  const salaryDue=pendingEntries.reduce((total,entry)=>total+Number(entry.salary_amount||0),0),bonusDue=pendingEntries.reduce((total,entry)=>total+Number(entry.bonus_amount||0),0);
  const paidSalary=history.reduce((total,payment)=>total+Number(payment.salary_amount||0),0),paidBonus=history.reduce((total,payment)=>total+Number(payment.bonus_amount||0),0);
  const workdays=new Set(pendingEntries.map(entry=>entry.work_date)).size,dates=pendingEntries.map(entry=>entry.work_date).sort();
  return{...staff,pendingEntries,salaryDue,bonusDue,paidSalary,paidBonus,workdays,workDateFrom:dates[0]||'',workDateTo:dates.at(-1)||''}
 })
}
function choosePayrollStaff(staffId){payrollSelectedStaffId=staffId;render()}
function choosePayrollWorkDate(workDate){payrollWorkDate=workDate;render()}
function togglePayrollEntry(entryId,checked){
 const scrollTop=document.querySelector('main')?.scrollTop||0;
 if(checked)payrollSelectedEntryIds.add(String(entryId));
 else payrollSelectedEntryIds.delete(String(entryId));
 render();
 const main=document.querySelector('main');
 if(main)main.scrollTop=scrollTop
}
async function deletePayrollDailyEntry(entryId){
 const lockId=String(entryId);
 if(payrollEntryDeleteLocks.has(lockId))return;
 const entry=payrollDailyEntries.find(item=>item.id==entryId),employee=payrollEntries().find(person=>person.pendingEntries.some(item=>item.id==entryId));
 if(!entry||!employee){alert('Catatan tidak ditemukan atau sudah dibayar; hanya catatan yang belum dibayar yang dapat dihapus.');return}
 if(!confirm(`Hapus catatan ${employee.name} tanggal ${new Date(`${entry.work_date}T00:00:00`).toLocaleDateString('id-ID')}?\nGaji: ${rp(entry.salary_amount)}\nBonus: ${rp(entry.bonus_amount)}\nSaldo belum dibayar akan berkurang.`))return;
 payrollEntryDeleteLocks.add(lockId);
 try{
  const{data,error}=await db.from('payroll_daily_entries').delete().eq('id',entryId).eq('staff_id',employee.id).select('id').maybeSingle();
  if(error||!data){alert(error?`Gagal menghapus catatan gaji: ${error.message}`:'Catatan tidak ditemukan atau sudah berubah. Muat ulang data.');return}
  payrollDailyEntries=payrollDailyEntries.filter(item=>item.id!=entryId);payrollSelectedEntryIds.delete(lockId)
 }catch(error){
  alert(`Gagal menghapus catatan gaji: ${error instanceof Error?error.message:String(error)}`)
 }finally{
  payrollEntryDeleteLocks.delete(lockId);render()
 }
}
async function deletePayrollPayment(paymentId){
 const lockId=String(paymentId);
 if(payrollPaymentDeleteLocks.has(lockId))return;
 const payment=payrollPayments.find(item=>item.id==paymentId),employee=payrollStaff.find(person=>person.id==payment?.staff_id);
 if(!payment||!employee){alert('Riwayat pembayaran tidak ditemukan atau sudah berubah. Muat ulang data.');return}
 const paidDate=new Date(`${payment.paid_date}T00:00:00`).toLocaleDateString('id-ID');
 if(!confirm(`Hapus riwayat pembayaran ${employee.name} tanggal ${paidDate} sebesar ${rp(Number(payment.salary_amount)+Number(payment.bonus_amount))}?\nPengeluaran gaji terkait juga akan dihapus dan tanggal kerja yang dibayar akan kembali menjadi belum dibayar.\nTindakan ini permanen.`))return;
 payrollPaymentDeleteLocks.add(lockId);
 try{
  const{data,error}=await db.from('payroll_payouts').delete().eq('id',paymentId).eq('staff_id',employee.id).select('id').maybeSingle();
  if(error||!data){alert(error?`Gagal menghapus riwayat pembayaran: ${error.message}`:'Riwayat pembayaran tidak ditemukan atau sudah berubah. Muat ulang data.');return}
  payrollPayments=payrollPayments.filter(item=>item.id!=paymentId);
  exps=exps.filter(item=>item.payroll_payout_id!=paymentId)
 }catch(error){
  alert(`Gagal menghapus riwayat pembayaran: ${error instanceof Error?error.message:String(error)}`)
 }finally{
  payrollPaymentDeleteLocks.delete(lockId);render()
 }
}
async function addPayrollStaff(){
 const name=$('#payrollNewStaffName').value.trim();
 if(!name){alert('Nama karyawan wajib diisi.');return}
 const existing=payrollStaff.find(person=>person.name.trim().toLocaleLowerCase('id')==name.toLocaleLowerCase('id'));
 if(existing){payrollSelectedStaffId=String(existing.id);render();return}
 const{data,error}=await db.from('payroll_staff').insert({name,created_by:me.id}).select('id').single();
 if(error){alert(`Gagal menyimpan nama karyawan: ${error.message}`);return}
 payrollSelectedStaffId=String(data.id);await loadOwnerPayroll()
}
async function savePayrollDailyEntry(){
 const staffId=payrollSelectedStaffId,workDate=$('#payrollEntryDate').value,salary=Number($('#payrollEntrySalary').value),bonus=Number($('#payrollEntryBonus').value);
 if(!staffId){alert('Tambahkan atau pilih nama karyawan terlebih dahulu.');return}
 if(!/^\d{4}-\d{2}-\d{2}$/.test(workDate)||dateKey(new Date(`${workDate}T00:00:00`))!==workDate){alert('Tanggal kerja tidak valid.');return}
 if(!Number.isInteger(salary)||salary<0||salary>2147483647||!Number.isInteger(bonus)||bonus<0||bonus>2147483647||salary+bonus<=0){alert('Gaji dan bonus harus berupa bilangan bulat Rp 0–2.147.483.647, dan totalnya harus lebih dari nol.');return}
 const existing=payrollDailyEntries.find(entry=>entry.staff_id==staffId&&entry.work_date==workDate),person=payrollEntries().find(entry=>entry.id==staffId);
 if(existing&&!person?.pendingEntries.some(entry=>entry.id==existing.id)){alert('Catatan untuk tanggal ini sudah dibayarkan dan tidak dapat diubah.');return}
 const result=existing
  ?await db.from('payroll_daily_entries').update({salary_amount:salary,bonus_amount:bonus}).eq('id',existing.id).eq('staff_id',staffId).select('id').maybeSingle()
  :await db.from('payroll_daily_entries').insert({staff_id:staffId,work_date:workDate,salary_amount:salary,bonus_amount:bonus,created_by:me.id}).select('id').single();
 if(result.error||!result.data){alert(result.error?`Gagal menyimpan catatan gaji: ${result.error.message}`:'Catatan gaji berubah atau sudah dibayar. Muat ulang halaman.');return}
 await loadOwnerPayroll()
}
async function recordPayrollPayment(staffId){
 const lockId=String(staffId);
 if(payrollPaymentLocks.has(lockId))return;
 const entry=payrollEntries().find(person=>person.id==staffId);
 const selectedEntries=entry?.pendingEntries.filter(item=>payrollSelectedEntryIds.has(String(item.id)))||[];
 if(!entry||!selectedEntries.length){alert('Centang tanggal gaji yang akan dibayar.');return}
 const salary=selectedEntries.reduce((total,item)=>total+Number(item.salary_amount||0),0),bonus=selectedEntries.reduce((total,item)=>total+Number(item.bonus_amount||0),0);
 const selectedDates=selectedEntries.map(item=>item.work_date).sort(),entryIds=selectedEntries.map(item=>Number(item.id)),entryIdThrough=entryIds.reduce((max,id)=>Math.max(max,id),0),today=dateKey(new Date());
 const selectedDatesLabel=selectedDates.map(date=>new Date(`${date}T00:00:00`).toLocaleDateString('id-ID')).join(', ');
 if(!confirm(`Catat pembayaran ${entry.name} untuk tanggal ${selectedDatesLabel} sebesar ${rp(salary+bonus)}?\nGaji: ${rp(salary)}\nBonus: ${rp(bonus)}`))return;
 payrollPaymentLocks.add(lockId);
 const button=document.activeElement,restoreButton=()=>{if(button instanceof HTMLButtonElement)button.disabled=false};
 if(button instanceof HTMLButtonElement)button.disabled=true;
 try{
  const{data,error}=await db.from('payroll_payouts').insert({staff_id:staffId,salary_amount:salary,bonus_amount:bonus,entry_count:selectedEntries.length,entry_id_through:entryIdThrough,entry_ids:entryIds,work_date_from:selectedDates[0],work_date_to:selectedDates[selectedDates.length-1],paid_date:today,paid_by:me.id}).select('id,staff_id,salary_amount,bonus_amount,entry_count,entry_id_through,entry_ids,work_date_from,work_date_to,paid_date,paid_at').single();
  if(error||!data){restoreButton();alert(error?`Gagal mencatat pembayaran gaji: ${error.message}`:'Pembayaran belum dapat dipastikan tersimpan. Muat ulang data sebelum mencoba lagi.');return}
  payrollPayments.unshift(data);
  selectedEntries.forEach(item=>payrollSelectedEntryIds.delete(String(item.id)))
  const paidWorkDates=selectedDates.map(date=>new Date(`${date}T00:00:00`).toLocaleDateString('id-ID')).join(', ');
  const expense={id:`payroll-${data.id}`,category:'Gaji Karyawan',note:`Karyawan: ${entry.name} - Tanggal kerja: ${paidWorkDates} - Gaji: ${salary} - Bonus: ${bonus}`,amount:salary+bonus,date:today,created_by:me.id,author:{name:me.name||'Owner',role:'owner'},payroll_payout_id:data.id};
  if(!exps.some(item=>item.payroll_payout_id==data.id))exps.unshift(expense)
 }catch(error){
  restoreButton();alert(`Gagal mencatat pembayaran gaji: ${error instanceof Error?error.message:String(error)}`)
 }finally{
  payrollPaymentLocks.delete(lockId);render()
 }
}
function ownerSessionDetail(id){
 const s=sess.find(x=>x.id==id&&x.status=='open');if(!s){alert('Sesi aktif tidak ditemukan.');return}
 detailPageSessionId=id;
 const payment=paymentState(s),orders=(s.items||[]).map(i=>`<li><span><b>${esc(i.name)} ×${Number(i.qty)||0}</b><small>${rp((Number(i.price)||0)*(Number(i.qty)||0))}</small></span></li>`).join('');
 modal(`<div class="transaction-page-heading"><div><span class="eyebrow">DETAIL TRANSAKSI</span><h2>${esc(unitOf(s.unit_id).name)}</h2></div></div>
 <p class="m">${esc(s.staff_name||'Penjaga tidak dicatat')} · Shift ${esc(s.shift_name||'tidak dicatat')}</p>
 <div class="owner-live-time" data-live-session="${s.id}">${sessionTimeDisplayHtml(s)}<span class="tag ${timeUrgency(s)}" data-session-status>${timeStatus(s)}</span></div>
 <div class="payment-lines"><div><span>Rental</span><b>${rp(payment.rental)}</b></div><div><span>Menu</span><b>${rp(payment.menuTotal)}</b></div><div><span>Sudah dibayar</span><b>${rp(payment.rentalPaid+payment.menuPaid)}</b></div><div><span>Sisa tagihan</span><b>${rp(payment.due)}</b></div></div>
 <div class="transaction-details"><small>Mulai main: ${htmlText(new Date(s.started_at).toLocaleString('id-ID'))}</small><small>Selesai: ${s.ended_at?htmlText(new Date(s.ended_at).toLocaleString('id-ID')):'Belum tercatat'}</small></div>
 <button class="menu-drawer-trigger" onclick="openMenuDrawer()">Lihat menu dipesan</button>
 <section class="menu-panel owner-menu-panel"><div class="menu-panel-heading"><h4>Menu dipesan</h4><button class="menu-drawer-close" onclick="closeMenuDrawer()">Tutup</button></div>${orders?`<ul class="owner-menu-list">${orders}</ul>`:'<p class="m">Belum ada menu dipesan</p>'}</section>`,true,true);
 configureMenuPanel('.owner-menu-panel')
}
const ownerMonitorView=()=>{
 const active=units.filter(u=>u.active),cards=cashierUnitSessions(active);
 const occupied=active.filter(u=>sess.some(s=>s.unit_id==u.id&&s.status=='open')).length;
 return `<section class="monitor-header"><div><span class="eyebrow">PEMANTAUAN LANGSUNG</span><h2>Status penggunaan TV</h2><p class="m">Lihat unit yang sedang digunakan dan sisa waktunya.</p></div><div class="monitor-summary"><span><b>${occupied}</b><small>Dipakai</small></span><i></i><span><b>${active.length-occupied}</b><small>Tersedia</small></span></div></section>
  <div class="grid monitor-grid">${cards.map(({unit:u,session:s})=>{const urgency=s?timeUrgency(s):'';
   return `<article class="card monitor-card ${s?'monitor-active':'monitor-free'} ${urgency}" data-unit-id="${u.id}" ${s?`data-session-id="${s.id}" role="button" tabindex="0" aria-label="Lihat detail TV ${esc(u.name)}" onclick="ownerSessionDetail(${s.id})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();ownerSessionDetail(${s.id})}"`:''}><div class="monitor-top"><span class="monitor-indicator ${s?'in-use':''}"></span><span class="monitor-state">${s?'Sedang digunakan':'Tersedia'}</span><span class="tag unit-type">${esc(u.type)}</span></div><div class="monitor-unit-heading"><h3>${esc(u.name)}</h3><img class="unit-art" src="${htmlText(u.image_data||'assets/three-game-cashier.png')}" alt=""></div>${s?`${sessionTimeDisplayHtml(s)}<span class="tag ${urgency}" data-session-status>${timeStatus(s)}</span>`:'<p class="m monitor-hint">Belum ada sesi aktif</p>'}</article>`}).join('')||'<p class="m">Belum ada unit PS aktif di katalog.</p>'}</div>`;
};
function ownerPayrollView(){
 const entries=payrollEntries(),sum=key=>entries.reduce((total,employee)=>total+employee[key],0);
 const paidTotal=sum('paidSalary')+sum('paidBonus'),unpaidTotal=sum('salaryDue')+sum('bonusDue');
 const selectedStaff=payrollStaff.find(person=>person.id==payrollSelectedStaffId),existing=payrollDailyEntries.find(entry=>entry.staff_id==payrollSelectedStaffId&&entry.work_date==payrollWorkDate);
 const selectedEmployee=entries.find(person=>person.id==payrollSelectedStaffId),existingIsPending=!!existing&&!!selectedEmployee?.pendingEntries.some(entry=>entry.id==existing.id);
 const existingIsPaid=!!existing&&!existingIsPending;
 const staffOptions=payrollStaff.map(person=>`<option value="${esc(person.id)}" ${person.id==payrollSelectedStaffId?'selected':''}>${esc(person.name)}</option>`).join('');
 const employeeCards=entries.map(employee=>{
  const pendingEntries=employee.pendingEntries.slice().sort((a,b)=>b.work_date.localeCompare(a.work_date));
  const selectedEntries=pendingEntries.filter(item=>payrollSelectedEntryIds.has(String(item.id))),selectedSalary=selectedEntries.reduce((total,item)=>total+Number(item.salary_amount||0),0),selectedBonus=selectedEntries.reduce((total,item)=>total+Number(item.bonus_amount||0),0);
  const pendingRows=pendingEntries.map(item=>`<div class="payroll-history-row payroll-entry-row"><label class="payroll-entry-check"><input type="checkbox" ${payrollSelectedEntryIds.has(String(item.id))?'checked':''} onchange="togglePayrollEntry('${esc(item.id)}',this.checked)"><span>${new Date(`${item.work_date}T00:00:00`).toLocaleDateString('id-ID')}</span></label><b>Gaji ${rp(item.salary_amount)} · Bonus ${rp(item.bonus_amount)}</b><button onclick="deletePayrollDailyEntry('${esc(item.id)}')" ${payrollEntryDeleteLocks.has(String(item.id))?'disabled':''}>Hapus</button></div>`).join('');
  const history=payrollPayments.filter(payment=>payment.staff_id==employee.id).map(payment=>{
   const paidWorkDates=(payment.entry_ids||[]).map(id=>payrollDailyEntries.find(item=>item.id==id)?.work_date).filter(Boolean).sort().map(date=>new Date(`${date}T00:00:00`).toLocaleDateString('id-ID')).join(', ');
   return `<div class="payroll-history-row"><span><b>${esc(employee.name)}</b><small>Dibayar ${new Date(`${payment.paid_date}T00:00:00`).toLocaleDateString('id-ID')} · Tanggal kerja: ${paidWorkDates||`${new Date(`${payment.work_date_from}T00:00:00`).toLocaleDateString('id-ID')} – ${new Date(`${payment.work_date_to}T00:00:00`).toLocaleDateString('id-ID')}`}</small></span><span class="payroll-history-actions"><b>Gaji ${rp(payment.salary_amount)} · Bonus ${rp(payment.bonus_amount)}</b><button onclick="deletePayrollPayment('${esc(payment.id)}')" ${payrollPaymentDeleteLocks.has(String(payment.id))?'disabled':''}>Hapus</button></span></div>`
  }).join('');
  const canPay=selectedEntries.length>0&&!payrollPaymentLocks.has(String(employee.id));
  return `<section class="card payroll-employee">
   <div class="row"><span><b>${esc(employee.name)}</b><small class="m">${employee.workdays} hari kerja · ${employee.pendingEntries.length} catatan belum dibayar</small></span><b>Belum dibayar ${rp(employee.salaryDue+employee.bonusDue)}</b></div>
   <div class="payroll-values"><div><small>Sisa gaji</small><b>${rp(employee.salaryDue)}</b></div><div><small>Sisa bonus</small><b>${rp(employee.bonusDue)}</b></div><div><small>Gaji sudah dibayar (total)</small><b>${rp(employee.paidSalary)}</b></div><div><small>Bonus sudah dibayar (total)</small><b>${rp(employee.paidBonus)}</b></div></div>
   ${pendingRows?`<details class="payroll-history" open><summary>Centang tanggal yang akan dibayar</summary>${pendingRows}<p class="m payroll-selection-total">${selectedEntries.length} tanggal dipilih · Gaji ${rp(selectedSalary)} · Bonus ${rp(selectedBonus)}</p></details>`:'<p class="m">Belum ada catatan harian yang menunggu pembayaran.</p>'}
   <button class="pri payroll-paid-button" onclick="recordPayrollPayment('${esc(employee.id)}')" ${canPay?'':'disabled'}>Sudah dibayar · ${rp(selectedSalary+selectedBonus)}</button>
   ${history?`<details class="payroll-history"><summary>Riwayat gaji yang sudah dibayarkan</summary>${history}</details>`:''}
  </section>`
 }).join('');
 return `<section class="monitor-header"><div><span class="eyebrow">PENGGAJIAN</span><h2>Gaji & bonus karyawan</h2><p class="m">Masukkan nominal gaji dan bonus setiap hari secara manual.</p></div><button onclick="loadOwnerPayroll()" ${payrollLoading?'disabled':''}>Muat ulang data</button></section>
  <section class="card payroll-entry-card"><h3>Daftarkan nama karyawan</h3><p class="m">Nama cukup didaftarkan sekali, lalu pilih dari daftar saat mengisi gaji harian berikutnya.</p><div class="payroll-form-row"><label>Nama karyawan<input id="payrollNewStaffName" type="text" maxlength="120" placeholder="Masukkan nama"></label><button onclick="addPayrollStaff()" ${payrollLoading?'disabled':''}>Tambah nama</button></div></section>
  <section class="card payroll-entry-card"><h3>Catat gaji dan bonus harian</h3><div class="payroll-form-row"><label>Nama karyawan<select id="payrollStaffSelect" onchange="choosePayrollStaff(this.value)" ${payrollStaff.length?'':'disabled'}><option value="">Pilih karyawan</option>${staffOptions}</select></label><label>Tanggal kerja<input id="payrollEntryDate" type="date" value="${esc(payrollWorkDate)}" onchange="choosePayrollWorkDate(this.value)" ${selectedStaff?'':'disabled'}></label></div>
   <div class="payroll-form-row"><label>Gaji hari ini (Rp)<input id="payrollEntrySalary" type="number" min="0" step="1" value="${existing?(Number(existing.salary_amount)||0):''}" placeholder="Contoh: 100000" ${selectedStaff&&!existingIsPaid?'':'disabled'}></label><label>Bonus hari ini (Rp)<input id="payrollEntryBonus" type="number" min="0" step="1" value="${existing?(Number(existing.bonus_amount)||0):''}" placeholder="Contoh: 15000" ${selectedStaff&&!existingIsPaid?'':'disabled'}></label><button onclick="savePayrollDailyEntry()" ${selectedStaff&&!existingIsPaid&&!payrollLoading?'':'disabled'}>${existingIsPending?'Perbarui catatan':'Simpan catatan harian'}</button></div>
   ${existingIsPaid?'<p class="m">Catatan pada tanggal ini sudah dibayarkan dan dikunci. Pilih tanggal lain untuk menambah catatan.</p>':existingIsPending?'<p class="m">Catatan tanggal ini sudah ada dan belum dibayar; simpan untuk memperbarui nominalnya.</p>':''}</section>
  ${payrollError?`<p class="error">${esc(payrollError)}</p>`:''}
  ${payrollLoading?'<p class="m">Memuat data penggajian…</p>':payrollError?'<p class="m">Data gaji belum tersedia karena gagal dimuat.</p>':`<div class="payroll-summary"><div class="card"><small class="m">Total gaji belum dibayar</small><h3>${rp(sum('salaryDue'))}</h3></div><div class="card"><small class="m">Total bonus belum dibayar</small><h3>${rp(sum('bonusDue'))}</h3></div><div class="card"><small class="m">Total yang akan dibayar</small><h3>${rp(unpaidTotal)}</h3></div><div class="card"><small class="m">Total gaji sudah dibayar</small><h3>${rp(sum('paidSalary'))}</h3></div><div class="card"><small class="m">Total bonus sudah dibayar</small><h3>${rp(sum('paidBonus'))}</h3></div><div class="card"><small class="m">Total pembayaran tersimpan</small><h3>${rp(paidTotal)}</h3></div></div>
  <h4>Saldo dan riwayat per karyawan</h4>${employeeCards||'<p class="m">Belum ada nama karyawan yang didaftarkan.</p>'}`}
  <p class="m payroll-note">Centang tanggal yang ingin dibayar. Pembayaran tercatat sebagai pengeluaran Owner dan riwayat menyimpan karyawan, tanggal pembayaran, serta tanggal kerja yang dipilih.</p>`
}
const V={
 kasir:ownerMonitorView,
 laporan(){
  const S=reportRange?reportSessions:sess.filter(s=>s.status=='done'&&inP(s.started_at,per));
  const E=reportRange?exps.filter(e=>inRange(e.date,reportRange)):exps.filter(e=>inP(e.date,per));
  const namedSessions=S.filter(s=>s.staff_id!=me.id&&String(s.staff_name||'').trim()&&!isGenericStaffName(s.staff_name));
  const visibleSessions=reportStaff?namedSessions.filter(s=>String(s.staff_name).trim()==reportStaff):namedSessions;
  const staffNames=[...new Set([...sess,...reportSessions].filter(s=>s.status=='done'&&s.staff_id!=me.id&&String(s.staff_name||'').trim()&&!isGenericStaffName(s.staff_name)).map(s=>String(s.staff_name).trim()))].sort((a,b)=>a.localeCompare(b,'id'));
  if(reportStaff&&!staffNames.includes(reportStaff))staffNames.unshift(reportStaff);
  const inc=S.reduce((a,s)=>a+tot(s),0),out=E.reduce((a,e)=>a+e.amount,0),by={},byShift={};
  visibleSessions.forEach(s=>{const amount=tot(s),staff=String(s.staff_name).trim(),shift=s.shift_name||'Shift tidak dicatat';by[staff]=(by[staff]||0)+amount;byShift[shift]=(byShift[shift]||0)+amount});
  return `<div class="seg">${['hari','minggu','bulan'].map(p=>`<a class="${p==per&&!reportRange?'on':''}" onclick="choosePeriod('${p}')">${p}</a>`).join('')}</div>
  <div class="card report-search"><h4>Cari riwayat berdasarkan tanggal</h4><div class="date-fields"><label>Dari<input id="reportFrom" type="date" value="${reportFrom}"></label><label>Sampai<input id="reportTo" type="date" value="${reportTo}"></label></div>
  <div class="report-actions"><button class="pri" onclick="searchReport()">Cari tanggal</button><button onclick="clearReport()">Hapus filter</button></div>${reportError?`<p class="error">${esc(reportError)}</p>`:''}</div>
  <div class="grid"><div class="card"><small class="m">Pemasukan</small><h2>${rp(inc)}</h2></div><div class="card"><small class="m">Pengeluaran</small><h2>${rp(out)}</h2></div></div>
  <div class="card"><small class="m">Saldo bersih</small><h2 style="color:var(--g)">${rp(inc-out)}</h2></div>
  <h4>Pendapatan per penjaga</h4><div class="card report-search"><label>Filter nama penjaga<select id="reportStaff" onchange="chooseReportStaff(this.value)"><option value="">Semua penjaga</option>${staffNames.map(name=>`<option value="${esc(name)}" ${reportStaff==name?'selected':''}>${esc(name)}</option>`).join('')}</select></label></div>
  ${Object.entries(by).sort(([a],[b])=>a.localeCompare(b,'id')).map(([n,v])=>`<div class="card row"><span>${esc(n)}</span><b>${rp(v)}</b></div>`).join('')||'<p class="m">Tidak ada transaksi untuk penjaga ini</p>'}
  <h4>Pendapatan per shift</h4>${Object.entries(byShift).map(([n,v])=>`<div class="card row"><span>${esc(n)}</span><b>${rp(v)}</b></div>`).join('')||'<p class="m">-</p>'}
  <h4>Transaksi${reportStaff?` · ${esc(reportStaff)}`:''}</h4>${transactionList(visibleSessions)}`},
 katalog(){const unitsList=units.filter(u=>u.active),productsList=prods.filter(p=>p.active);
  return `<h4>Daftar unit PS</h4><div class="card"><input id="un" placeholder="Nama (TV 1)"><select id="ut"><option>PS3</option><option>PS4</option><option>PS5</option></select><input id="ur" type="number" placeholder="Tarif per jam"><label class="photo-upload">Foto unit (opsional, otomatis diperkecil)<input id="uiPhoto" type="file" accept="image/*"></label><button class="pri" onclick="addU()">Tambah unit</button></div>
  ${unitsList.map(u=>row(u,'unit')).join('')||'<p class="m">Belum ada unit PS</p>'}
  <h4>Daftar menu tambahan</h4><div class="card"><input id="pn" placeholder="Nama menu"><select id="pc">${categories.map(c=>`<option>${c}</option>`).join('')}</select><input id="pp" type="number" placeholder="Harga"><input id="ps" type="number" placeholder="Stok (kosong = tanpa batas)"><button class="pri" onclick="addP()">Tambah menu</button></div>
  ${productsList.map(p=>row(p,'product')).join('')||'<p class="m">Belum ada menu tambahan</p>'}`},
 biaya:ownerExpenseView,
 gaji:ownerPayrollView
};

async function searchReport(){
 reportFrom=$('#reportFrom').value;reportTo=$('#reportTo').value;reportError='';
 if(reportFrom&&reportTo&&reportFrom>reportTo){reportError='Tanggal awal harus sebelum atau sama dengan tanggal akhir.';render();return}
 if(!reportFrom&&!reportTo){clearReport();return}
 const start=reportFrom?new Date(`${reportFrom}T00:00:00`):null;
 const end=reportTo?new Date(`${reportTo}T00:00:00`):null;
 if(end)end.setDate(end.getDate()+1);
 const rows=[];let offset=0;
 while(true){
  let q=db.from('sessions').select().eq('status','done').order('started_at',{ascending:false}).order('id',{ascending:false});
  if(start)q=q.gte('started_at',start.toISOString());
  if(end)q=q.lt('started_at',end.toISOString());
  const{data,error}=await q.range(offset,offset+999);
  if(error){reportError=error.message;render();return}
  rows.push(...(data||[]));
  if(!data||data.length<1000)break;
  offset+=1000;
 }
 reportSessions=rows;reportRange={from:reportFrom,to:reportTo};per='custom';render();
}
function clearReport(){reportFrom='';reportTo='';reportError='';reportRange=null;reportSessions=[];render()}
async function deleteTransaction(id){
 if(!confirm('Hapus riwayat transaksi ini secara permanen? Pembayaran yang tercatat tidak dapat dipulihkan.'))return;
 const wasFiltered=!!reportRange,from=reportFrom,to=reportTo;
 const{data,error}=await db.from('sessions').delete().eq('id',id).eq('status','done').select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Transaksi tidak ditemukan atau tidak dapat dihapus.');return}
 reportSessions=reportSessions.filter(s=>s.id!=id);
 await refresh();
 if(wasFiltered){reportFrom=from;reportTo=to;await searchReport()}
}

async function addU(){
 const name=$('#un').value.trim(),rate=Number($('#ur').value);
 if(!name||!Number.isInteger(rate)||rate<=0){alert('Nama unit dan tarif per jam yang valid wajib diisi.');return}
 const unit={name,type:$('#ut').value,rate},photo=$('#uiPhoto').files[0];
 if(photo){try{unit.image_data=await resizeUnitPhoto(photo)}catch(error){alert(error.message);return}}
 const{error}=await db.from('units').insert(unit);
 if(error){alert(error.message);return}refresh()
}
async function addP(){
 const name=$('#pn').value.trim(),price=Number($('#pp').value),stockValue=$('#ps').value;
 const stock=stockValue===''?null:Number(stockValue);
 if(!name||!Number.isInteger(price)||price<=0||(stock!==null&&(!Number.isInteger(stock)||stock<0))){alert('Nama menu, harga, dan stok yang valid wajib diisi.');return}
 const{error}=await db.from('products').insert({name,category:$('#pc').value,price,stock});
 if(error){alert(error.message);return}refresh()
}
function editUnit(id){
 const u=units.find(x=>x.id==id);if(!u)return;
 const types=['PS3','PS4','PS5'];
 modal(`<h3>Edit unit PS</h3><input id="euName" value="${esc(u.name)}"><select id="euType">${types.map(t=>`<option ${t==u.type?'selected':''}>${t}</option>`).join('')}</select><input id="euRate" type="number" value="${u.rate}" placeholder="Tarif per jam"><img class="unit-photo-preview" src="${esc(u.image_data||'assets/three-game-cashier.png')}" alt="Foto unit saat ini"><label class="photo-upload">Ganti foto unit (otomatis diperkecil)<input id="euPhoto" type="file" accept="image/*"></label>${u.image_data?`<button onclick="clearUnitPhoto(${id})">Gunakan gambar bawaan</button>`:''}<button class="pri" onclick="saveUnit(${id})">Simpan perubahan</button>`);
}
async function saveUnit(id){
 const name=$('#euName').value.trim(),rate=Number($('#euRate').value);
 if(!name||!Number.isInteger(rate)||rate<=0){alert('Nama unit dan tarif per jam yang valid wajib diisi.');return}
 const update={name,type:$('#euType').value,rate},photo=$('#euPhoto').files[0];
 if(photo){try{update.image_data=await resizeUnitPhoto(photo)}catch(error){alert(error.message);return}}
 const{error}=await db.from('units').update(update).eq('id',id);
 if(error){alert(error.message);return}shut();refresh()
}
async function clearUnitPhoto(id){
 if(!confirm('Kembalikan unit ini ke gambar bawaan?'))return;
 const{error}=await db.from('units').update({image_data:null}).eq('id',id);
 if(error){alert(error.message);return}shut();refresh()
}
function editProduct(id){
 const p=prods.find(x=>x.id==id);if(!p)return;
 const menuCategories=[...new Set([...categories,p.category])];
 modal(`<h3>Edit menu tambahan</h3><input id="epName" value="${esc(p.name)}"><select id="epCategory">${menuCategories.map(c=>`<option ${c==p.category?'selected':''}>${esc(c)}</option>`).join('')}</select><input id="epPrice" type="number" value="${p.price}" placeholder="Harga"><input id="epStock" type="number" value="${p.stock??''}" placeholder="Stok (kosong = tanpa batas)"><button class="pri" onclick="saveProduct(${id})">Simpan perubahan</button>`);
}
async function saveProduct(id){
 const name=$('#epName').value.trim(),price=Number($('#epPrice').value),stockValue=$('#epStock').value;
 const stock=stockValue===''?null:Number(stockValue);
 if(!name||!Number.isInteger(price)||price<=0||(stock!==null&&(!Number.isInteger(stock)||stock<0))){alert('Nama menu, harga, dan stok yang valid wajib diisi.');return}
 const{error}=await db.from('products').update({name,category:$('#epCategory').value,price,stock}).eq('id',id);
 if(error){alert(error.message);return}shut();refresh()
}
function editExpense(id){
 const e=exps.find(x=>x.id==id);if(!e)return;
 if(e.payroll_payout_id){alert('Pengeluaran gaji dikelola melalui riwayat pembayaran dan tidak dapat diedit.');return}
 modal(`<h3>Edit pengeluaran</h3><input id="editExpenseName" value="${esc(e.category)}" placeholder="Nama pengeluaran"><input id="editExpenseNote" value="${esc(e.note||'')}" placeholder="Keterangan"><input id="editExpenseAmount" type="number" value="${e.amount}" placeholder="Jumlah"><button class="pri" onclick="saveExpense(${id})">Simpan perubahan</button>`);
}
async function saveExpense(id){
 if(exps.find(x=>x.id==id)?.payroll_payout_id){alert('Pengeluaran gaji dikelola melalui riwayat pembayaran dan tidak dapat diedit.');return}
 const category=$('#editExpenseName').value.trim(),note=$('#editExpenseNote').value.trim(),amount=Number($('#editExpenseAmount').value);
 if(!category||!Number.isInteger(amount)||amount<=0){alert('Nama pengeluaran dan jumlah yang valid wajib diisi.');return}
 const{data,error}=await db.from('expenses').update({category,note,amount}).eq('id',id).select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Pengeluaran tidak ditemukan atau tidak dapat diubah.');return}shut();refresh()
}
async function deleteExpense(id){
 if(exps.find(x=>x.id==id)?.payroll_payout_id){alert('Pengeluaran gaji dikelola melalui riwayat pembayaran dan tidak dapat dihapus.');return}
 if(!confirm('Hapus catatan pengeluaran ini secara permanen?'))return;
 const{data,error}=await db.from('expenses').delete().eq('id',id).select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Pengeluaran tidak ditemukan atau tidak dapat dihapus.');return}refresh()
}
async function del(t,id){if(confirm('Hapus dari katalog?')){const{error}=await db.from(t).update({active:false}).eq('id',id);if(error){alert(error.message);return}refresh()}}
boot('owner',[['laporan','📊','Laporan'],['kasir','🎮','Kasir'],['katalog','🗂','Katalog'],['biaya','💸','Biaya'],['gaji','💰','Gaji']],'laporan');
