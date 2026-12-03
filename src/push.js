// Push-Anruf einschalten: Erlaubnis holen, Adresse bei Firebase abholen und für den PC ablegen.
// Auf dem iPhone geht das nur, wenn die App zum Home-Bildschirm hinzugefügt wurde (iOS 16.4 oder neuer).
import { firebaseConfig } from './firebase-config.js';

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function enablePush({ app, cloud }) {
  if (!pushSupported()) throw new Error('Hier gehen keine Benachrichtigungen. Am iPhone: App erst zum Home-Bildschirm hinzufügen.');
  if (!firebaseConfig.vapidKey) throw new Error('Der Web-Push-Schlüssel fehlt noch (vapidKey in firebase-config.js).');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Benachrichtigungen sind nicht erlaubt.');
  const registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}firebase-messaging-sw.js`);
  await navigator.serviceWorker.ready;
  const { getMessaging, getToken } = await import('firebase/messaging');
  const token = await getToken(getMessaging(app), { vapidKey: firebaseConfig.vapidKey, serviceWorkerRegistration: registration });
  if (!token) throw new Error('Firebase hat keine Adresse für dieses Gerät geliefert.');
  await cloud.saveDevice(token);
  return token;
}
