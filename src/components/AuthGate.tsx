import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FolderCheck,
  FolderOpen,
  FolderSearch,
  History,
  Maximize2,
  Minimize2,
  Move,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  TARGET_ACCOUNT_EMAIL,
  TARGET_FOLDER_ID,
  TARGET_FOLDER_NAME,
  TARGET_FOLDER_URL,
} from '../types/board';

interface AuthGateProps {
  onSignIn: (forceAccountSelect?: boolean) => void;
  isSigningIn: boolean;
  errorMessage: string | null;
  signedInEmail?: string | null;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onSignIn,
  isSigningIn,
  errorMessage,
  signedInEmail,
  isFullscreen = false,
  onToggleFullscreen,
}) => {
  const isTargetAccount =
    signedInEmail &&
    signedInEmail.trim().toLowerCase() === TARGET_ACCOUNT_EMAIL.toLowerCase();

  return (
    <div className="min-h-screen w-full bg-[#F6F7F9] flex flex-col">
      {/* Top Bar */}
      <header className="h-16 px-6 lg:px-8 border-b border-slate-200 bg-white flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            DriveBoard
          </span>
          <span className="hidden sm:inline-block text-xs font-medium text-slate-500 border-l border-slate-200 pl-3">
            Tableau blanc interactif Google Drive
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap shrink-0 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
            <FolderCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>Dossier cible :</span>
            <span className="font-mono font-semibold text-slate-800">{TARGET_FOLDER_NAME}</span>
            <a
              href={TARGET_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="Ouvrir le dossier dans Google Drive"
              className="p-1 hover:text-blue-700 text-slate-400 transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Quitter le mode plein écran' : 'Passer en plein écran'}
              aria-label="Plein écran"
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Quitter plein écran</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Plein écran</span>
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Main Split Viewport */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Column: Action & Context */}
        <section className="lg:col-span-5 bg-white border-r border-slate-200 px-6 sm:px-10 lg:px-12 py-10 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto lg:mx-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-700 mb-4">
              <FolderCheck className="w-3.5 h-3.5" />
              <span>Connexion exclusive au répertoire «&nbsp;{TARGET_FOLDER_NAME}&nbsp;»</span>
            </div>

            <h1
              className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 leading-[1.2] mb-3"
              style={{ textWrap: 'balance' }}
            >
              Tableau blanc synchronisé avec {TARGET_ACCOUNT_EMAIL}
            </h1>

            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              Cette application se connecte uniquement sur le répertoire&nbsp;:
              <br />
              <a
                href={TARGET_FOLDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono text-xs text-blue-700 hover:text-blue-900 underline mt-1 break-all"
              >
                <span>dossier {TARGET_FOLDER_NAME} (ID: {TARGET_FOLDER_ID})</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </p>

            {/* Error Message with direct retry */}
            {errorMessage && (
              <div
                role="alert"
                className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed space-y-2.5"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span className="font-medium">{errorMessage}</span>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => onSignIn(false)}
                    disabled={isSigningIn}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-sm"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSigningIn ? 'animate-spin' : ''}`} />
                    <span>Réessayer la connexion</span>
                  </button>
                </div>
              </div>
            )}

            {/* STATE 1: Account Already Recognized and Verified (e.g. emmanuel.malfait@gmail.com) */}
            {signedInEmail && isTargetAccount ? (
              <div className="space-y-4 mb-8">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                  <div className="flex items-center gap-2 font-bold text-emerald-900 mb-1 text-sm">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span>Compte vérifié : {TARGET_ACCOUNT_EMAIL}</span>
                  </div>
                  <p className="text-emerald-800 leading-relaxed">
                    Votre compte est validé. Cliquez sur le bouton bleu ci-dessous pour entrer sur le tableau blanc et scanner immédiatement les documents du dossier <strong>«&nbsp;{TARGET_FOLDER_NAME}&nbsp;»</strong>.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSignIn(false)}
                  disabled={isSigningIn}
                  className="w-full min-h-[52px] px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
                >
                  {isSigningIn ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                      <span>Ouverture du tableau blanc en cours...</span>
                    </>
                  ) : (
                    <>
                      <FolderOpen className="w-5 h-5 shrink-0" />
                      <span>Ouvrir mon tableau blanc (Dossier «&nbsp;{TARGET_FOLDER_NAME}&nbsp;»)</span>
                      <ArrowRight className="w-4 h-4 ml-1 shrink-0" />
                    </>
                  )}
                </button>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                  <button
                    type="button"
                    onClick={() => onSignIn(true)}
                    disabled={isSigningIn}
                    className="text-slate-600 hover:text-slate-900 underline min-h-[38px] flex items-center"
                  >
                    Se connecter avec un autre compte
                  </button>
                  <a
                    href={TARGET_FOLDER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:text-blue-800 flex items-center gap-1 min-h-[38px]"
                  >
                    <span>Voir sur Drive</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ) : signedInEmail && !isTargetAccount ? (
              /* STATE 2: Logged in with different email */
              <div className="space-y-4 mb-8">
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                  <p className="font-semibold text-amber-950 flex items-center gap-1.5 mb-1.5 text-sm">
                    <UserCheck className="w-4 h-4 text-amber-700" />
                    Compte connecté : {signedInEmail}
                  </p>
                  Ce tableau blanc est configuré exclusivement pour le compte{' '}
                  <strong className="text-slate-950 font-mono">{TARGET_ACCOUNT_EMAIL}</strong>.
                  Veuillez basculer sur ce compte pour accéder aux documents.
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <GoogleSignInButton
                    onClick={() => onSignIn(true)}
                    disabled={isSigningIn}
                    label={
                      isSigningIn
                        ? 'Connexion en cours...'
                        : `Se connecter avec ${TARGET_ACCOUNT_EMAIL}`
                    }
                    className="w-full sm:w-auto"
                  />
                </div>
              </div>
            ) : (
              /* STATE 3: First connection */
              <div className="space-y-4 mb-8">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <GoogleSignInButton
                    onClick={() => onSignIn(false)}
                    disabled={isSigningIn}
                    label={
                      isSigningIn
                        ? 'Connexion en cours...'
                        : `Se connecter avec ${TARGET_ACCOUNT_EMAIL}`
                    }
                    className="w-full sm:w-auto min-h-[48px]"
                  />
                  <button
                    type="button"
                    onClick={() => onSignIn(true)}
                    disabled={isSigningIn}
                    className="h-[48px] px-4 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    Choisir un compte
                  </button>
                </div>
              </div>
            )}

            <div className="pt-6 border-t border-slate-200 space-y-4">
              <div className="flex items-start gap-3">
                <FolderSearch className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Scan automatique à chaque accès
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Scanne le répertoire <span className="font-mono">{TARGET_FOLDER_NAME}</span> à
                    chaque ouverture et synchronise les nouvelles vignettes sans déplacer les
                    existantes.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Move className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Vignettes déplaçables et manipulables
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Déplacez, redimensionnez, pivotez, annotez vos documents, et organisez-les en
                    zones thématiques.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <History className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Historique auto-enregistré et voyage dans le temps
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Chaque action est sauvegardée automatiquement et la barre temporelle permet de
                    remonter dans le temps et restaurer tout état passé.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 text-xs text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Lecture seule Google Drive · Aucun document distant n'est modifié</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Column: Architectural Studio Canvas Preview */}
        <section
          aria-hidden="true"
          className="hidden lg:flex lg:col-span-7 relative overflow-hidden items-center justify-center p-12"
          style={{
            backgroundImage: 'radial-gradient(#CBD5E1 1.1px, transparent 1.1px)',
            backgroundSize: '24px 24px',
          }}
        >
          <div className="relative w-full max-w-2xl h-[500px]">
            {/* Zone Preview */}
            <div className="absolute left-4 top-6 w-[350px] h-[340px] rounded-xl border border-dashed border-blue-300 bg-blue-50/40 p-4">
              <div className="text-xs font-semibold text-blue-700 mb-2">
                Répertoire exclusif : {TARGET_FOLDER_NAME}
              </div>
            </div>

            {/* Mock Vignette 1 */}
            <div className="absolute left-10 top-16 w-[210px] rounded-xl bg-white border border-slate-200 shadow-sm overflow-hidden -rotate-1">
              <div className="h-28 bg-slate-50 border-b border-slate-100 p-4 flex flex-col justify-between">
                <div className="w-8 h-1 rounded bg-blue-600" />
                <div className="space-y-1.5">
                  <div className="h-2 w-4/5 rounded bg-slate-200" />
                  <div className="h-2 w-3/5 rounded bg-slate-200" />
                  <div className="h-2 w-2/3 rounded bg-slate-100" />
                </div>
              </div>
              <div className="p-3">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  Doc_Travail_Play.gdoc
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                  Google Doc · {TARGET_ACCOUNT_EMAIL}
                </div>
              </div>
            </div>

            {/* Mock Vignette 2 */}
            <div className="absolute left-[245px] top-28 w-[215px] rounded-xl bg-white border-2 border-blue-600 shadow-md overflow-hidden rotate-1">
              <div className="h-32 bg-red-50/60 border-b border-slate-100 p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <div className="w-7 h-1 rounded bg-red-600" />
                  <span className="text-[10px] font-mono text-red-700">PDF</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-12 rounded bg-white border border-red-100" />
                  <div className="h-12 rounded bg-white border border-red-100" />
                </div>
              </div>
              <div className="p-3">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  Document_Synthese.pdf
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Enregistré dans l'historique
                </div>
              </div>
            </div>

            {/* Mock Vignette 3 */}
            <div className="absolute right-4 top-8 w-[195px] rounded-xl bg-white border border-slate-200 shadow-sm overflow-hidden">
              <div className="h-24 bg-emerald-50/60 border-b border-slate-100 p-3 flex flex-col justify-end gap-1.5">
                <div className="grid grid-cols-3 gap-1">
                  <div className="h-3 rounded bg-emerald-200/70" />
                  <div className="h-3 rounded bg-emerald-200/70" />
                  <div className="h-3 rounded bg-emerald-200/70" />
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <div className="h-3 rounded bg-white border border-emerald-100" />
                  <div className="h-3 rounded bg-white border border-emerald-100" />
                  <div className="h-3 rounded bg-white border border-emerald-100" />
                </div>
              </div>
              <div className="p-3">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  Fiche_Donnees.gsheet
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                  Tableur Google
                </div>
              </div>
            </div>

            {/* Time-Travel Scrubber Preview */}
            <div className="absolute bottom-4 left-8 right-8 rounded-xl bg-white border border-slate-200 shadow-sm px-5 py-3.5 flex items-center gap-4">
              <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                Voyage dans le temps
              </span>
              <div className="flex-1 h-1.5 rounded-full bg-slate-200 relative">
                <div className="absolute left-0 top-0 bottom-0 w-3/4 rounded-full bg-blue-600" />
                <div className="absolute top-1/2 left-3/4 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white shadow" />
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                Historique automatique
              </span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
