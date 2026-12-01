import { useEffect, useState } from 'react';

import { fetchDevToken, getErrorMessage, setAuthToken } from '../api/campushubApi';

export interface UseAuthTokenResult {
  isReady: boolean;
  isLoading: boolean;
  error: string | null;
  retry: () => void;
}

interface AuthError {
  userId: string;
  message: string;
}

// Gets a JWT for the signed-in user and hands it to the API layer, so the reservation
// requests are authorized (Lab 10). isReady only turns true once the token for *this*
// userId is in place, so nothing loads bookings with the previous user's token.
export function useAuthToken(userId: string): UseAuthTokenResult {
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const [authError, setAuthError] = useState<AuthError | null>(null);
  // Bumping this reruns the effect, used by retry().
  const [attempt, setAttempt] = useState<number>(0);

  useEffect(() => {
    // Ignore the answer if the user switched again before it came back.
    let ignore = false;

    async function signIn(): Promise<void> {
      try {
        const token = await fetchDevToken(userId);
        if (ignore) {
          return;
        }
        setAuthToken(token);
        setAuthError(null);
        setReadyFor(userId);
      } catch (err) {
        if (!ignore) {
          setAuthError({ userId: userId, message: getErrorMessage(err) });
        }
      }
    }

    signIn();
    return () => {
      ignore = true;
    };
  }, [userId, attempt]);

  function retry(): void {
    setAuthError(null);
    setAttempt((count) => count + 1);
  }

  const isReady = readyFor === userId;
  let error: string | null = null;
  if (authError !== null && authError.userId === userId) {
    error = authError.message;
  }
  const isLoading = !isReady && error === null;

  return { isReady, isLoading, error, retry };
}
