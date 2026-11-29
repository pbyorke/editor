// Starts Firebase. On localhost it talks to the emulators on this computer.
import { firebaseConfig } from './firebase-config.js';

const VERSION = '13.4.0';
const sdk = part => import(`https://www.gstatic.com/firebasejs/${VERSION}/firebase-${part}.js`);

export const isLocal = () => ['localhost', '127.0.0.1'].includes(location.hostname);

/** name keeps the editor and manager sign-ins apart: 'editor' or 'manager'. */
export async function startFirebase(name) {
  const local = isLocal();
  const config = local
    ? { projectId: 'demo-editor', apiKey: 'demo-key', authDomain: 'demo-editor.firebaseapp.com' }
    : firebaseConfig;
  if (!config) throw new Error('The app is not set up yet.');
  const [{ initializeApp }, authFns, fs] = await Promise.all([sdk('app'), sdk('auth'), sdk('firestore')]);
  const app = initializeApp(config, name);
  const auth = authFns.getAuth(app);
  const db = fs.getFirestore(app);
  if (local) {
    authFns.connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    fs.connectFirestoreEmulator(db, 'localhost', 8080);
  }
  return { auth, db, fs, authFns };
}
