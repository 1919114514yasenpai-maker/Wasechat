import React, { useEffect } from 'react';

export interface ModalProps {
  titleId: string;
  onClose?: () => void;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  overlayClassName?: string;
  contentClassName: string;
  contentStyle?: React.CSSProperties;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  titleId,
  onClose,
  closeOnBackdrop = false,
  closeOnEscape = true,
  overlayClassName = 'fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center z-[500] p-4 animate-fadeIn',
  contentClassName,
  contentStyle,
  children,
}) => {
  useEffect(() => {
    if (!closeOnEscape || !onClose) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeOnEscape, onClose]);

  return (
    <div
      className={overlayClassName}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={closeOnBackdrop && onClose ? onClose : undefined}
    >
      <div
        className={contentClassName}
        style={contentStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
};

export default Modal;
