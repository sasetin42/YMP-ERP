
import { getDb } from '@/lib/firebase/config';
import {
  collection,
  doc,
  addDoc,
  setDoc,
  deleteDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type WriteBatch,
  deleteField
} from 'firebase/firestore';
import { errorEmitter } from '@/lib/firebase/error-emitter';
import { FirestorePermissionError } from '@/lib/firebase/errors';



/**
 * Recursively removes undefined values from an object or array.
 * Firestore does not support undefined values.
 */
const sanitizeData = (data: any): any => {
  if (Array.isArray(data)) {
    return data.map(v => sanitizeData(v));
  }
  if (data !== null && typeof data === 'object' && !(data instanceof Date)) {
    return Object.fromEntries(
      Object.entries(data)
        .filter(([_, v]) => v !== undefined)
        .map(([k, v]) => [k, sanitizeData(v)])
    );
  }
  return data;
};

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
  } else {
    setDoc(docRef, sanitizedData, { merge: true })
      .catch(async (serverError) => {
        const permissionError = new FirestorePermissionError({
          path: docRef.path,
          operation: 'write',
          requestResourceData: sanitizedData,
        });
        errorEmitter.emit('permission-error', permissionError);
        throw serverError;
      });
  }
};

// Reusable function to update a document (can be used within a batch)
export const updateDocument = async (collectionName: string, id: string, data: DocumentData, batch?: WriteBatch) => {
  const db = getDb();
  const docRef = doc(db, collectionName, id);
  const sanitizedData = sanitizeData(data);
  if (batch) {
    batch.update(docRef, sanitizedData);
  } else {
    updateDoc(docRef, sanitizedData)
      .catch(async (serverError) => {
        const permissionError = new FirestorePermissionError({
          path: docRef.path,
          operation: 'update',
          requestResourceData: sanitizedData,
        });
        errorEmitter.emit('permission-error', permissionError);
        throw serverError;
      });
  }
};



// Reusable function to delete a document (can be used within a batch)
export const deleteDocument = async (collectionName: string, id: string, batch?: WriteBatch) => {
  const db = getDb();
  const docRef = doc(db, collectionName, id);
  if (batch) {
    batch.delete(docRef);
  } else {
    deleteDoc(docRef)
      .catch(async (serverError) => {
        const permissionError = new FirestorePermissionError({
          path: docRef.path,
          operation: 'delete',
        });
        errorEmitter.emit('permission-error', permissionError);
        throw serverError;
      });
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
