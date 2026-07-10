import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getMessaging } from "firebase/messaging";

const firebaseConfig = {
  apiKey: "AIzaSyCeRyHjpQkX55kf5VmFaWv6z0z_OgtxY6M",
  authDomain: "pes-tournament-f834e.firebaseapp.com",
  projectId: "pes-tournament-f834e",
  storageBucket: "pes-tournament-f834e.firebasestorage.app",
  messagingSenderId: "772920598112",
  appId: "1:772920598112:web:15c4b410bd57e24cf5ed05",
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const provider = new GoogleAuthProvider();
export const messaging = getMessaging(app); // تفعيل الإشعارات