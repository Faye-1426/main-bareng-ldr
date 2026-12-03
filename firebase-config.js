// Config Firebase (Project settings → Your apps → Web app). Cukup objeknya saja:
// Firebase dimuat dari CDN oleh js/net.js, jangan tambahkan import/initializeApp di sini.
// Selama databaseURL kosong, game berjalan dalam "mode uji lokal" (antar-tab di browser yang sama).
export const firebaseConfig = {
  apiKey: "AIzaSyDSRHksuIHeq33FhPcRuYDjqkuPJUTB9KM",
  authDomain: "main-bareng-ldr.firebaseapp.com",
  databaseURL: "https://main-bareng-ldr-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "main-bareng-ldr",
  storageBucket: "main-bareng-ldr.firebasestorage.app",
  messagingSenderId: "867241550072",
  appId: "1:867241550072:web:2beccf42fcbb5995e1db0d"
};
