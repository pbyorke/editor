// Gets this device into the app. If Firebase no longer knows the saved anonymous
// sign-in, it is replaced; the editor's link says who they are, so nothing is lost.
const DEAD = ['auth/invalid-refresh-token', 'auth/user-token-expired', 'auth/user-not-found', 'auth/user-disabled'];

async function isDead(user) {
  try {
    await user.getIdToken(true);
    return false;
  } catch (error) {
    return DEAD.includes(error.code);
  }
}

export async function joinAsEditor({ auth, signInAnonymously, signOut, join }) {
  if (!auth.currentUser) await signInAnonymously();
  const saved = auth.currentUser;
  try {
    return await join(saved.uid);
  } catch (error) {
    if (error.code === 'bad-link' || !(await isDead(saved))) throw error;
    await signOut();
    await signInAnonymously();
    return join(auth.currentUser.uid);
  }
}
