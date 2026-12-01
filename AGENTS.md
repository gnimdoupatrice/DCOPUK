<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture

- Keep private-space navigation in `PrivateHeader` with a constrained mobile grid, fluid accessible icon actions and desktop labels; this prevents action rows from widening the page without changing permissions.

- Use shared `dcop-fields`, `dcop-columns` and `dcop-table` layouts for private forms and lists; flexible wrapping and labelled mobile rows adapt to available space without hiding overflow or changing business rules.

- Portail DCOP à deux onglets : la vitrine publique « Service Public » vit sur `/` (src/routes/index.tsx), l'espace « Service Privé » sur `/service-prive` (placeholder noindex en attendant l'authentification). Le header partagé ne contient que le logo et les deux onglets, via `src/components/dcop/SiteHeader.tsx`; le footer institutionnel bleu `#223ea4` vit dans `UkFooter.tsx`, conformément au site mère.
- Les 5 cartes « Accès rapides » redirigent en externe vers les pages officielles univkara.tg (`target="_blank" rel="noopener noreferrer"`) — ne jamais dupliquer ces contenus en interne, et ne jamais réintroduire de section Actualités/Opportunités (exclue par le cahier des charges).


- L'Espace Privé (`/service-prive`, ssr:false) utilise le projet Supabase externe de l'utilisateur via `src/lib/supabase.ts` (clé publishable) ; le schéma vit dans `supabase/schema.sql` et doit être exécuté manuellement dans le tableau de bord Supabase, car l'agent n'a pas accès à cette base.
- Les règles de statut des conventions (alerte = date+heure choisies par le Directeur, urgence < 60 j ; aucune règle des 5 mois) sont centralisées dans `src/lib/conventions.ts` — à modifier là uniquement.
- La fiche détaillée, les actions du Directeur (avenant, archivage, modification, suppression) et la gestion des PDF vivent dans `src/components/dcop/ConventionDrawer.tsx` ; chaque action est tracée dans la table `convention_historique` pour garder un historique.
- L'alarme critique (boucle sonore, bannière, résumé « J'ai pris acte ») vit dans `src/components/dcop/CriticalAlarm.tsx` : déclenchée à la date+heure d'alerte de chaque convention, jamais pour les expirées ; fichier perso optionnel `public/alarme.mp3`.
- Keep reached alerts in the single `sonnerie` state until stopped or postponed; CriticalAlarm owns arbitration, so do not add a separate overdue regularization UI or automatic eight-hour fallback.
- PWA installation uses the static manifest and icons; register the dedicated `/push-sw.js` only through `src/lib/pwa.ts`, with shared preview/dev guards, because generated `/sw.js` is not available on the external deployment. Page caching is not registered by this path.
- Email alert eligibility and recipient isolation live in `src/lib/alertes-email.ts`; the protected cron route sends individually and persists per-event/per-recipient receipts so partial failures do not resend successful deliveries.
- Keep the external email provider configuration server-only; require a verified sender domain before sending partner alerts because the provider test sender cannot deliver to partners.
- Keep focal-point email assignments separate from explicit partner email lists; resolve assigned focal points at send time so removing a focal point removes its implicit subscription.
- Email receipts in `convention_email_envois` store success/failure with a plain-French reason (`motifErreurClair` in `src/lib/alertes-email.ts`); the cron caps sends per run and retries only temporary failures, so quota incidents cannot loop. The UI reads them via `SuiviEmails.tsx`.
- `convention_historique` is append-only in the database; never delete history rows from the client (convention deletion cascades).
- Alert emails fire from two idempotent triggers: the ringing CriticalAlarm (signed-in session) and a per-minute pg_cron call (`supabase/horloge-alertes.sql`, CRON_SECRET); never reintroduce a fixed daily schedule.
- Push uses the dedicated messaging worker at root scope, Web Crypto encryption, and atomic per-event/per-device receipts; activation awaits that worker specifically, preserving existing subscriptions during replacement and sharing preview guards with startup.
