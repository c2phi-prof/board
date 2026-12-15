import React from 'react';
import { CloudUpload, FileJson, FolderCheck, ShieldCheck, X } from 'lucide-react';
import {
  DRIVE_CONFIG_FILENAME,
  TARGET_ACCOUNT_EMAIL,
  TARGET_FOLDER_NAME,
} from '../types/board';

export type DriveSaveConfirmMode = 'enable-autosave' | 'manual-save';

interface DriveSaveConfirmModalProps {
  mode: DriveSaveConfirmMode | null;
  hasExistingRemoteFile: boolean;
  vignetteCount: number;
  layerCount: number;
  storyboardCount: number;
  linkCount: number;
  isBusy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const DriveSaveConfirmModal: React.FC<DriveSaveConfirmModalProps> = ({
  mode,
  hasExistingRemoteFile,
  vignetteCount,
  layerCount,
  storyboardCount,
  linkCount,
  isBusy,
  onConfirm,
  onCancel,
}) => {
  if (!mode) return null;

  const isEnableAuto = mode === 'enable-autosave';

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        if (!isBusy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Confirmation de sauvegarde sur Google Drive"
        className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <CloudUpload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isEnableAuto
                  ? 'Activer la sauvegarde automatique sur Drive'
                  : 'Enregistrer les paramètres JSON sur Drive'}
              </h2>
              <p className="text-[11px] text-slate-500">
                Confirmation requise avant écriture dans votre répertoire
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Fermer"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-700 leading-relaxed">
            {isEnableAuto ? (
              <>
                DriveBoard va{' '}
                <strong>
                  {hasExistingRemoteFile ? 'mettre à jour' : 'créer'}
                </strong>{' '}
                le fichier JSON dédié{' '}
                <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-900">
                  {DRIVE_CONFIG_FILENAME}
                </code>{' '}
                dans votre répertoire en ligne <strong>« {TARGET_FOLDER_NAME} »</strong> et
                l'actualisera automatiquement après chaque modification de vos paramètres ou du
                tableau.
              </>
            ) : (
              <>
                Cette action va{' '}
                <strong>
                  {hasExistingRemoteFile
                    ? 'remplacer le contenu du fichier existant'
                    : 'créer le fichier'}
                </strong>{' '}
                <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-900">
                  {DRIVE_CONFIG_FILENAME}
                </code>{' '}
                dans votre répertoire Google Drive <strong>« {TARGET_FOLDER_NAME} »</strong>.
              </>
            )}
          </p>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-slate-800 font-semibold">
              <FolderCheck className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Destination Google Drive</span>
            </div>
            <div className="grid grid-cols-1 gap-1 text-[11px] text-slate-600 pl-6">
              <div>
                Dossier : <strong className="text-slate-900">{TARGET_FOLDER_NAME}</strong>
              </div>
              <div>
                Fichier : <code className="font-mono text-slate-900">{DRIVE_CONFIG_FILENAME}</code>
              </div>
              <div>
                Compte : <span className="font-mono text-slate-800">{TARGET_ACCOUNT_EMAIL}</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-blue-50/60 border border-blue-200/70 p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-900">
              <FileJson className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Données incluses dans le fichier JSON</span>
            </div>
            <p className="text-[11px] text-blue-900/80 pl-6 leading-relaxed">
              Paramètres de l'application, fond du tableau, {vignetteCount} fiche
              {vignetteCount > 1 ? 's' : ''}, {linkCount} lien{linkCount > 1 ? 's' : ''},{' '}
              {layerCount} calque{layerCount > 1 ? 's' : ''} et {storyboardCount} storyboard
              {storyboardCount > 1 ? 's' : ''}. Vos documents Drive existants ne sont jamais modifiés.
            </p>
          </div>

          <div className="flex items-start gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Vous pouvez désactiver la sauvegarde automatique à tout moment dans les Paramètres.
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="min-h-[42px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onConfirm}
            className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-60"
          >
            <CloudUpload className="w-4 h-4" />
            <span>
              {isBusy
                ? 'Enregistrement...'
                : isEnableAuto
                ? 'Confirmer et activer'
                : 'Confirmer la sauvegarde'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
