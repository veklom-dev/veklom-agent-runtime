import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp,
  collection,
  getDocs,
  query,
  where,
  limit,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  AutonomyConfig,
  RuntimePolicy,
  RuntimeWorker,
  ChainedLedgerRecord,
  RuntimeIncident,
} from './types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

// ---- Blueprint-synchronized persistence helpers ----

function safeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64) || 'doc_default';
}

export async function saveSettingsToCloud(uid: string, config: AutonomyConfig): Promise<void> {
  const path = `users/${uid}/settings/runtime`;
  try {
    const ref = doc(db, 'users', uid, 'settings', 'runtime');
    const snap = await getDoc(ref);
    const mutable = {
      autonomyEnabled: Boolean(config.autonomyEnabled),
      autonomyMode: config.autonomyMode,
      heartbeatIntervalSec: Math.max(5, Math.min(3600, Math.round(config.heartbeatIntervalSec))),
      webhookUrl: (config.webhookUrl || '').slice(0, 500),
      calbEnabled: Boolean(config.calbEnabled),
      deferrableEnabled: Boolean(config.deferrableEnabled),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, mutable);
    } else {
      await setDoc(ref, {
        ...mutable,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveContactToCloud(
  uid: string,
  contact: { name: string; contact: string; type: 'email' | 'sms' | 'slack' }
): Promise<void> {
  const path = `users/${uid}/private/contact`;
  try {
    const ref = doc(db, 'users', uid, 'private', 'contact');
    const snap = await getDoc(ref);
    const mutable = {
      name: contact.name.slice(0, 100) || 'Operator',
      contact: contact.contact.slice(0, 200) || 'unassigned',
      channelType: contact.type,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, mutable);
    } else {
      await setDoc(ref, {
        ...mutable,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function savePolicyToCloud(uid: string, policy: RuntimePolicy): Promise<void> {
  const docId = safeDocId(policy.policyId);
  const path = `users/${uid}/policies/${docId}`;
  try {
    const ref = doc(db, 'users', uid, 'policies', docId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, unknown> = {
        name: policy.name.slice(0, 100),
        metricName: policy.metricName.slice(0, 100),
        triggerState: policy.triggerState,
        actionType: policy.actionType,
        cooldownSeconds: Math.max(5, Math.min(86400, Number(policy.cooldownSeconds || 30))),
        enabled: Boolean(policy.enabled),
        updatedAt: serverTimestamp(),
      };
      if (policy.targetWorkerId) {
        updatePayload.targetWorkerId = safeDocId(policy.targetWorkerId);
      }
      await updateDoc(ref, updatePayload);
    } else {
      const payload: Record<string, unknown> = {
        policyId: docId,
        name: policy.name.slice(0, 100),
        metricName: policy.metricName.slice(0, 100),
        triggerState: policy.triggerState,
        actionType: policy.actionType,
        cooldownSeconds: Math.max(5, Math.min(86400, Number(policy.cooldownSeconds || 30))),
        enabled: Boolean(policy.enabled),
        triggerCount: Math.max(0, Number(policy.triggerCount || 0)),
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (policy.targetWorkerId) {
        payload.targetWorkerId = safeDocId(policy.targetWorkerId);
      }
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveWorkerToCloud(uid: string, worker: RuntimeWorker): Promise<void> {
  const docId = safeDocId(worker.workerId);
  const path = `users/${uid}/workers/${docId}`;
  try {
    const ref = doc(db, 'users', uid, 'workers', docId);
    const snap = await getDoc(ref);
    const mutable = {
      name: worker.name.slice(0, 100),
      role: worker.role,
      status: worker.status,
      currentTask: worker.currentTask.slice(0, 240),
      progress: Math.max(0, Math.min(100, Number(worker.progress || 0))),
      energyUsedMj: Math.max(0, Number(worker.energyUsedMj || 0)),
      costUsd: Math.max(0, Number(worker.costUsd || 0)),
      lastHeartbeatIso: worker.lastHeartbeatIso.slice(0, 40),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, mutable);
    } else {
      await setDoc(ref, {
        workerId: docId,
        ...mutable,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveLedgerEntryToCloud(uid: string, entry: ChainedLedgerRecord): Promise<void> {
  const docId = safeDocId(`seq_${entry.sequence}_${entry.entryHash.slice(0, 8)}`);
  const path = `users/${uid}/ledger/${docId}`;
  try {
    const ref = doc(db, 'users', uid, 'ledger', docId);
    const snap = await getDoc(ref);
    if (snap.exists()) return; // Ledger is strictly append-only
    await setDoc(ref, {
      sequence: entry.sequence,
      eventType: entry.eventType,
      agentId: entry.agentId.slice(0, 64),
      action: entry.action.slice(0, 200),
      memo: entry.memo.slice(0, 1000),
      prevHash: entry.prevHash.slice(0, 64),
      entryHash: entry.entryHash,
      ownerId: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveIncidentToCloud(uid: string, incident: RuntimeIncident): Promise<void> {
  const docId = safeDocId(incident.incidentId);
  const path = `users/${uid}/incidents/${docId}`;
  try {
    const ref = doc(db, 'users', uid, 'incidents', docId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      if (snap.data().status === 'resolved') return; // Terminal state locked
      const patch: Record<string, unknown> = {
        status: incident.status,
        updatedAt: serverTimestamp(),
      };
      if (incident.aiDiagnosis) patch.aiDiagnosis = incident.aiDiagnosis.slice(0, 2000);
      if (incident.autoActionTaken) patch.autoActionTaken = incident.autoActionTaken.slice(0, 300);
      await updateDoc(ref, patch);
    } else {
      const payload: Record<string, unknown> = {
        incidentId: docId,
        metricName: incident.metricName.slice(0, 100),
        severity: incident.severity,
        status: incident.status,
        fStat: Math.max(0, Number(incident.fStat || 0)),
        fCritical: Math.max(0.001, Number(incident.fCritical || 1)),
        pValue: Math.max(0, Math.min(1, Number(incident.pValue || 0))),
        description: incident.description.slice(0, 600),
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (incident.aiDiagnosis) payload.aiDiagnosis = incident.aiDiagnosis.slice(0, 2000);
      if (incident.autoActionTaken) payload.autoActionTaken = incident.autoActionTaken.slice(0, 300);
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudCounts(uid: string): Promise<{ policies: number; workers: number; ledger: number }> {
  const policyPath = `users/${uid}/policies`;
  const workerPath = `users/${uid}/workers`;
  const ledgerPath = `users/${uid}/ledger`;
  try {
    const [pSnap, wSnap, lSnap] = await Promise.all([
      getDocs(query(collection(db, policyPath), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, workerPath), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, ledgerPath), where('ownerId', '==', uid), limit(50))),
    ]);
    return { policies: pSnap.size, workers: wSnap.size, ledger: lSnap.size };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, policyPath);
  }
}

export async function loadCloudState(uid: string): Promise<{
  config?: Partial<AutonomyConfig>;
  contact?: { name: string; contact: string; type: 'email' | 'sms' | 'slack' };
  policies: RuntimePolicy[];
  workers: RuntimeWorker[];
}> {
  const policyPath = `users/${uid}/policies`;
  const workerPath = `users/${uid}/workers`;
  try {
    const [settingsSnap, contactSnap, policiesSnap, workersSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid, 'settings', 'runtime')),
      getDoc(doc(db, 'users', uid, 'private', 'contact')),
      getDocs(query(collection(db, policyPath), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, workerPath), where('ownerId', '==', uid), limit(50))),
    ]);

    const config = settingsSnap.exists()
      ? {
          autonomyEnabled: Boolean(settingsSnap.data().autonomyEnabled),
          autonomyMode: settingsSnap.data().autonomyMode,
          heartbeatIntervalSec: Number(settingsSnap.data().heartbeatIntervalSec || 10),
          webhookUrl: String(settingsSnap.data().webhookUrl || ''),
          calbEnabled: Boolean(settingsSnap.data().calbEnabled),
          deferrableEnabled: Boolean(settingsSnap.data().deferrableEnabled),
        }
      : undefined;

    const contact = contactSnap.exists()
      ? {
          name: String(contactSnap.data().name || 'Factory Operator'),
          contact: String(contactSnap.data().contact || ''),
          type: (contactSnap.data().channelType || 'email') as 'email' | 'sms' | 'slack',
        }
      : undefined;

    const policies: RuntimePolicy[] = policiesSnap.docs.map((d) => {
      const data = d.data();
      return {
        policyId: String(data.policyId || d.id),
        name: String(data.name || ''),
        metricName: String(data.metricName || '*'),
        triggerState: data.triggerState,
        actionType: data.actionType,
        targetWorkerId: data.targetWorkerId ? String(data.targetWorkerId) : undefined,
        cooldownSeconds: Number(data.cooldownSeconds || 30),
        enabled: Boolean(data.enabled),
        triggerCount: Number(data.triggerCount || 0),
      };
    });

    const workers: RuntimeWorker[] = workersSnap.docs.map((d) => {
      const data = d.data();
      return {
        workerId: String(data.workerId || d.id),
        name: String(data.name || d.id),
        role: data.role,
        status: data.status,
        currentTask: String(data.currentTask || ''),
        progress: Number(data.progress || 0),
        energyUsedMj: Number(data.energyUsedMj || 0),
        costUsd: Number(data.costUsd || 0),
        lastHeartbeatIso: String(data.lastHeartbeatIso || new Date().toISOString()),
        heartbeatCount: 1,
        pausedByAutonomy: data.status === 'paused',
      };
    });

    return { config, contact, policies, workers };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}
