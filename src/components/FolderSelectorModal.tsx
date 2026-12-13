import React, { useState } from 'react';
import { Folder, Link2, RefreshCw, UserCheck, X } from 'lucide-react';
import {
  DriveFolderCandidate,
  DriveSourceType,
  PROF_EMAIL,
  TARGET_FOLDER_NAME,
} from '../types/board';
import { extractFolderIdFromInput } from '../services/googleDrive';
import { formatShortDate } from '../utils/fileHelpers';

interface FolderSelectorModalProps {
  isOpen: boolean;
  sourceType: DriveSourceType;
  signedInEmail?: string | null;
  activeFolderId: string | null;
  candidates: DriveFolderCandidate[];
  allVisibleFolders: DriveFolderCandidate[];
  onClose: () => void;
  onSelectFolder: (folder: DriveFolderCandidate) => void;
  onSubmitCustomFolderId: (folderId: string) => void;
  onSwitchAccount: () => void;
  onRefreshList: () => void;
}

export const FolderSelectorModal: React.FC<FolderSelectorModalProps> = ({
  isOpen,
  sourceType,
  signedInEmail,
  activeFolderId,
  candidates,
  allVisibleFolders,
  onClose,
  onSelectFolder,
  onSubmitCustomFolderId,
  onSwitchAccount,
  onRefreshList,
}) => {
  const [customInput, setCustomInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [showAllFolders, setShowAllFolders] = useState(false);

  if (!isOpen) return null;

  const displayedFolders =
    showAllFolders || candidates.length === 0 ? allVisibleFolders : candidates;

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const extracted = extractFolderIdFromInput(customInput);
    if (!extracted) {
      setInputError("Lien ou identifiant de dossier Google Drive invalide.");
      return;
    }
    setInputError(null);
    onSubmitCustomFolderId(extracted);
    setCustomInput('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sélectionner le répertoire Google Drive"
        className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Répertoire Google Drive à scanner
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Source active :{' '}
              <span className="font-medium text-slate-800">
                {sourceType === 'prof-c2phi'
                  ? `Drive de ${PROF_EMAIL}`
                  : sourceType === 'custom'
                  ? 'Répertoire personnalisé'
                  : `Mon Google Drive (${signedInEmail || ''})`}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Prof account helper callout when targeting prof.c2phi.fr@gmail.com */}
          {sourceType === 'prof-c2phi' &&
            signedInEmail?.toLowerCase() !== PROF_EMAIL.toLowerCase() && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600 leading-relaxed">
                  Vous êtes connecté en tant que{' '}
                  <span className="font-mono text-slate-900">{signedInEmail}</span>. Les dossiers
                  partagés par <span className="font-mono text-slate-900">{PROF_EMAIL}</span>{' '}
                  apparaissent ci-dessous, ou connectez-vous directement avec ce compte.
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSwitchAccount();
                  }}
                  className="px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Changer de compte
                </button>
              </div>
            )}

          {/* Discovered Folders List */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold text-slate-700">
                {candidates.length > 0 && !showAllFolders
                  ? `Dossiers correspondant à « ${TARGET_FOLDER_NAME} » (${candidates.length})`
                  : `Dossiers accessibles (${allVisibleFolders.length})`}
              </h3>
              <div className="flex items-center gap-3">
                {candidates.length > 0 && allVisibleFolders.length > candidates.length && (
                  <button
                    type="button"
                    onClick={() => setShowAllFolders((v) => !v)}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700"
                  >
                    {showAllFolders ? 'Filtrer « play »' : 'Voir tous les dossiers'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRefreshList}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Actualiser
                </button>
              </div>
            </div>

            {displayedFolders.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-300 text-center">
                <p className="text-sm font-medium text-slate-800">
                  Aucun dossier « {TARGET_FOLDER_NAME} » trouvé dans cette source
                </p>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Vérifiez que le répertoire <span className="font-mono">play</span> existe ou est
                  partagé avec votre compte, ou collez directement son lien Google Drive ci-dessous.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {displayedFolders.map((folder) => {
                  const isActive = folder.id === activeFolderId;
                  const ownerEmail = folder.owners?.[0]?.emailAddress;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => {
                        onSelectFolder(folder);
                        onClose();
                      }}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                        isActive ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Folder
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-blue-600' : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {folder.name}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
                            {ownerEmail || 'Google Drive'}
                            {folder.modifiedTime && (
                              <>
                                <span className="mx-1.5">·</span>
                                <span>{formatShortDate(folder.modifiedTime)}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      {isActive && (
                        <span className="text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
                          Actif
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Direct Folder Link / ID Input */}
          <form onSubmit={handleCustomSubmit} className="pt-4 border-t border-slate-200">
            <label
              htmlFor="custom-folder-url"
              className="block text-xs font-semibold text-slate-700 mb-2"
            >
              Ou coller le lien / l'identifiant d'un dossier Google Drive
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="custom-folder-url"
                  type="text"
                  value={customInput}
                  onChange={(e) => {
                    setCustomInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  placeholder="https://drive.google.com/drive/folders/..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                Scanner
              </button>
            </div>
            {inputError && <p className="text-xs text-red-600 mt-1.5">{inputError}</p>}
          </form>
        </div>
      </div>
    </div>
  );
};
