import { useEffect, useState } from 'react';
import { Account, watchAccount } from '@/lib/firebase/auth';

/** Null until known. A guest is everybody who has not signed in with Google. */
export function useAccount(): Account | null {
  const [account, setAccount] = useState<Account | null>(null);
  useEffect(() => watchAccount(setAccount), []);
  return account;
}
