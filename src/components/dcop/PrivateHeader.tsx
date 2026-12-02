import { Link } from '@tanstack/react-router';
import { ArrowLeft, LogOut, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ukEmblem from '@/assets/uk-emblem.png';

type PrivateHeaderProps = {
  email: string;
  directeur: boolean;
  corbeilleCount: number;
  pendingCount: number;
  onCorbeille: () => void;
  onEquipe: () => void;
  onSignOut: () => void;
};

const actionClass = 'relative h-11 w-11 shrink-0 border-primary-foreground/40 bg-transparent px-0 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground sm:w-auto sm:gap-1.5 sm:px-2.5';

export function PrivateHeader({ email, directeur, corbeilleCount, pendingCount, onCorbeille, onEquipe, onSignOut }: PrivateHeaderProps) {
  return (
    <header className="bg-uk-blue text-primary-foreground shadow">
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 py-4 sm:flex sm:flex-wrap sm:justify-between sm:px-6">
        <div className="col-span-2 flex min-w-0 items-center gap-3 sm:flex-1">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-card p-1.5 sm:h-12 sm:w-12">
            <img src={ukEmblem} alt="Université de Kara" className="h-full w-full object-contain" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-bold sm:text-xl">Espace Privé DCOP</p>
            <p className="text-xs opacity-80">Veille & alertes — Conventions et partenariats</p>
          </div>
        </div>
        <nav aria-label="Navigation de l’espace privé" className="col-span-2 flex w-full min-w-0 flex-wrap items-center justify-center gap-2 sm:w-auto sm:gap-3">
          <Button asChild variant="outline" className={actionClass} title="Retour au Service Public" aria-label="Retour au Service Public">
            <Link to="/"><ArrowLeft /><span className="hidden sm:inline">Service Public</span></Link>
          </Button>
          <span className="hidden max-w-48 truncate text-sm opacity-80 xl:inline" title={email}>{email}</span>
          <Button variant="outline" onClick={onCorbeille} className={actionClass} title="Corbeille" aria-label={`Corbeille (${corbeilleCount})`}>
            <Trash2 /><span className="hidden sm:inline">Corbeille</span>
            {corbeilleCount > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-card px-1 text-center text-xs font-bold text-uk-blue sm:static">{corbeilleCount}</span>}
          </Button>
          {directeur && (
            <Button variant="outline" onClick={onEquipe} className={actionClass} title="Équipe" aria-label={`Équipe (${pendingCount} en attente)`}>
              <Users /><span className="hidden sm:inline">Équipe</span>
              {pendingCount > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-uk-gold px-1 text-center text-xs font-bold text-uk-navy sm:static">{pendingCount}</span>}
            </Button>
          )}
          <Button onClick={onSignOut} title="Déconnexion" aria-label="Déconnexion" className="h-11 w-11 shrink-0 bg-uk-gold px-0 text-uk-navy hover:bg-uk-gold/90 sm:w-auto sm:px-3">
            <LogOut /><span className="hidden sm:inline">Déconnexion</span>
          </Button>
        </nav>
      </div>
    </header>
  );
}