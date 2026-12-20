// Halaman KARYAWAN: Kasir, Riwayat pribadi, dan Biaya
const V={
 kasir:kasirView,
 riwayat:()=>list(sess.filter(s=>s.status=='done'&&s.staff_id==me.id&&inP(s.started_at,'hari'))),
 biaya:biayaView
};
boot('employee',[['kasir','🎮','Kasir'],['riwayat','🧾','Riwayat'],['biaya','💸','Biaya']],'kasir');
