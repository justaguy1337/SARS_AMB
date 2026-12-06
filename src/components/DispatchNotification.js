import { useEffect, useRef, useState } from 'react';
import { Alert, Button } from '@mui/material';
import { dispatchAPI } from '../services/api';

const retryable = new Set(['failed', 'undelivered', 'canceled']);
const confirmed = new Set(['delivered', 'read']);

export default function DispatchNotification({ id, initial, closed }) {
  const [notification, setNotification] = useState(initial);
  const [error, setError] = useState('');
  const [retryError, setRetryError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const version = useRef(0);

  useEffect(() => {
    let active = true;
    let reading = false;
    async function refresh() {
      if (reading) return;
      reading = true;
      const currentVersion = version.current;
      try {
        const result = await dispatchAPI.getNotification(id);
        if (active && currentVersion === version.current) {
          setNotification(result);
          setError('');
        }
      } catch {
        if (active && currentVersion === version.current) setError('Could not refresh WhatsApp delivery status.');
      } finally {
        reading = false;
      }
    }
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id]);

  async function retry() {
    setRetrying(true);
    setRetryError('');
    version.current += 1;
    try {
      const result = await dispatchAPI.retryNotification(id, notification.attempt_id);
      version.current += 1;
      setNotification(result);
    } catch (failure) {
      const detail = failure.response?.data?.detail;
      setRetryError(typeof detail === 'string' ? detail : 'Could not retry the notification.');
    } finally {
      setRetrying(false);
    }
  }

  if (!notification && !error) return null;
  const status = notification?.status;
  const failure = retryable.has(status);
  const delivered = confirmed.has(status);
  const message = !notification ? error : delivered ? 'WhatsApp delivery confirmed.' : failure ?
    `WhatsApp delivery failed (${status}).` : status === 'unknown' ? 'WhatsApp submission could not be confirmed. Check Twilio before resending.' :
      notification.message_sid ? 'Twilio accepted the WhatsApp message. Delivery is pending confirmation.' : 'WhatsApp notification queued for submission.';

  return (
    <Alert severity={failure || status === 'unknown' || error || retryError ? 'warning' : delivered ? 'success' : 'info'}
      action={failure && !closed && notification.attempt_id && <Button onClick={retry} disabled={retrying}>Retry WhatsApp</Button>}>
      {message}
      {notification?.error && <> {notification.error}</>}
      {notification?.error_code && <> Twilio error {notification.error_code}.</>}
      {notification?.message_sid && <> Message reference: {notification.message_sid}.</>}
      {notification && error && <> {error}</>}
      {retryError && <> {retryError}</>}
    </Alert>
  );
}
