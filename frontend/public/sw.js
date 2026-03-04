const CACHE_VERSION = 'v2.0.0'; // 🔴 INCREMENT THIS FOR EVERY DEPLOY
const CACHE_NAME = `onetap-${CACHE_VERSION}`;

// Only cache essential offline files
const urlsToCache = [
  '/offline.html',
  '/icons/web-app-manifest-192x192.png',
  '/icons/web-app-manifest-512x512.png',
  '/icons/favicon-96x96.png'
];

// Install event - cache essential files only
self.addEventListener('install', (event) => {
  console.log(`⚡ Service Worker ${CACHE_VERSION}: Installing...`);
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('⚡ Service Worker: Caching offline files');
        return cache.addAll(urlsToCache);
      })
      .then(() => {
        console.log('⚡ Service Worker: Skip waiting, activate immediately');
        return self.skipWaiting();
      })
  );
});

// Activate event - delete ALL old caches immediately
self.addEventListener('activate', (event) => {
  console.log(`⚡ Service Worker ${CACHE_VERSION}: Activating...`);
  
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== CACHE_NAME) {
              console.log('⚡ Service Worker: Deleting old cache:', cacheName);
              return caches.delete(cacheName);
            }
          })
        );
      })
      .then(() => {
        console.log('⚡ Service Worker: Taking control of all clients');
        return self.clients.claim();
      })
  );
});

// Fetch event - NETWORK FIRST STRATEGY
self.addEventListener('fetch', (event) => {
  // Skip non-GET requests
  if (event.request.method !== 'GET') return;
  
  // Skip API requests - always go to network
  if (event.request.url.includes('/api/')) return;
  
  // Skip chrome-extension and other non-http requests
  if (!event.request.url.startsWith('http')) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        return caches.match(event.request)
          .then((cachedResponse) => {
            if (cachedResponse) {
              return cachedResponse;
            }
            
            if (event.request.mode === 'navigate') {
              return caches.match('/offline.html');
            }
            
            return new Response('Offline', { status: 503, statusText: 'Offline' });
          });
      })
  );
});

// Listen for messages from the app
self.addEventListener('message', (event) => {
  console.log('⚡ Service Worker: Received message:', event.data);
  
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
  
  if (event.data === 'clearCache') {
    caches.keys().then((names) => {
      names.forEach((name) => caches.delete(name));
    });
  }
});

// Handle push notifications
self.addEventListener('push', (event) => {
  const options = {
    body: event.data ? event.data.text() : 'New notification from OneTap',
    icon: '/icons/web-app-manifest-192x192.png',
    badge: '/icons/favicon-96x96.png',
    vibrate: [100, 50, 100],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: 1
    }
  };
  
  event.waitUntil(
    self.registration.showNotification('OneTap', options)
  );
});

// Handle notification clicks
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.openWindow('/')
  );
});

console.log(`⚡ Service Worker ${CACHE_VERSION} loaded`);
