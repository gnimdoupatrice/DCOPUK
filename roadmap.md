# Dernière phase DCOP

## Affichage fluide de l’ensemble de l’espace privé

- [ ] Assouplir navigation, cockpit, registre, formulaires et panneaux sans modifier les droits ni les règles métier.
- [ ] Contrôler les petits écrans et les interactions ; distinguer les contrôles isolés des tests en session réelle.

## Navigation mobile de l’espace privé

- [x] Compacter les actions de navigation sans changer les droits ; contrôle isolé de la barre et des clics à 320, 360, 393, 640, 768 et 1280 px, sans débordement. Session réelle non accessible depuis cet environnement.

## Tâche 3.4 — Notifications Push PWA

- [x] Corriger l’activation avec le worker de notifications directement servi sur Vercel, sans dépendre de `/sw.js` absent.
- [ ] Redéployer cette correction sur Vercel et vérifier Activer puis Tester avec un compte actif — déploiement externe et appareil requis.

- [x] Finaliser l’envoi protégé, le regroupement, les quittances et les reprises limitées.
- [x] Ajouter activation, désactivation, test et gestion des appareils dans l’espace privé.
- [x] Ajouter le lien vers la convention, les protections des abonnements et les tests.
- [x] Documenter les clés VAPID et les scripts à appliquer sur Vercel et la base externe (`supabase/push-configuration.md`).
- [ ] Vérifier la réception réelle sur appareils — nécessite clés VAPID, scripts et compte DCOP actif.
- Tâche 3.3 en pause, conformément à la demande.

## Tâche 3.2 — Corbeille réversible

- [x] Brancher la mise en corbeille dans le registre et la fiche détaillée.
- [x] Exclure la corbeille du cockpit, des alarmes et des e-mails.
- [x] Ajouter restauration, doublons stricts et traitement des alertes échues.
- [x] Ajouter les colonnes SQL et la purge automatique après 30 jours.
- [x] Exécuter les 49 tests et vérifier la compilation.
- [ ] Activer la purge sur la base externe — exécuter `supabase/schema.sql` puis `supabase/horloge-alertes.sql` avec les valeurs réelles.
- [ ] Vérifier suppression, restauration et doublons en session réelle — aucun compte DCOP de test disponible.

## Alertes e-mail

- [x] Compléter les alertes partenaires et points focaux, avec envois isolés et suivi par destinataire.
- [x] Ajouter les tests des règles d’envoi et vérifier les écrans accessibles.
- [x] Documenter la configuration et le script à appliquer sur la base externe.
- [ ] Activer et vérifier la livraison réelle — attend le script sur la base externe, les clés d’envoi, un expéditeur vérifié et la planification.
- [ ] Vérifier les formulaires et fiches en session réelle — aucun accès de test à la connexion externe disponible.