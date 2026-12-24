import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { FiX } from 'react-icons/fi';
import './announcement.css';

// The width of the card, for the browser's choice between the two files.
export const BANNER_SIZES = '(min-width: 672px) 640px, calc(100vw - 32px)';
export const bannerSrcSet = (image) => (image.small_width < image.width ? `${image.small} ${image.small_width}w, ${image.large} ${image.width}w` : undefined);

/**
 * The announcement banner: one image in a popup. The Customer panel shows it to
 * customers, the Admin panel uses it for Preview. `image` has full addresses and
 * is already loaded. `onLink(event)` runs before the browser follows the link.
 */
export default function AnnouncementPopup({ open, image, alt, link, onClose, onLink }) {
  const outside = link && !link.startsWith('/');
  const picture = (
    <img src={image.large} srcSet={bannerSrcSet(image)} sizes={BANNER_SIZES} width={image.width} height={image.height} alt={alt} draggable={false} className="block size-full object-cover" />
  );
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="an-back fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <Dialog.Content aria-describedby={undefined} className="an-card relative outline-none" style={{ '--an-ratio': image.width / image.height }}>
            <Dialog.Title className="sr-only">Announcement</Dialog.Title>
            <div className="an-image size-full overflow-hidden rounded-2xl bg-slate-100 shadow-2xl">
              {link ? (
                <a href={link} {...(outside ? { target: '_blank', rel: 'noopener noreferrer' } : {})} onClick={onLink} className="an-link block size-full">{picture}</a>
              ) : picture}
              <span className="an-sweep" aria-hidden="true" />
            </div>
            <Dialog.Close aria-label="Close announcement" className="absolute top-2.5 right-2.5 grid size-10 cursor-pointer place-items-center rounded-full border border-white/40 bg-slate-900/80 text-white shadow-lg outline-none hover:bg-slate-900 focus-visible:ring-[3px] focus-visible:ring-white">
              <FiX className="size-5" />
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
