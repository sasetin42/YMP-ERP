importScripts('https://www.gstatic.com/firebasejs/11.0.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.0.2/firebase-messaging-compat.js');

const firebaseConfig = {
  apiKey: "AIzaSyAnKJiOQP9MhVUxM5fQepPyxCe9PXsL508",
  authDomain: "ymp-erp.firebaseapp.com",
  projectId: "ymp-erp",
  storageBucket: "ymp-erp.firebasestorage.app",
  messagingSenderId: "440640372399",
  appId: "1:440640372399:web:3d0be3d3b4c63913eade5a"
};

try {
  firebase.initializeApp(firebaseConfig);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const notificationTitle = payload.notification?.title || payload.data?.title || 'Yamashita ERP Notification';
    const notificationOptions = {
      body: payload.notification?.body || payload.data?.body || 'You have a new update in your employee portal.',
      icon: payload.notification?.icon || payload.data?.icon || '/icon-192.png',
      badge: '/icon-192.png',
      data: {
        url: payload.data?.url || payload.data?.link || '/dashboard/employee-page'
      }
    };

    self.registration.showNotification(notificationTitle, notificationOptions);
  });
} catch (err) {
  console.error('[firebase-messaging-sw.js] Init error:', err);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const urlToOpen = event.notification.data?.url || '/dashboard/employee-page';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (let client of windowClients) {
        if (client.url.includes(urlToOpen) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
