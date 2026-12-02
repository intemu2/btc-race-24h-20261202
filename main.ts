// Titik masuk bot: penghubung antara harness replay dan strategi.
// File ini tidak menyimpan state, tidak menghitung sinyal, dan tidak
// melakukan apa pun selain meneruskan tiap batch bar ke engine lalu
// mengembalikan order yang diputuskan engine. Semua aturan trading
// (kapan masuk, kapan keluar, berapa slice) hidup di src/engine.ts,
// sehingga dua replay atas bar yang sama selalu menghasilkan jawaban
// yang sama: tidak ada jam, tidak ada random, tidak ada I/O.

import { decide } from "./src/engine.ts";
import { runBars } from "./vendor/makefun-bars.ts";

// Ubah satu batch bar menjadi daftar order untuk batch itu.
// Selama pemanasan (warmingUp) belum ada keputusan: jawab kosong.
// Untuk tiap bar, minta satu keputusan dari engine dengan nomor bar
// global (batch.seq + posisi di dalam batch); keputusan yang bukan
// null dikumpulkan, sisanya dilewati.
function collectBatchOrders(state, batch) {
  if (state.warmingUp) {
    return [];
  }
  const orders = [];
  for (let i = 0; i < batch.bars.length; i += 1) {
    const order = decide(state, batch.seq + i);
    if (order !== null) {
      orders.push(order);
    }
  }
  return orders;
}

await runBars({
  onBatch: collectBatchOrders,
});
