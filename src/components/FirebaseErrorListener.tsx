
'use client';

import { useEffect } from 'react';
import { errorEmitter } from '@/lib/firebase/error-emitter';
import { useToast } from '@/hooks/use-toast';

export function FirebaseErrorListener() {
  const { toast } = useToast();

  useEffect(() => {
    const handlePermissionError = (error: Error) => {
      // Gracefully log the error instead of throwing it, preventing a full app crash (client-side exception)
      console.error('Firestore Permission Error:', error);
      
      toast({
        variant: 'destructive',
        title: 'Database Access Error',
        description: 'You do not have permission to perform this database operation. Please verify your role permissions or contact the administrator.',
      });
    };

    errorEmitter.on('permission-error', handlePermissionError);

    return () => {
      errorEmitter.off('permission-error', handlePermissionError);
    };
  }, [toast]);

  return null; // This component does not render anything
}

