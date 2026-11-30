
import { getDb } from '@/lib/firebase/config';
import {
  collection,
  doc,
  addDoc,
  getDoc,
  setDoc,
  deleteDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type WriteBatch,
  deleteField
} from 'firebase/firestore';
import { errorEmitter } from '@/lib/firebase/error-emitter';
import { sanitizeData } from './firestore-sanitize';
import { FirestorePermissionError } from '@/lib/firebase/errors';



// Reusable function to add a document (can be used within a batch)
export const addDocument = async (collectionName: string, data: DocumentData, batch?: WriteBatch) => {
  const db = getDb();
  const { id, ...dataWithoutId } = data;
  const sanitizedData = sanitizeData(dataWithoutId);
  const collRef = collection(db, collectionName);

  if (batch) {
    const newDocRef = doc(collRef);
    batch.set(newDocRef, sanitizedData);
    return newDocRef;
  } else {
    return addDoc(collRef, sanitizedData)
      .catch(async (serverError) => {
        const permissionError = new FirestorePermissionError({
          path: collRef.path,
          operation: 'create',
          requestResourceData: sanitizedData,
        });
        errorEmitter.emit('permission-error', permissionError);
        // We still throw the original error for other potential consumers
        throw serverError;
      });
  }
};

// Reusable function to set a document with a specific ID (can be used within a batch)
export const setDocument = async (collectionName: string, id: string, data: DocumentData, batch?: WriteBatch) => {
  const db = getDb();
  const docRef = doc(db, collectionName, id);
  const sanitizedData = sanitizeData(data);
  if (batch) {
    batch.set(docRef, sanitizedData);
    return;
  }

  try {
    await setDoc(docRef, sanitizedData, { merge: true });
  } catch (serverError) {
    errorEmitter.emit('permission-error', new FirestorePermissionError({
      path: docRef.path,
      operation: 'write',
      requestResourceData: sanitizedData,
    }));
    throw serverError;
  }
};

// Reusable function to update a document (can be used within a batch)
export const updateDocument = async (collectionName: string, id: string, data: DocumentData, batch?: WriteBatch) => {
  const db = getDb();
  const docRef = doc(db, collectionName, id);
  const sanitizedData = sanitizeData(data);
  if (batch) {
    batch.update(docRef, sanitizedData);
    return;
  }

  try {
    await updateDoc(docRef, sanitizedData);
  } catch (serverError) {
    errorEmitter.emit('permission-error', new FirestorePermissionError({
      path: docRef.path,
      operation: 'update',
      requestResourceData: sanitizedData,
    }));
    throw serverError;
  }
};



// Reusable function to read a single document
export const getDocument = async (collectionName: string, id: string): Promise<DocumentData | null> => {
  const snapshot = await getDoc(doc(getDb(), collectionName, id));
  return snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as DocumentData) : null;
};

// Reusable function to delete a document (can be used within a batch)
export const deleteDocument = async (collectionName: string, id: string, batch?: WriteBatch) => {
  const db = getDb();
  const docRef = doc(db, collectionName, id);
  if (batch) {
    batch.delete(docRef);
    return;
  }

  try {
    await deleteDoc(docRef);
  } catch (serverError) {
    errorEmitter.emit('permission-error', new FirestorePermissionError({
      path: docRef.path,
      operation: 'delete',
    }));
    throw serverError;
  }
};

// Reusable function for batch operations
export const writeBatchOperation = async (operation: (batch: WriteBatch) => Promise<void>) => {
  const db = getDb();
  const batch = writeBatch(db);
  await operation(batch);
  await batch.commit();
}

export { deleteField };
