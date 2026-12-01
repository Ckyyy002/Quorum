import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { getAccessToken, refreshAccessToken } from '@/lib/api';

/**
 * US-11.1: keeps a proker's task board live. The socket only says "something changed"; the board refetches
 * through the REST API, so permissions and data stay in one place. Joining refetches too, which covers any
 * change missed while the connection was down.
 */
export function useLiveBoard(prokerId: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const refetch = () => void queryClient.invalidateQueries({ queryKey: ['tasks', prokerId] });
    // A function, so every reconnect sends the current (possibly refreshed) access token.
    const socket = io('/board', { auth: (cb) => cb({ token: getAccessToken() }) });
    socket.on('connect', () => {
      socket.emit('join', { prokerId }, refetch);
    });
    socket.on('task.changed', refetch);
    // The token expired (15 min): refresh it once, then reconnect; if refresh fails the app logs out anyway.
    socket.on('unauthorized', () => {
      refreshAccessToken()
        .then(() => socket.connect())
        .catch(() => undefined);
    });
    return () => {
      socket.disconnect();
    };
  }, [prokerId, queryClient]);
}
