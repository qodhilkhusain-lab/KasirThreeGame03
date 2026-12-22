// Halaman OWNER: Laporan, Kasir, Katalog, Biaya
let reportRange=null,reportSessions=[],reportFrom='',reportTo='',reportError='',reportStaff='';
let expenseRange=null,expenseFrom='',expenseTo='',expenseError='';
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
function ownerSessionDetail(id){
 const s=sess.find(x=>x.id==id&&x.status=='open');if(!s){alert('Sesi aktif tidak ditemukan.');return}
 const payment=paymentState(s),orders=(s.items||[]).map(i=>`<li><span><b>${esc(i.name)} ×${Number(i.qty)||0}</b><small>${rp((Number(i.price)||0)*(Number(i.qty)||0))}</small></span></li>`).join('');
 modal(`<h3>Detail transaksi · ${esc(unitOf(s.unit_id).name)}</h3>
 <p class="m">${esc(s.staff_name||'Penjaga tidak dicatat')} · Shift ${esc(s.shift_name||'tidak dicatat')}</p>
 <div class="owner-live-time" data-live-session="${s.id}">${sessionTimeDisplayHtml(s)}<span class="tag ${timeUrgency(s)}" data-session-status>${timeStatus(s)}</span></div>
 <div class="payment-lines"><div><span>Rental</span><b>${rp(payment.rental)}</b></div><div><span>Menu</span><b>${rp(payment.menuTotal)}</b></div><div><span>Sudah dibayar</span><b>${rp(payment.rentalPaid+payment.menuPaid)}</b></div><div><span>Sisa tagihan</span><b>${rp(payment.due)}</b></div></div>
 <div class="transaction-details"><small>Mulai main: ${htmlText(new Date(s.started_at).toLocaleString('id-ID'))}</small><small>Selesai: ${s.ended_at?htmlText(new Date(s.ended_at).toLocaleString('id-ID')):'Belum tercatat'}</small></div>
 <button class="menu-drawer-trigger" onclick="openMenuDrawer()">Lihat menu dipesan</button>
 <section class="menu-panel owner-menu-panel"><div class="menu-panel-heading"><h4>Menu dipesan</h4><button class="menu-drawer-close" onclick="closeMenuDrawer()">Tutup</button></div>${orders?`<ul class="owner-menu-list">${orders}</ul>`:'<p class="m">Belum ada menu dipesan</p>'}</section>
 <button class="pri" onclick="shut()">Tutup</button>`);
 configureMenuPanel('.owner-menu-panel')
}
const ownerMonitorView=()=>{
 const active=units.filter(u=>u.active),cards=cashierUnitSessions(active);
 const occupied=active.filter(u=>sess.some(s=>s.unit_id==u.id&&s.status=='open')).length;
 return `<section class="monitor-header"><div><span class="eyebrow">PEMANTAUAN LANGSUNG</span><h2>Status penggunaan TV</h2><p class="m">Lihat unit yang sedang digunakan dan sisa waktunya.</p></div><div class="monitor-summary"><span><b>${occupied}</b><small>Dipakai</small></span><i></i><span><b>${active.length-occupied}</b><small>Tersedia</small></span></div></section>
  <div class="grid monitor-grid">${cards.map(({unit:u,session:s})=>{const urgency=s?timeUrgency(s):'';
   return `<article class="card monitor-card ${s?'monitor-active':'monitor-free'} ${urgency}" data-unit-id="${u.id}" ${s?`data-session-id="${s.id}" role="button" tabindex="0" aria-label="Lihat detail TV ${esc(u.name)}" onclick="ownerSessionDetail(${s.id})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();ownerSessionDetail(${s.id})}"`:''}><div class="monitor-top"><span class="monitor-indicator ${s?'in-use':''}"></span><span class="monitor-state">${s?'Sedang digunakan':'Tersedia'}</span><span class="tag unit-type">${esc(u.type)}</span></div><div class="monitor-unit-heading"><h3>${esc(u.name)}</h3><img class="unit-art" src="${htmlText(u.image_data||'assets/three-game-cashier.png')}" alt=""></div>${s?`${sessionTimeDisplayHtml(s)}<span class="tag ${urgency}" data-session-status>${timeStatus(s)}</span>`:'<p class="m monitor-hint">Belum ada sesi aktif</p>'}</article>`}).join('')||'<p class="m">Belum ada unit PS aktif di katalog.</p>'}</div>`;
};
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
 biaya:ownerExpenseView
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
 modal(`<h3>Edit pengeluaran</h3><input id="editExpenseName" value="${esc(e.category)}" placeholder="Nama pengeluaran"><input id="editExpenseNote" value="${esc(e.note||'')}" placeholder="Keterangan"><input id="editExpenseAmount" type="number" value="${e.amount}" placeholder="Jumlah"><button class="pri" onclick="saveExpense(${id})">Simpan perubahan</button>`);
}
async function saveExpense(id){
 const category=$('#editExpenseName').value.trim(),note=$('#editExpenseNote').value.trim(),amount=Number($('#editExpenseAmount').value);
 if(!category||!Number.isInteger(amount)||amount<=0){alert('Nama pengeluaran dan jumlah yang valid wajib diisi.');return}
 const{data,error}=await db.from('expenses').update({category,note,amount}).eq('id',id).select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Pengeluaran tidak ditemukan atau tidak dapat diubah.');return}shut();refresh()
}
async function deleteExpense(id){
 if(!confirm('Hapus catatan pengeluaran ini secara permanen?'))return;
 const{data,error}=await db.from('expenses').delete().eq('id',id).select('id').maybeSingle();
 if(error||!data){alert(error?.message||'Pengeluaran tidak ditemukan atau tidak dapat dihapus.');return}refresh()
}
async function del(t,id){if(confirm('Hapus dari katalog?')){const{error}=await db.from(t).update({active:false}).eq('id',id);if(error){alert(error.message);return}refresh()}}
boot('owner',[['laporan','📊','Laporan'],['kasir','🎮','Kasir'],['katalog','🗂','Katalog'],['biaya','💸','Biaya']],'laporan');
