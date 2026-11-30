# Tâche 3.4 — Activation des notifications DCOP

Les boutons Activer, Désactiver, Tester et Mes appareils sont dans le Service Privé. Les notifications concernent tous les comptes DCOP actifs, sans filtrage par pôle. Un compte en attente ne peut pas s'abonner ni envoyer un test. La suspension retire ses abonnements.

## 1. Générer les clés une seule fois, sur votre ordinateur

Depuis le dossier du projet, avec Node.js installé :

```sh
node scripts/generer-vapid.mjs
```

La commande affiche une paire de clés. Ne transmettez pas la clé privée dans le chat et ne l'enregistrez pas dans le dépôt. Gardez la même paire entre les déploiements : un changement impose une réactivation des appareils.

## 2. Configurer Vercel

Dans les variables d'environnement du projet, pour l'environnement Production :

| Variable | Valeur |
| --- | --- |
| `VAPID_PUBLIC_KEY` | Clé publique générée (87 caractères) |
| `VAPID_PRIVATE_KEY` | Clé privée générée (43 caractères, secrète) |
| `VAPID_SUBJECT` | `mailto:` suivi d'une adresse de contact réelle de l'administration |
| `DCOP_SUPABASE_SERVICE_ROLE_KEY` | Clé de service du projet externe déjà utilisé, secrète |
| `ALERTES_CRON_SECRET` | Secret partagé avec la tâche planifiée ; utiliser le même que pour les alertes e-mail |

`CRON_SECRET` est accepté comme solution de repli si `ALERTES_CRON_SECRET` n'est pas défini. Aucune variable `VITE_` n'est nécessaire : seule la clé publique est fournie au navigateur. Aucune clé Resend n'est nécessaire aux notifications Push.

Après ajout ou modification des variables, redéployez le projet. Vérifiez que votre site public reste accessible sur `https://dcopuk.vercel.app`.

## 3. Appliquer les scripts dans la base externe

1. Le schéma des comptes (`schema-equipe.sql`) et celui des conventions (`schema.sql`) doivent déjà être appliqués.
2. Exécutez **tout** `supabase/schema-push.sql`, même si vous aviez exécuté sa première version : il ajoute aussi les réservations anti-doublons et la limitation des tests.
3. Dans `supabase/horloge-alertes.sql`, le bloc **Tâche 3.4** crée `verification-push-dcop` chaque minute. Remplacez `<ADRESSE_DU_SITE>` par `https://dcopuk.vercel.app` et `<CRON_SECRET>` par la valeur exacte configurée sur Vercel. Vous pouvez exécuter ce bloc seul, sans changer les tâches e-mail ou corbeille.

Vérification de la planification :

```sql
select jobid, jobname, schedule, active
from cron.job where jobname = 'verification-push-dcop';

select status, start_time, end_time, return_message
from cron.job_run_details
where jobid in (select jobid from cron.job where jobname = 'verification-push-dcop')
order by start_time desc limit 10;
```

Attention : une tâche SQL réussie prouve seulement que l'appel a été programmé, pas que la notification a été reçue. Consultez aussi les réponses HTTP dans `net._http_response` et vérifiez l'appareil.

## 4. Vérifier la réception réelle

Après déploiement de la correction d’activation, `/push-sw.js` doit répondre avec du JavaScript (HTTP 200). Il est enregistré directement, à la place de `/sw.js`, avec la même portée : les abonnements existants ne sont pas volontairement supprimés. L’installation depuis l’écran d’accueil est conservée ; ce worker de notifications ne fournit pas de navigation hors ligne et ne met pas les pages privées en cache. Le bouton Activer réessaie l’enregistrement et affiche une erreur explicite si le fichier est absent ou si son installation échoue.

- Ouvrez le **site public**, pas l'aperçu Lovable, et connectez-vous avec un compte DCOP actif.
- Sur iPhone/iPad : iOS 16.4 minimum, ajout à l'écran d'accueil, puis ouverture depuis l'icône.
- Cliquez sur **Activer** et acceptez l'autorisation, puis **Tester**. Un seul test par appareil et par minute est autorisé.
- Vérifiez la notification même lorsque la fenêtre est en arrière-plan. Cliquez sur **Consulter** : l'espace privé s'ouvre ; une alerte unique ouvre sa fiche après connexion.
- Programmez l'alerte d'une convention de test non expirée quelques minutes plus tard, quittez la fenêtre, puis vérifiez réception et absence de doublon au passage suivant.
- Vérifiez qu'un report attend la nouvelle heure, qu'un arrêt définitif annule les futurs envois et que la corbeille, les archives et les conventions expirées n'en génèrent pas.
- Vérifiez deux comptes et deux appareils : chaque appareil reçoit sa notification ; la suspension d'un compte retire uniquement ses appareils.
- Testez **Désactiver** et le retrait d'un ancien appareil. Sur un poste partagé, désactivez les notifications avant de quitter votre compte.

## Comportement et limites

- Notification générique : aucun nom de partenaire ni contenu contractuel sur l'écran verrouillé.
- Alertes simultanées regroupées par appareil ; un même tag remplace la notification précédente. Consultez le registre pour la liste complète.
- Quittance par convention, heure d'alerte et appareil, réservation atomique pour les appels simultanés ; 20 envois maximum par passage.
- Échecs temporaires : reprise après 15 minutes, trois tentatives maximum. Réservation abandonnée : reprise possible après cinq minutes. Réponse 404/410 du relais : retrait automatique de l'appareil.
- Une réponse positive du relais indique son acceptation, **pas une preuve de lecture ou de livraison**. Une interruption après acceptation mais avant sauvegarde peut exceptionnellement entraîner une nouvelle notification.
- L'appareil doit avoir accès au réseau. Les notifications d'alerte restent au relais jusqu'à cinq minutes, le test une minute : elles ne constituent pas une alarme garantie lorsque l'appareil est longtemps hors ligne, éteint, en mode Concentration ou soumis aux restrictions du système.
- Une notification déjà délivrée ne peut pas être retirée à distance après un report ou un arrêt. Le clic affiche l'état actuel du registre.
- Le Push ne coupe pas et ne remplace pas la sonnerie locale ; aucune nouvelle règle de date n'est ajoutée. Les e-mails restent indépendants.
- Les clés et la planification sont à activer sur votre hébergement et votre base externe ; leur présence et la réception réelle n'ont pas été vérifiées depuis l'éditeur.