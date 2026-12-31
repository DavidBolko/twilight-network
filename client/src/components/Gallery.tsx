import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Modal from "./Modal";
import { getFromCdn } from "../utils";

type Props = {
  images: string[];
};

export default function Gallery({ images: rawImages }: Props) {
  const images = useMemo(() => rawImages.filter(Boolean), [rawImages]);

  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);

  const prev = useCallback(() => {
    setIndex((current) => (current - 1 + images.length) % images.length);
  }, [images.length]);

  const next = useCallback(() => {
    setIndex((current) => (current + 1) % images.length);
  }, [images.length]);

  useEffect(() => {
    if (!open || images.length <= 1) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, images.length, prev, next]);

  if (images.length === 0) return null;

  const currentImage = images[Math.min(index, images.length - 1)];
  const currentUrl = getFromCdn(currentImage);

  const openLightbox = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setOpen(true);
  };

  return (
    <>
      <div className="gallery__frame">
        <button type="button" className="gallery__trigger" onClick={openLightbox} aria-label="Open images">
          <img src={currentUrl} alt="Post image" loading="lazy" />
        </button>

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                prev();
              }}
              className="gallery__nav gallery__nav--prev"
              aria-label="Previous image"
            >
              <ChevronLeft size={20} />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                next();
              }}
              className="gallery__nav gallery__nav--next"
              aria-label="Next image"
            >
              <ChevronRight size={20} />
            </button>

            <div className="gallery__counter">
              {index + 1} / {images.length}
            </div>
          </>
        )}
      </div>

      {open && (
        <Modal onClose={() => setOpen(false)} background={false} lightbox={true} title="Image Viewer">
          <div className="gallery__lightbox" onClick={(e) => e.stopPropagation()}>
            <img src={currentUrl} alt="Post image large" />

            {images.length > 1 && (
              <>
                <button type="button" onClick={prev} className="gallery__nav gallery__nav--prev" aria-label="Previous image">
                  <ChevronLeft size={24} />
                </button>

                <button type="button" onClick={next} className="gallery__nav gallery__nav--next" aria-label="Next image">
                  <ChevronRight size={24} />
                </button>

                <div className="gallery__counter">
                  {index + 1} / {images.length}
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
