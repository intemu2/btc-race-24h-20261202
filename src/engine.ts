// Algo DIP-RE 40/200 — port dari tools/grid24.py make_dip_re (Python,
// integer eksak) dengan dua penyesuaian yang dipaksakan harness asli:
//  1. sell_qty memakai CEILING division: floor($100*10^7//close) nilainya
//     selalu sedikit DI BAWAH $100 di close keputusan, dan harness menolak
//     partial sell di bawah min notional (sim/bars/engine.ts:1030).
//     Ceiling memberi qty terkecil yang nilainya >= $100.
//  2. Order yang ditolak harness (max_slippage / alasan lain) TIDAK boleh
//     membekukan bot: slice / exit hanya dihitung SETELAH fill terkonfirmasi
//     dari state bar berikutnya; bila tidak terisi, order dikirim ulang di
//     bar berikut (pola baseline ema-cross + repo race 4h / 30 Nov).
//  3. avgBuy dihitung dari notional yang terkonfirmasi terisi (bukan dari
//     state.positions.cost), persis seperti sim (cost += notional per fill).
// Semua aritmetika qty x harga memakai BigInt: qty ~1,7e6 x close ~6e9 =
// ~1e16 melebihi Number.MAX_SAFE_INTEGER. Riwayat closes tumbuh paling
// banyak sampai WINDOW_BARS entri (satu window penuh).
import {
  COOLDOWN_BARS,
  DIP_BPS,
  ENTRY_SLICES,
  EXIT_SLICES,
  FALLBACK_BAR,
  LOOKBACK,
  MAX_SLIP,
  MAX_TRIPS,
  MIN_NOTIONAL,
  PIECE_UNITS,
  SMA_BARS,
  SYMBOL,
  TP_BPS,
  VALUE_DIV,
  WINDOW_BARS,
} from './params.ts';
import type { BarsState, BuyInput, SellInput } from '../vendor/makefun-bars.ts';

export type Order = BuyInput | SellInput;

// State machine internal; hidup selama satu window (proses grader baru =
// state baru, jadi bot selalu dingin seperti di simulator).
const closes: bigint[] = [];
let phase: 'watch' | 'entering' | 'holding' | 'exiting' | 'done' = 'watch';
let entryStart = -1;
let slicesDone = 0;
let spentTotal = 0n; // notional entry yang terkonfirmasi terisi
let qtyFilled = 0n; // qty entry yang terkonfirmasi terisi
let avgBuy = 0n; // harga beli rata-rata (skala 1e5)
let exitSlicesDone = 0;
let trips = 0; // round trip yang sudah selesai penuh
let exitBar = -1000000000; // bar saat trip terakhir selesai
// Order yang sudah dikirim tapi belum terkonfirmasi dari state bar berikut.
let pendingBuy: { qtyBefore: bigint } | null = null;
let pendingSell: { qtyBefore: bigint; qty: bigint } | null = null;

function highOfLast(n: number): bigint {
  let h = 0n;
  const start = closes.length > n ? closes.length - n : 0;
  for (let i = start; i < closes.length; i++) {
    if (closes[i] > h) h = closes[i];
  }
  return h;
}

function aboveSma(): boolean {
  // Filter tren: close > SMA200; sebelum 200 bar, pass-through.
  if (closes.length < SMA_BARS) return true;
  let sum = 0n;
  for (let i = closes.length - SMA_BARS; i < closes.length; i++) {
    sum += closes[i];
  }
  return closes[closes.length - 1] * BigInt(SMA_BARS) > sum;
}

