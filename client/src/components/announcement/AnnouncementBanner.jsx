import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { logoUrl as fileUrl } from '../../theme/runtime.js';
import { blockingDialogOpen, within } from '../../utils/bannerPolicy.js';

const READY_MS = 5000;
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Downloads and decodes the file the browser would choose for this screen.
async function loadImage(image, { BANNER_SIZES, bannerSrcSet }, signal) {
  const element = new Image();
  signal.addEventListener('abort', () => { element.srcset = ''; element.src = ''; });
  const srcSet = bannerSrcSet(image);
  if (srcSet) { element.sizes = BANNER_SIZES; element.srcset = srcSet; }
  element.src = image.large;
  await element.decode();
}

/**
 * Shows the announcement of the moment, if there is one for this person in this
 * login (the server decides and remembers). It asks after the first paint and
 * opens only once the picture is ready; anything slow or broken is skipped
 * silently and not counted. `waiting`: the renewal reminder comes first.
 */
export default function AnnouncementBanner({ waiting }) {
  const navigate = useNavigate();
  const [banner, setBanner] = useState(null); // { Popup, id, version, alt, link, image }
  const [open, setOpen] = useState(false);
  const waitingRef = useRef(waiting);
  const channel = useRef(null);
  useEffect(() => { waitingRef.current = waiting; }, [waiting]);

  useEffect(() => {
    let active = true;
    let shown = null;
    const stop = new AbortController();
    const free = async () => {
      while (active && (waitingRef.current || document.hidden || blockingDialogOpen())) await pause(500);
    };
    const load = async () => {
      const { announcement } = await api.get('/announcements/current', { signal: stop.signal });
      if (!announcement) return null;
      const image = { ...announcement.image, small: fileUrl(announcement.image.small), large: fileUrl(announcement.image.large) };
      const popup = await import('../../theme/AnnouncementPopup.jsx');
      await loadImage(image, popup, stop.signal);
      return { ...announcement, image, Popup: popup.default };
    };
    const run = async () => {
      const ready = await within(load(), READY_MS);
      if (!ready || !active) return;
      await free();
      if (!active) return;
      const { show } = await api.post(`/announcements/${ready.id}/seen`, { version: ready.version });
      if (!show) return;
      await free();
      if (!active) return;
      shown = ready;
      setBanner(ready);
      setOpen(true);
    };
    // Two frames: the app has painted.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => { run().catch(() => {}).finally(() => { if (!shown) stop.abort(); }); });
    });
    // Closed in one tab: closed in the others too.
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('getnera_announcement');
      channel.current.onmessage = (event) => { if (event.data === shown?.id) setOpen(false); };
    }
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      stop.abort();
      channel.current?.close();
      channel.current = null;
    };
  }, []);

  if (!banner) return null;
  const finish = (event) => {
    setOpen(false);
    channel.current?.postMessage(banner.id);
    // keepalive: it still arrives when the page is refreshed right away.
    api.post(`/announcements/${banner.id}/${event}`, { version: banner.version }, { keepalive: true }).catch(() => {});
  };
  const onLink = (event) => {
    finish('clicked');
    if (!banner.link.startsWith('/') || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    navigate(banner.link);
  };
  return <banner.Popup open={open && !waiting} image={banner.image} alt={banner.alt} link={banner.link} onClose={() => finish('closed')} onLink={onLink} />;
}
