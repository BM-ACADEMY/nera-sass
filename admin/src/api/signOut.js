import axiosClient from './axiosClient';
import { setLocked } from './lockState';
import { disconnectRealtime } from './realtime';

// Ends this device's session on the server (My sessions) and forgets the login.
export function signOut() {
  disconnectRealtime();
  const token = localStorage.getItem('adminToken');
  // The token is passed explicitly because it is removed from storage right after.
  if (token) axiosClient.post('/auth/logout', {}, { headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  localStorage.removeItem('adminToken');
  setLocked(false);
}
