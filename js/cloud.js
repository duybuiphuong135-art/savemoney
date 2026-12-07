(function (root) {
  'use strict';

  let auth = null;
  let db = null;
  let configured = false;
  let unsubscribeDoc = null;
  let syncDebounceTimer = null;
  let currentUser = null;

  function isValidConfig(cfg) {
    return Boolean(
      cfg &&
      typeof cfg.apiKey === 'string' &&
      cfg.apiKey.trim().length > 10 &&
      typeof cfg.projectId === 'string' &&
      cfg.projectId.trim().length > 2 &&
      typeof cfg.authDomain === 'string' &&
      cfg.authDomain.trim().length > 4
    );
  }

  function translateAuthError(err) {
    const code = (err && err.code) || '';
    const map = {
      'auth/email-already-in-use': 'Email này đã được đăng ký. Vui lòng chuyển sang tab Đăng nhập.',
      'auth/invalid-email': 'Địa chỉ email không hợp lệ.',
      'auth/weak-password': 'Mật khẩu quá yếu — vui lòng nhập ít nhất 6 ký tự.',
      'auth/user-not-found': 'Không tìm thấy tài khoản với email này.',
      'auth/wrong-password': 'Mật khẩu không chính xác.',
      'auth/invalid-credential': 'Email hoặc mật khẩu không chính xác.',
      'auth/too-many-requests': 'Bạn thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.',
      'auth/popup-closed-by-user': 'Bạn đã đóng cửa sổ đăng nhập Google.',
      'auth/unauthorized-domain': 'Tên miền này chưa được thêm vào Authorized Domains trong Firebase Console.',
      'auth/network-request-failed': 'Lỗi kết nối mạng. Vui lòng kiểm tra Internet.'
    };
    return map[code] || (err && err.message) || 'Đã xảy ra lỗi xác thực. Vui lòng thử lại.';
  }

  function initCloud(callbacks) {
    const cbs = callbacks || {};
    const cfg = root.SAVESMART_FIREBASE_CONFIG;

    if (!isValidConfig(cfg) || typeof root.firebase === 'undefined') {
      configured = false;
      if (typeof cbs.onConfigStatus === 'function') cbs.onConfigStatus(false);
      return false;
    }

    try {
      if (!root.firebase.apps.length) {
        root.firebase.initializeApp(cfg);
      }
      auth = root.firebase.auth();
      db = root.firebase.firestore();
      configured = true;

      if (typeof cbs.onConfigStatus === 'function') cbs.onConfigStatus(true);

      auth.onAuthStateChanged((user) => {
        currentUser = user || null;
        stopRealtimeSync();
        if (typeof cbs.onAuthChange === 'function') {
          cbs.onAuthChange(currentUser);
        }
      });

      return true;
    } catch (err) {
      configured = false;
      if (typeof cbs.onConfigStatus === 'function') cbs.onConfigStatus(false);
      return false;
    }
  }

  function isConfigured() {
    return configured;
  }

  function getCurrentUser() {
    return currentUser;
  }

  function getUserDocRef(uid) {
    if (!db || !uid) return null;
    return db.collection('users').doc(uid).collection('appData').doc('state');
  }

  async function signUpWithEmail(email, password, displayName) {
    if (!configured || !auth) throw new Error('Chưa cấu hình Firebase Cloud.');
    try {
      const cred = await auth.createUserWithEmailAndPassword(email.trim(), password);
      if (displayName && cred.user && typeof cred.user.updateProfile === 'function') {
        await cred.user.updateProfile({ displayName: displayName.trim() });
      }
      return cred.user;
    } catch (err) {
      throw new Error(translateAuthError(err));
    }
  }

  async function signInWithEmail(email, password) {
    if (!configured || !auth) throw new Error('Chưa cấu hình Firebase Cloud.');
    try {
      const cred = await auth.signInWithEmailAndPassword(email.trim(), password);
      return cred.user;
    } catch (err) {
      throw new Error(translateAuthError(err));
    }
  }

  async function signInWithGoogle() {
    if (!configured || !auth) throw new Error('Chưa cấu hình Firebase Cloud.');
    try {
      const provider = new root.firebase.auth.GoogleAuthProvider();
      const cred = await auth.signInWithPopup(provider);
      return cred.user;
    } catch (err) {
      throw new Error(translateAuthError(err));
    }
  }

  async function resetPassword(email) {
    if (!configured || !auth) throw new Error('Chưa cấu hình Firebase Cloud.');
    try {
      await auth.sendPasswordResetEmail(email.trim());
    } catch (err) {
      throw new Error(translateAuthError(err));
    }
  }

  async function signOut() {
    stopRealtimeSync();
    if (!configured || !auth) return;
    await auth.signOut();
  }

  async function pullStateFromCloud(uid) {
    const ref = getUserDocRef(uid || (currentUser && currentUser.uid));
    if (!ref) return null;
    const snap = await ref.get();
    if (!snap.exists) return null;
    return snap.data();
  }

  async function pushStateToCloud(stateObj, uid) {
    const targetUid = uid || (currentUser && currentUser.uid);
    const ref = getUserDocRef(targetUid);
    if (!ref) return false;

    const payload = {
      version: 2,
      isDemo: false,
      activeGoalId: stateObj.activeGoalId,
      theme: stateObj.theme || 'light',
      goals: Array.isArray(stateObj.goals) ? stateObj.goals : [],
      entries: Array.isArray(stateObj.entries) ? stateObj.entries : [],
      updatedAt: Date.now()
    };

    await ref.set(payload, { merge: false });
    return true;
  }

  function schedulePushState(stateObj, onSyncState) {
    if (!configured || !currentUser) return;
    clearTimeout(syncDebounceTimer);
    if (typeof onSyncState === 'function') onSyncState('syncing');
    syncDebounceTimer = setTimeout(async () => {
      try {
        await pushStateToCloud(stateObj);
        if (typeof onSyncState === 'function') onSyncState('synced');
      } catch (err) {
        if (typeof onSyncState === 'function') onSyncState('error');
      }
    }, 450);
  }

  function startRealtimeSync(uid, onRemoteUpdate) {
    stopRealtimeSync();
    const ref = getUserDocRef(uid);
    if (!ref) return;
    unsubscribeDoc = ref.onSnapshot(
      (snap) => {
        if (snap.exists && !snap.metadata.hasPendingWrites) {
          if (typeof onRemoteUpdate === 'function') {
            onRemoteUpdate(snap.data());
          }
        }
      },
      () => {
        // Ignore transient offline snapshot errors
      }
    );
  }

  function stopRealtimeSync() {
    clearTimeout(syncDebounceTimer);
    if (typeof unsubscribeDoc === 'function') {
      unsubscribeDoc();
      unsubscribeDoc = null;
    }
  }

  root.SaveSmartCloud = {
    initCloud,
    isConfigured,
    getCurrentUser,
    signUpWithEmail,
    signInWithEmail,
    signInWithGoogle,
    resetPassword,
    signOut,
    pullStateFromCloud,
    pushStateToCloud,
    schedulePushState,
    startRealtimeSync,
    stopRealtimeSync
  };
})(window);
