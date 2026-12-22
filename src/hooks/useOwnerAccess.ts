import { useEffect, useState } from 'react';
import { auth } from '../firebase';
import { isOwnerFullAccessEmail } from '../shared/adminAccess';

/**
 * Reactive hook returning true ONLY when the authenticated user is the owner
 * (`naimrahmouni@gmail.com` / `naimrahmouni1998@gmail.com`).
 * All other users receive the streamlined core streaming experience
 * (Inicio, Cine, TV, Deportes + Multipartido + RBTV+, Música, Mi lista, Sala).
 */
export function useIsOwnerFullAccess(emailOverride?: string | null): boolean {
  const [isOwner, setIsOwner] = useState<boolean>(() =>
    isOwnerFullAccessEmail(emailOverride ?? auth.currentUser?.email)
  );

  useEffect(() => {
    if (emailOverride !== undefined) {
      setIsOwner(isOwnerFullAccessEmail(emailOverride));
      return undefined;
    }
    setIsOwner(isOwnerFullAccessEmail(auth.currentUser?.email));
    return auth.onAuthStateChanged((user) => {
      setIsOwner(isOwnerFullAccessEmail(user?.email));
    });
  }, [emailOverride]);

  return isOwner;
}
