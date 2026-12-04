import React from 'react';
import Icon from './Icon';
import { AppThemeStyles } from '../../lib/constants/themeStyles';

export interface ConfirmDeleteModalProps {
  title: string;
  isPending: boolean;
  styles: AppThemeStyles;
  customCardStyle?: React.CSSProperties;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  title,
  isPending,
  styles,
  customCardStyle,
  onCancel,
  onConfirm,
}) => {
  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-[300] p-4 animate-fadeIn">
      <div
        className={`p-6 rounded-3xl w-full max-w-sm ${styles.bgCard} border ${styles.borderMain}`}
        style={customCardStyle}
      >
        <h3 className="font-extrabold text-sm mb-5 text-rose-500 flex items-center gap-2 select-none">
          <Icon name="AlertTriangle" /> {title}
        </h3>
        <div className="flex gap-3 justify-end select-none">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 bg-transparent text-slate-500 cursor-pointer border-0"
          >
            キャンセル
          </button>
          <button
            onClick={onConfirm}
            disabled={isPending}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-md cursor-pointer border-0"
          >
            {isPending ? '完全削除中...' : 'Firestoreから完全削除'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDeleteModal;
