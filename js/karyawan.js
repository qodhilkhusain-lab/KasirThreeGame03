// Halaman KARYAWAN: Kasir, Riwayat pribadi, dan Biaya
function dailyHistoryView(){
 const today=sess.filter(s=>s.status=='done'&&s.staff_id==me.id&&inP(s.ended_at||s.started_at,'hari'));
 const shifts=new Map();
 today.forEach(s=>{
  const name=s.shift_name||'Shift tidak dicatat';
  if(!shifts.has(name))shifts.set(name,[]);
  shifts.get(name).push(s)
 });
 const total=today.reduce((sum,s)=>sum+tot(s),0);
 const date=new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 return `<section class="card"><span class="eyebrow">RIWAYAT HARIAN</span><h2>${htmlText(date)}</h2><p class="m">${today.length} transaksi · Total pemasukan ${rp(total)}</p></section>
 <h4>Rincian per shift</h4>${[...shifts].map(([name,rows])=>`<section class="card"><div class="row"><span><b>Shift ${htmlText(name)}</b><small class="m">${rows.length} transaksi</small></span><b>${rp(rows.reduce((sum,s)=>sum+tot(s),0))}</b></div>${list(rows)}</section>`).join('')||'<p class="m">Belum ada transaksi hari ini</p>'}`;
}
const V={
 kasir:kasirView,
 riwayat:dailyHistoryView,
 biaya:biayaView
};
boot('employee',[['kasir','🎮','Kasir'],['riwayat','🧾','Riwayat'],['biaya','💸','Biaya']],'kasir');
