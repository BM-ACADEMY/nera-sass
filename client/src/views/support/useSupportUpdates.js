import { useEffect, useRef } from 'react';
import { io as socketIO } from 'socket.io-client';
import { api } from '../../services/api.js';

// Runs `onChange` when a ticket of this workspace changes on the server.
export function useSupportUpdates(onChange) {
  const handler = useRef(onChange);
  useEffect(() => { handler.current = onChange; });
  useEffect(() => {
    const socket = socketIO(api.baseUrl, { auth: { token: localStorage.getItem('leados_token') }, transports: ['websocket', 'polling'] });
    socket.on('support:changed', (payload) => handler.current(payload));
    return () => socket.disconnect();
  }, []);
}
