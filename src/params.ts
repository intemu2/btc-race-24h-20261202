// Konstanta Algo DIP-RE 30/150 (dip-entry + re-entry berfilter tren).
// Beli $1.000 dalam 5 slice $200 begitu close turun 0,30% dari high 180 bar
// terakhir DAN close di atas SMA200 (filter tren; sebelum 200 bar,
// pass-through), lalu pegang sampai close naik 1,50% dari harga beli
// rata-rata, keluar dalam 5 slice. Setelah exit penuh, boleh masuk lagi
// di dip berikutnya (cooldown 0 bar), maks 2 round trip per window.
// Fallback bar 1200 hanya bila belum pernah masuk sama sekali.
// VARIAN ROBUST: dipilih Firt 2 Des 06:52 WIB atas pemenang dev +$41,57
// (D=0,40%/T=2,00%, gagal uji mandiri S1b -$2,57). Varian ini dev +$27,55,
// 20 trade, DD 1,40%, lolos uji mandiri: S1a +$27,55 / S1b +$5,41 /
// rolling 720-bar 7/7 positif (median +$27,55). Grid ronde 2 baris #9.
// Semua nilai uang dalam quote units protokol (1 USDC = 1_000_000 units);
// harga close dalam skala 1e5; qty dalam 1e-8 BTC.
export const SYMBOL = 'CBBTC';
export const LOOKBACK = 180; // bar untuk high dip
export const DIP_BPS = 30; // trigger: close <= high * (1 - 30bps)
export const SMA_BARS = 200; // filter tren: close > SMA200
export const TP_BPS = 150; // keluar: close >= avgBuy * (1 + 150bps)
export const ENTRY_SLICES = 5; // jumlah slice entry
export const PIECE_UNITS = 200_000_000n; // $200 per slice
export const EXIT_SLICES = 5; // jumlah slice keluar
export const FALLBACK_BAR = 1200; // beli paksa bila belum pernah masuk
export const COOLDOWN_BARS = 0; // jeda bar sebelum re-entry
export const MAX_TRIPS = 2; // maks round trip per window
export const WINDOW_BARS = 1440; // panjang window dev maupun race
export const MAX_SLIP = 100; // max_slippage_bps tiap order (sama seperti sim)
export const MIN_NOTIONAL = 100_000_000n; // buy minimum $100 (aturan kompetisi)
export const VALUE_DIV = 10_000_000n; // value(qty, price) = qty * price / VALUE_DIV
