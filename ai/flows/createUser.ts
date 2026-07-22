
'use server';

/**
 * @fileOverview A Genkit flow to handle user and employee creation.
 * This flow is designed to be called from an administrative client to prevent
 * the admin's session from being disrupted, which occurs when using the
 * client-side createUserWithEmailAndPassword SDK call.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { auth, getDb } from '@/lib/firebase/config';
import { createUserWithEmailAndPassword, updateProfile, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc, collection, writeBatch } from 'firebase/firestore';

// Define the schema for the input data
const CreateUserInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  displayName: z.string(),
  additionalData: z.any(), // This will contain the rest of the employee/user form data
});
export type CreateUserInput = z.infer<typeof CreateUserInputSchema>;

const CreateUserOutputSchema = z.object({
  success: z.boolean(),
  userId: z.string().optional(),
  message: z.string(),
});
export type CreateUserOutput = z.infer<typeof CreateUserOutputSchema>;


// This is the main function that will be called from the client
export async function createUser(input: CreateUserInput): Promise<CreateUserOutput> {
  return createUserFlow(input);
}


const createUserFlow = ai.defineFlow(
  {
    name: 'createUserFlow',
    inputSchema: CreateUserInputSchema,
    outputSchema: CreateUserOutputSchema,
  },
  async ({ email, password, displayName, additionalData }) => {
    // In a production environment with a backend, you would use the Firebase Admin SDK here.
    // e.g., admin.auth().createUser({ email, password, displayName });
    // This would not affect any client's authentication state.

    // Since we are in a client-like server environment ('use server'), we have to use
    // the client SDK and manually handle the session to prevent logging out the admin.
    // This is a workaround for the environment's limitations.
    
    // We will attempt to create the user. If it succeeds, Firebase automatically
    // signs in the new user. We MUST immediately sign them out.
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      try {
        // Update the new user's profile in Firebase Auth
        await updateProfile(user, { displayName });

        const db = getDb();
        const batch = writeBatch(db);

        // Prepare user data for Firestore
        const { password: _, confirmPassword: __, ...userDataFromForm } = additionalData;
        const userPayload = {
          ...userDataFromForm,
          uid: user.uid,
          email: user.email,
          name: displayName,
          createdAt: new Date().toISOString(),
        };
        
        const userDocRef = doc(db, "users", user.uid);
        batch.set(userDocRef, userPayload);

        // Prepare employee data for Firestore if a role is provided
        if (userDataFromForm.roleId) {
          const roleRef = doc(db, 'roles', userDataFromForm.roleId);
          const roleDoc = await getDoc(roleRef);

          if (roleDoc.exists()) {
            const employeePayload = {
              ...additionalData,
              name: displayName,
              email: user.email,
              roleId: userDataFromForm.roleId,
              role: roleDoc.data().name,
              uid: user.uid, // Link employee to the auth user
            };
            delete employeePayload.password;
            delete employeePayload.confirmPassword;
            
            const newEmployeeRef = doc(collection(db, "employees"));
            batch.set(newEmployeeRef, employeePayload);
          } else {
              // If role doesn't exist, we should fail the whole transaction to prevent inconsistent data
              throw new Error(`Role with ID ${userDataFromForm.roleId} not found. User creation aborted.`);
          }
        }

        // Commit all database writes at once
        await batch.commit();
      } catch (firestoreError: any) {
          // If Firestore operations fail, we must delete the created Firebase Auth user
          // to prevent an orphaned auth account.
          console.error("Firestore operations failed, cleaning up auth user:", firestoreError);
          if (user) {
            // Re-authenticate as an admin or use Admin SDK in a real backend to delete the user.
            // For this environment, we can't delete another user. This highlights the limitation.
            // The best we can do is log the severe error.
            console.error(`CRITICAL: Failed to create Firestore records for user ${user.uid} (${user.email}). Auth user is now orphaned. Manual cleanup required.`);
          }
          throw firestoreError; // Re-throw the error to be caught by the outer catch block
      }


      // CRITICAL STEP: Sign out the newly created user immediately
      // This allows the admin's session to remain active on the client.
      await signOut(auth);

      return {
        success: true,
        userId: user.uid,
        message: 'User and employee created successfully.',
      };

    } catch (error: any) {
      console.error('Error in createUserFlow:', error);
      let errorMessage = 'An unexpected error occurred during user creation.';
      if (error.code) {
        switch (error.code) {
          case 'auth/email-already-in-use':
            errorMessage = 'This email is already registered in Firebase Authentication.';
            break;
          case 'auth/weak-password':
            errorMessage = 'Password is too weak. Please choose a stronger password.';
            break;
        }
      } else if (error.message) {
        errorMessage = error.message;
      }
      return {
        success: false,
        message: errorMessage,
      };
    }
  }
);
