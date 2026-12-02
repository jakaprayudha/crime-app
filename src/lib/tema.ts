/** Skrip sebelum paint (di <head>) agar tema pilihan pengguna terpasang tanpa kedipan. Pasangan: components/TombolTema.tsx */
export const SKRIP_TEMA = `try{var t=localStorage.getItem("tema");if(t==="gelap"||t==="terang")document.documentElement.dataset.tema=t}catch(e){}`;

/**
 * Khusus `next dev`: lepas service worker & hapus cache-nya sebelum hydration. Chunk dev tidak ber-hash,
 * jadi chunk yang dicache SW akan basi dan memicu "Cannot read properties of undefined (reading 'call')".
 * Muat ulang sekali jika ada SW yang baru dilepas.
 */
export const SKRIP_BERSIH_SW = `try{if("serviceWorker"in navigator)navigator.serviceWorker.getRegistrations().then(function(r){if(!r.length)return;Promise.all(r.map(function(x){return x.unregister()})).then(function(){return window.caches?caches.keys().then(function(k){return Promise.all(k.map(function(n){return caches.delete(n)}))}):0}).then(function(){if(!sessionStorage.getItem("sw-dibersihkan")){sessionStorage.setItem("sw-dibersihkan","1");location.reload()}})})}catch(e){}`;