/** Satu keputusan per bar; mengembalikan paling banyak 1 order. */
export function decide(state: BarsState, idx: number): Order | null {
  const close = state.close(SYMBOL);
  if (close === null) return null;
  closes.push(close);
  const held = state.positions.get(SYMBOL);
  const qty = held === undefined ? 0n : held.qty;
  const cash = state.cash;

  // Rekonsiliasi: cocokkan order yang tertunda dengan state yang teramati.
  if (pendingBuy !== null) {
    if (qty > pendingBuy.qtyBefore) {
      slicesDone += 1;
      spentTotal += PIECE_UNITS;
      qtyFilled += qty - pendingBuy.qtyBefore;
    }
    // Bila qty tidak berubah, buy ditolak: slicesDone tetap, kirim ulang.
    pendingBuy = null;
  }
  if (pendingSell !== null) {
    if (qty <= pendingSell.qtyBefore - pendingSell.qty) {
      exitSlicesDone += 1;
    }
    // Bila qty tidak berkurang, sell ditolak: exitSlicesDone tetap.
    pendingSell = null;
  }

  // Trip selesai: posisi 0 setelah fase exit -> tutup trip, boleh masuk
  // lagi (cooldown 0 bar) sampai maks 2 trip; jatuh ke fase watch di
  // pemanggilan yang sama, persis seperti sim (re-entry bisa di bar ini).
  if (phase === 'exiting' && qty <= 0n) {
    trips += 1;
    exitBar = idx;
    exitSlicesDone = 0;
    if (trips >= MAX_TRIPS) {
      phase = 'done';
      return null;
    }
    phase = 'watch';
  }

  // Fase watch: tunggu dip 0,40% dari high 180 bar + close > SMA200,
  // atau fallback bar 1200 bila belum pernah masuk sama sekali.
  if (phase === 'watch') {
    const high = highOfLast(LOOKBACK);
    const dip = close * 10000n <= high * (10000n - BigInt(DIP_BPS));
    const fallback = trips === 0 && idx === FALLBACK_BAR;
    const coolOk = idx >= exitBar + COOLDOWN_BARS;
    if ((dip && aboveSma()) || fallback) {
      if (coolOk) {
        phase = 'entering';
        entryStart = idx;
        // Reset penghitung per-trip (bug: tanpa reset, slicesDone trip 1
        // (=5) membuat entering trip 2 langsung selesai tanpa beli).
        slicesDone = 0;
        spentTotal = 0n;
        qtyFilled = 0n;
        avgBuy = 0n;
        exitSlicesDone = 0;
      } else {
        return null;
      }
    } else {
      return null;
    }
  }

  // Fase entering: beli $1.000 dalam 5 slice $200, 1 slice/bar, retry
  // sampai bar entryStart+5 (persis SplitEntry di sim).
  if (phase === 'entering') {
    if (slicesDone >= ENTRY_SLICES || idx > entryStart + ENTRY_SLICES) {
      if (qty > 0n && qtyFilled > 0n) {
        phase = 'holding';
        avgBuy = (spentTotal * VALUE_DIV) / qtyFilled;
      } else {
        // Semua buy ditolak (tidak terjadi di sim, 0 rejected): kembali
        // mengawasi seperti sim, bukan membeku.
        phase = 'watch';
        return null;
      }
    } else {
      if (pendingBuy === null && cash >= PIECE_UNITS) {
        pendingBuy = { qtyBefore: qty };
        return { side: 'buy', symbol: SYMBOL, notional_quote_units: PIECE_UNITS, max_slippage_bps: MAX_SLIP };
      }
      return null;
    }
  }

  // Fase holding: TP dicek dulu, baru batas akhir window — bila TP kena di
  // 5 bar terakhir, keluar via TP (5 slice) sama seperti bar lainnya.
  if (phase === 'holding') {
    if (avgBuy > 0n && close * 10000n >= avgBuy * (10000n + BigInt(TP_BPS))) {
      phase = 'exiting';
    } else if (idx >= WINDOW_BARS - EXIT_SLICES) {
      phase = 'exiting';
    } else {
      return null;
    }
  }

  // Fase exiting: jual posisi dalam 5 slice sampai bar terakhir-1
  // (order di bar terakhir diabaikan sim/harness, auto-flatten yang urus).
  if (phase === 'exiting') {
    if (idx >= WINDOW_BARS - 1) return null;
    if (qty <= 0n) {
      // Seharusnya sudah ditutup di awal decide; pengaman saja.
      trips += 1;
      exitBar = idx;
      exitSlicesDone = 0;
      phase = trips >= MAX_TRIPS ? 'done' : 'watch';
      return null;
    }
    if (pendingSell !== null) return null;
    // 5 fill terkonfirmasi selalu menghabiskan posisi (slice terakhir
    // jual semua); bila slicesLeft habis tapi qty masih > 0 (tak terjadi
    // di sim), jual semua sisa sebagai pengaman, jangan tutup trip.
    const slicesLeft = Math.max(1, EXIT_SLICES - exitSlicesDone);
    const barsLeft = WINDOW_BARS - 1 - idx;
    const k = Math.min(slicesLeft, Math.max(1, barsLeft));
    let sellQty = (qty + BigInt(k) - 1n) / BigInt(k);
    // Ceiling: qty terkecil dengan value(qty, close) >= $100.
    const minQty = (MIN_NOTIONAL * VALUE_DIV + close - 1n) / close;
    if (sellQty < minQty) sellQty = minQty;
    if (sellQty >= qty) {
      pendingSell = { qtyBefore: qty, qty };
      return { side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIP };
    }
    pendingSell = { qtyBefore: qty, qty: sellQty };
    return { side: 'sell', symbol: SYMBOL, qty: sellQty, max_slippage_bps: MAX_SLIP };
  }

  return null;
}
