importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyCeRyHjpQkX55kf5VmFaWv6z0z_OgtxY6M",
  authDomain: "pes-tournament-f834e.firebaseapp.com",
  projectId: "pes-tournament-f834e",
  storageBucket: "pes-tournament-f834e.firebasestorage.app",
  messagingSenderId: "772920598112",
  appId: "1:772920598112:web:15c4b410bd57e24cf5ed05"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage(function(payload) {
  const notificationTitle = payload.notification.title;
  const notificationOptions = {
    body: payload.notification.body,
    icon: '/logo192.png'
  };
  self.registration.showNotification(notificationTitle, notificationOptions);
});