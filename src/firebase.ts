import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { initializeFirestore, collection, doc, setDoc, addDoc, getDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, limit, getDocFromServer, increment, where, getDocs, deleteField, arrayUnion } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCK8yqjpDPz1J-yRusOWTNOy9Ve9NFj8uI",
  authDomain: "wasechat-c6d1f.firebaseapp.com",
  databaseURL: "https://wasechat-c6d1f-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "wasechat-c6d1f",
  storageBucket: "wasechat-c6d1f.firebasestorage.app",
  messagingSenderId: "492649860873",
  appId: "1:492649860873:web:9ff9ff0b50d6f5365e8dd8",
  measurementId: "G-DFN78CVS74"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true
});

// Verify connection dynamically on boot as required by guidelines
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn("Firestore client is currently operating in offline-cached mode.");
    }
  }
}
testConnection();

// Helper functions that the UI relies on
export const fb = {
  auth,
  db,
  col: collection,
  doc,
  setDoc,
  addDoc,
  getDoc,
  upd: updateDoc,
  del: deleteDoc,
  onSnap: onSnapshot,
  signAnon: signInAnonymously,
  onAuth: onAuthStateChanged,
  query,
  orderBy,
  limit,
  increment,
  where,
  getDocs,
  arrayUnion,
  delField: deleteField
};
