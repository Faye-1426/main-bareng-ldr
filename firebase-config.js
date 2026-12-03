// Tempel config Firebase kamu di sini (Project settings → Your apps → Web app → SDK setup and configuration).
// Pastikan ada "databaseURL" (muncul setelah Realtime Database dibuat).
// Selama databaseURL masih kosong, game berjalan dalam "mode uji lokal":
// room hanya tersambung antar-tab di browser yang sama (berguna untuk mencoba).
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDSRHksuIHeq33FhPcRuYDjqkuPJUTB9KM",
  authDomain: "main-bareng-ldr.firebaseapp.com",
  databaseURL: "https://main-bareng-ldr-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "main-bareng-ldr",
  storageBucket: "main-bareng-ldr.firebasestorage.app",
  messagingSenderId: "867241550072",
  appId: "1:867241550072:web:2beccf42fcbb5995e1db0d"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
